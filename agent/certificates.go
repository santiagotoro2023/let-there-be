package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io/fs"
	"math/big"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
)

// Certificates for the sites (docs/AGENT.md, "Certificates"). A program of its own gets them, `lego`;
// this looks after where they lie, when they are renewed, and that NGINX takes them.
type certificates struct {
	web *nginx
	// What nobody but us needs: accounts, access to the DNS, what lego writes.
	folder  string
	program string
	lock    sync.Mutex
	job     *job
}

const (
	letsEncrypt = "https://acme-v02.api.letsencrypt.org/directory"
	// It counts no mistakes. The real one lets nobody in for an hour after five.
	rehearsal = "https://acme-staging-v02.api.letsencrypt.org/directory"
	// Below the folder of NGINX, so that one in a container finds them too.
	servedFolder = "let-there-be"
)

func newCertificates(web *nginx, folder, program string) (*certificates, error) {
	return &certificates{web: web, folder: folder, program: program}, os.MkdirAll(filepath.Join(folder, "known"), 0o700)
}

// How to show an authority that a name is ours.
type way struct {
	// The address of its directory. Empty: Let's Encrypt.
	Authority string `json:"authority"`
	// The root of one of one's own, which no system knows.
	Root  string `json:"root"`
	Email string `json:"email"`
	// Who looks after the domain, as lego calls them. Empty: only over port 80.
	Provider  string            `json:"provider"`
	Values    map[string]string `json:"values"`
	Resolvers []string          `json:"resolvers"`
	// In seconds, instead of looking whether the DNS has changed.
	Wait int `json:"wait"`
	// It has worked once, so there is no need to rehearse.
	Proven bool `json:"proven"`
}

type knownCertificate struct {
	Names []string `json:"names"`
	// `dns` or `http`. Empty: somebody has brought it.
	How     string    `json:"how"`
	Problem string    `json:"problem"`
	Tried   time.Time `json:"tried"`
}

func (c *certificates) wayFile() string { return filepath.Join(c.folder, "way.json") }
func (c *certificates) knownFile(name string) string {
	return filepath.Join(c.folder, "known", name+".json")
}

func readJSON[T any](path string) (*T, error) {
	text, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var found T
	return &found, json.Unmarshal(text, &found)
}

func writeJSON(path string, value any) error {
	text, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return writeWhole(path, text, 0o600)
}

var (
	certificateName = regexp.MustCompile(`^[a-z0-9][a-z0-9.-]{0,79}$`)
	hostLabel       = `[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?`
	certifiedName   = regexp.MustCompile(`^(\*\.)?(` + hostLabel + `\.)+` + hostLabel + `$`)
	providerCode    = regexp.MustCompile(`^[a-z0-9]{1,40}$`)
	offeredValue    = regexp.MustCompile(`(?m)^\s+- "([A-Z][A-Z0-9_]*)":`)
	resolverAt      = regexp.MustCompile(`^[\w.:\[\]-]{1,80}$`)
)

// What lego itself wants to know for this provider. Nothing else gets into its surroundings.
func (c *certificates) valuesOf(provider string) ([]string, error) {
	// These two run a program, or wait for somebody at the keyboard.
	if !providerCode.MatchString(provider) || provider == "exec" || provider == "manual" {
		return nil, invalid("provider")
	}
	text, err := command("", c.program, "dnshelp", "--code", provider)
	if err != nil {
		return nil, invalid("provider")
	}
	found := []string{}
	for _, one := range offeredValue.FindAllStringSubmatch(text, -1) {
		// Those would read any file of this machine.
		if !strings.HasSuffix(one[1], "_FILE") && !strings.HasSuffix(one[1], "_PATH") {
			found = append(found, one[1])
		}
	}
	return found, nil
}

func (c *certificates) setWay(next way) error {
	c.lock.Lock()
	defer c.lock.Unlock()
	if next.Authority != "" {
		at, err := url.Parse(next.Authority)
		if err != nil || at.Scheme != "https" || at.Host == "" || at.User != nil {
			return invalid("authority")
		}
	}
	if next.Root != "" && !x509.NewCertPool().AppendCertsFromPEM([]byte(next.Root)) {
		return invalid("root")
	}
	if len(next.Email) > 200 || strings.ContainsAny(next.Email, " \n\r") || (next.Email != "" && !strings.Contains(next.Email, "@")) {
		return invalid("email")
	}
	if next.Wait < 0 || next.Wait > 3600 || len(next.Resolvers) > 5 {
		return invalid("resolvers")
	}
	for _, one := range next.Resolvers {
		if !resolverAt.MatchString(one) || strings.HasPrefix(one, "-") {
			return invalid("resolvers")
		}
	}
	before, err := readJSON[way](c.wayFile())
	if err != nil {
		return err
	}
	values := map[string]string{}
	if next.Provider != "" {
		offered, err := c.valuesOf(next.Provider)
		if err != nil {
			return err
		}
		// They are never read out, so what is not said stays.
		if before != nil && before.Provider == next.Provider {
			for name, value := range before.Values {
				values[name] = value
			}
		}
		for name, value := range next.Values {
			if !slices.Contains(offered, name) || len(value) > 8000 || strings.ContainsRune(value, 0) {
				return invalid("values")
			}
			if values[name] = value; value == "" {
				delete(values, name)
			}
		}
	}
	next.Values, next.Proven = values, false
	return writeJSON(c.wayFile(), next)
}

// One at a time: getting a certificate, with everything that is said meanwhile.
type job struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	State string   `json:"state"`
	Lines []string `json:"lines"`
	stop  context.CancelFunc
}

func (c *certificates) say(line string) {
	c.lock.Lock()
	defer c.lock.Unlock()
	if len(c.job.Lines) < 1000 {
		c.job.Lines = append(c.job.Lines, line)
	}
}

func (c *certificates) begin(name string, names []string, how string, force bool) (string, error) {
	if !certificateName.MatchString(name) || strings.Contains(name, "..") {
		return "", invalid("name")
	}
	if len(names) == 0 || len(names) > 100 || (how != "dns" && how != "http") {
		return "", invalid("names")
	}
	for _, one := range names {
		if !certifiedName.MatchString(one) || (how == "http" && strings.HasPrefix(one, "*")) {
			return "", invalid("names")
		}
	}
	ours, err := readJSON[way](c.wayFile())
	if err != nil {
		return "", err
	}
	if ours == nil || (how == "dns" && ours.Provider == "") {
		return "", conflict("no_way")
	}
	c.lock.Lock()
	defer c.lock.Unlock()
	if c.job != nil && c.job.State == "running" {
		return "", conflict("certificate_running")
	}
	random := make([]byte, 8)
	if _, err := rand.Read(random); err != nil {
		return "", err
	}
	within, stop := context.WithTimeout(context.Background(), time.Hour)
	now := &job{ID: hex.EncodeToString(random), Name: name, State: "running", Lines: []string{}, stop: stop}
	c.job = now
	go func() {
		defer stop()
		err := c.get(within, *ours, name, names, how, force)
		known := knownCertificate{Names: names, How: how, Tried: time.Now()}
		if err != nil {
			known.Problem = err.Error()
			c.say(known.Problem)
		}
		// One that never came is not looked after either.
		if before, _ := readJSON[knownCertificate](c.knownFile(name)); err == nil || before != nil {
			if err != nil {
				// It goes on with the names that it has.
				known.Names, known.How = before.Names, before.How
			}
			if err := writeJSON(c.knownFile(name), known); err != nil {
				fmt.Fprintln(os.Stderr, "certificates:", err)
			}
		}
		c.lock.Lock()
		defer c.lock.Unlock()
		if now.State = "done"; err != nil {
			now.State = "failed"
		}
	}()
	return now.ID, nil
}

func (c *certificates) get(within context.Context, ours way, name string, names []string, how string, force bool) error {
	server := ours.Authority
	if server == "" || server == letsEncrypt {
		server = letsEncrypt
		if !ours.Proven {
			c.say("Trying it with the practice server of Let's Encrypt first")
			if err := c.ask(within, ours, rehearsal, "rehearsal", name, names, how, true); err != nil {
				return err
			}
			c.say("That worked. Now for real")
		}
	}
	if err := c.ask(within, ours, server, "real", name, names, how, force); err != nil {
		return err
	}
	if !ours.Proven {
		ours.Proven = true
		// Unless somebody has changed it meanwhile.
		if now, err := readJSON[way](c.wayFile()); err == nil && now != nil && now.Provider == ours.Provider && now.Authority == ours.Authority {
			now.Proven = true
			if err := writeJSON(c.wayFile(), now); err != nil {
				return err
			}
		}
	}
	made := filepath.Join(c.folder, "real", "certificates", name)
	chain, err := os.ReadFile(made + ".crt")
	if err != nil {
		return err
	}
	key, err := os.ReadFile(made + ".key")
	if err != nil {
		return err
	}
	return c.deliver(within, name, chain, key)
}

// Whatever lego says, as a line for people. It speaks JSON to us.
func spokenByLego(line string) (text string, isFault bool) {
	var said map[string]any
	if json.Unmarshal([]byte(line), &said) != nil {
		return strings.TrimSpace(line), false
	}
	text, _ = said["msg"].(string)
	if strings.HasPrefix(text, "!!!!") {
		// A long advice about its own folder.
		return "", false
	}
	if fault, is := said["error"].(string); is {
		return fault, said["level"] == "ERROR"
	}
	for _, name := range []string{"domain", "domains"} {
		if about, is := said[name].(string); is {
			text += " " + about
		}
	}
	return text, false
}

func (c *certificates) ask(within context.Context, ours way, server, folder, name string, names []string, how string, force bool) error {
	path := filepath.Join(c.folder, folder)
	if err := os.MkdirAll(path, 0o700); err != nil {
		return err
	}
	args := []string{
		"run", "--path", path, "--server", server, "--accept-tos", "--no-random-sleep", "--log.format", "json",
		"--cert.name", name, "--force-cert-domains",
	}
	if ours.Email != "" {
		args = append(args, "--email", ours.Email)
	}
	for _, one := range names {
		args = append(args, "--domains", one)
	}
	if force {
		args = append(args, "--renew-force")
	}
	// Nothing of ours, only what it needs.
	surroundings := []string{"HOME=" + path, "PATH=/usr/bin:/bin"}
	if ours.Root != "" {
		root := filepath.Join(c.folder, "root.pem")
		if err := writeWhole(root, []byte(ours.Root), 0o600); err != nil {
			return err
		}
		surroundings = append(surroundings, "LEGO_CA_CERTIFICATES="+root)
	}
	if how == "http" {
		answers := filepath.Join(c.web.root, servedFolder, "answers")
		if err := makeReadable(answers); err != nil {
			return err
		}
		args = append(args, "--http", "--http.webroot", answers)
	} else {
		args = append(args, "--dns", ours.Provider)
		for _, one := range ours.Resolvers {
			args = append(args, "--dns.resolvers", one)
		}
		if ours.Wait > 0 {
			args = append(args, "--dns.propagation.wait", fmt.Sprintf("%ds", ours.Wait))
		}
		for name, value := range ours.Values {
			surroundings = append(surroundings, name+"="+value)
		}
	}
	program := c.program
	if how == "http" {
		// We write for nobody but us. The answer is for the workers of NGINX, and what is secret about it
		// stands in a folder that only we can open.
		program, args = "/bin/sh", append([]string{"-c", `umask 022; exec "$0" "$@"`, c.program}, args...)
	}
	cmd := exec.CommandContext(within, program, args...)
	cmd.Env = surroundings
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	cmd.Stderr = cmd.Stdout
	if err := cmd.Start(); err != nil {
		return err
	}
	fault := ""
	lines := bufio.NewScanner(out)
	lines.Buffer(nil, 1<<20)
	for lines.Scan() {
		text, isFault := spokenByLego(lines.Text())
		// A provider may repeat in its answer what it was told.
		for _, value := range ours.Values {
			if len(value) > 5 {
				text = strings.ReplaceAll(text, value, "***")
			}
		}
		if isFault {
			fault = text
		} else if text != "" {
			c.say(text)
		}
	}
	if err := cmd.Wait(); err != nil {
		if within.Err() != nil {
			return errors.New("stopped")
		}
		if fault != "" {
			return errors.New(fault)
		}
		return err
	}
	return nil
}

// The workers of NGINX, who are nobody special, read there what the authority asks for.
func makeReadable(folder string) error {
	for _, one := range []string{filepath.Dir(folder), folder} {
		if err := os.MkdirAll(one, 0o755); err != nil {
			return err
		}
		if err := os.Chmod(one, 0o755); err != nil {
			return err
		}
	}
	return nil
}

func (c *certificates) at(name, file string) string {
	return filepath.Join(c.web.root, servedFolder, "certificates", name, file)
}

// The same, as NGINX calls it.
func (c *certificates) served(name, file string) string {
	return filepath.Join(c.web.folder, servedFolder, "certificates", name, file)
}

// NGINX, for a change that nobody has to answer: the sites stay as they are.
type delivery struct{ *nginx }

func (delivery) name() string { return "certificates" }
func (d delivery) load() error {
	if d.master() == 0 {
		return nil
	}
	return d.nginx.load()
}

func (c *certificates) deliver(within context.Context, name string, chain, key []byte) error {
	if _, err := pairOf(chain, key); err != nil {
		return err
	}
	folder := filepath.Dir(c.at(name, "x"))
	if before, err := os.ReadFile(c.at(name, "fullchain.pem")); err == nil && bytes.Equal(before, chain) {
		// It was not time yet.
		return nil
	}
	if err := makeReadable(filepath.Dir(folder)); err != nil {
		return err
	}
	if err := os.MkdirAll(folder, 0o700); err != nil {
		return err
	}
	files := map[string]*content{
		c.at(name, "fullchain.pem"): {Text: chain},
		c.at(name, "privkey.pem"):   {Text: key},
	}
	for {
		err := c.exchange(name, files)
		var known problem
		if !errors.As(err, &known) || known.Detail != "change_waiting" {
			return err
		}
		// Somebody is being asked whether their change works.
		select {
		case <-within.Done():
			return errors.New("stopped")
		case <-time.After(3 * time.Second):
		}
	}
}

func (c *certificates) exchange(name string, files map[string]*content) error {
	c.web.changes.Lock()
	if !c.isUsed(name) {
		// Then NGINX does not look at it, and whatever is wrong with its files is another matter.
		defer c.web.changes.Unlock()
		for path, now := range files {
			if err := put(path, now, 0o600); err != nil {
				return err
			}
		}
		return nil
	}
	now, err := c.web.changes.begin(delivery{c.web}, files, 0o600)
	c.web.changes.Unlock()
	if err == nil {
		err = c.web.changes.answer(now.ID, true)
	}
	// Otherwise the old keys would lie there for a long time.
	return errors.Join(err, c.web.changes.forget(delivery{c.web}))
}

func (c *certificates) usersOf(path string) []string {
	found := []string{}
	for _, one := range c.web.tree().sites() {
		if one.Certificate == path || filepath.Join(c.web.folder, one.Certificate) == path {
			if name := askable(one.Names); !slices.Contains(found, name) {
				found = append(found, name)
			}
		}
	}
	return found
}

func (c *certificates) isUsed(name string) bool {
	folder := filepath.Dir(c.served(name, "x")) + "/"
	used := false
	walk(c.web.tree().block, func(one *directive) {
		path := one.arg(0)
		if !filepath.IsAbs(path) {
			path = filepath.Join(c.web.folder, path)
		}
		used = used || strings.HasPrefix(path, folder)
	})
	return used
}

// Whether key, certificate and those above it belong together.
func pairOf(chain, key []byte) (*x509.Certificate, error) {
	pair, err := tls.X509KeyPair(chain, key)
	if err != nil {
		if len(certificatesIn(chain)) == 0 {
			return nil, invalid("certificate")
		}
		return nil, invalid("certificate_key")
	}
	all := certificatesIn(chain)
	for at := 0; at < len(all)-1; at++ {
		if all[at].CheckSignatureFrom(all[at+1]) != nil {
			return nil, invalid("certificate_chain")
		}
	}
	return pair.Leaf, nil
}

func certificatesIn(text []byte) []*x509.Certificate {
	found := []*x509.Certificate{}
	for {
		var block *pem.Block
		if block, text = pem.Decode(text); block == nil {
			return found
		}
		if one, err := x509.ParseCertificate(block.Bytes); err == nil && block.Type == "CERTIFICATE" {
			found = append(found, one)
		}
	}
}

func (c *certificates) bring(name string, chain, key string) error {
	if !certificateName.MatchString(name) || strings.Contains(name, "..") {
		return invalid("name")
	}
	leaf, err := pairOf([]byte(chain), []byte(key))
	if err != nil {
		return err
	}
	if time.Now().After(leaf.NotAfter) {
		return invalid("certificate_expired")
	}
	before, err := readJSON[knownCertificate](c.knownFile(name))
	if err != nil {
		return err
	}
	if before != nil && before.How != "" {
		return conflict("certificate_there")
	}
	within, done := context.WithTimeout(context.Background(), 20*time.Second)
	defer done()
	if err := c.deliver(within, name, []byte(chain), []byte(key)); err != nil {
		return err
	}
	return writeJSON(c.knownFile(name), knownCertificate{Names: leaf.DNSNames, Tried: time.Now()})
}

func (c *certificates) remove(name string) error {
	if !certificateName.MatchString(name) || strings.Contains(name, "..") {
		return invalid("name")
	}
	c.lock.Lock()
	defer c.lock.Unlock()
	if c.job != nil && c.job.State == "running" && c.job.Name == name {
		return conflict("certificate_running")
	}
	c.web.changes.Lock()
	defer c.web.changes.Unlock()
	if c.web.changes.waiting != nil {
		// What is being tried may go back to a site that uses it.
		return conflict("change_waiting")
	}
	if c.isUsed(name) {
		return conflict("certificate_used")
	}
	if known, err := readJSON[knownCertificate](c.knownFile(name)); err != nil || known == nil {
		return errors.Join(err, notFound())
	}
	for _, folder := range []string{"real", "rehearsal"} {
		for _, ending := range []string{".crt", ".key", ".issuer.crt", ".json"} {
			at := filepath.Join(c.folder, folder, "certificates", name+ending)
			if err := os.Remove(at); err != nil && !errors.Is(err, fs.ErrNotExist) {
				return err
			}
		}
	}
	return errors.Join(os.RemoveAll(filepath.Dir(c.at(name, "x"))), os.Remove(c.knownFile(name)))
}

type shownCertificate struct {
	// Empty: another program looks after it.
	Name  string `json:"name"`
	Chain string `json:"chain"`
	Key   string `json:"key"`
	// `dns`, `http`, `brought` or `elsewhere`.
	How     string    `json:"how"`
	Names   []string  `json:"names"`
	Issuer  string    `json:"issuer"`
	From    time.Time `json:"from"`
	Until   time.Time `json:"until"`
	Sites   []string  `json:"sites"`
	Problem string    `json:"problem"`
	Tried   time.Time `json:"tried"`
}

func describe(one *shownCertificate, chain []byte) bool {
	all := certificatesIn(chain)
	if len(all) == 0 {
		return false
	}
	leaf := all[0]
	issuer := leaf.Issuer.CommonName
	if len(leaf.Issuer.Organization) > 0 {
		issuer = strings.TrimSpace(leaf.Issuer.Organization[0] + " " + issuer)
	}
	one.Names, one.Issuer, one.From, one.Until = append([]string{}, leaf.DNSNames...), issuer, leaf.NotBefore, leaf.NotAfter
	return true
}

type shownWay struct {
	Authority string `json:"authority"`
	Root      string `json:"root"`
	Email     string `json:"email"`
	Provider  string `json:"provider"`
	// Only which there are.
	Given     []string `json:"given"`
	Resolvers []string `json:"resolvers"`
	Wait      int      `json:"wait"`
}

func (c *certificates) overview() (map[string]any, error) {
	found := []shownCertificate{}
	entries, err := os.ReadDir(filepath.Join(c.folder, "known"))
	if err != nil {
		return nil, err
	}
	ours := map[string]bool{}
	for _, entry := range entries {
		name, is := strings.CutSuffix(entry.Name(), ".json")
		if !is {
			continue
		}
		known, err := readJSON[knownCertificate](c.knownFile(name))
		if err != nil || known == nil {
			return nil, err
		}
		chain := c.served(name, "fullchain.pem")
		one := shownCertificate{
			Name: name, Chain: chain, Key: c.served(name, "privkey.pem"), How: known.How, Names: known.Names,
			Sites: c.usersOf(chain), Problem: known.Problem, Tried: known.Tried,
		}
		if one.How == "" {
			one.How = "brought"
		}
		ours[chain] = true
		if text, err := os.ReadFile(c.at(name, "fullchain.pem")); err == nil && describe(&one, text) {
			found = append(found, one)
		}
	}
	for _, site := range c.web.tree().sites() {
		path := site.Certificate
		if path == "" || ours[path] || strings.Contains(path, "$") {
			continue
		}
		ours[path] = true
		one := shownCertificate{Chain: path, How: "elsewhere", Sites: c.usersOf(path)}
		if text, err := c.elsewhere(path); err == nil && describe(&one, text) {
			found = append(found, one)
		}
	}
	shown := map[string]any{"certificates": found, "way": nil, "running": nil}
	now, err := readJSON[way](c.wayFile())
	if err != nil {
		return nil, err
	}
	if now != nil {
		given := []string{}
		for name := range now.Values {
			given = append(given, name)
		}
		slices.Sort(given)
		shown["way"] = shownWay{now.Authority, now.Root, now.Email, now.Provider, given, append([]string{}, now.Resolvers...), now.Wait}
	}
	c.lock.Lock()
	defer c.lock.Unlock()
	if c.job != nil && c.job.State == "running" {
		shown["running"] = c.job.Name
	}
	return shown, nil
}

func (c *certificates) elsewhere(path string) ([]byte, error) {
	if !filepath.IsAbs(path) {
		path = filepath.Join(c.web.folder, path)
	}
	if strings.HasPrefix(path, c.web.folder+"/") {
		return c.web.text(path)
	}
	if c.web.container != "" {
		return nil, notFound()
	}
	return os.ReadFile(path)
}

// Looks twice a day, at another time on every machine. lego knows itself whether it is time: the
// authority may say so, and otherwise a third of its life is left.
func (c *certificates) watch() {
	for wait := time.Duration(0); ; wait = 10 * time.Hour {
		some, err := rand.Int(rand.Reader, big.NewInt(int64(4*time.Hour)))
		if err != nil {
			some = big.NewInt(0)
		}
		if wait == 0 {
			// Whoever turns the machine on only sometimes would never get there.
			some.Div(some, big.NewInt(24))
		}
		time.Sleep(wait + time.Duration(some.Int64()))
		c.renewAll()
	}
}

func (c *certificates) renewAll() {
	entries, err := os.ReadDir(filepath.Join(c.folder, "known"))
	if err != nil {
		fmt.Fprintln(os.Stderr, "certificates:", err)
		return
	}
	for _, entry := range entries {
		name, _ := strings.CutSuffix(entry.Name(), ".json")
		known, err := readJSON[knownCertificate](c.knownFile(name))
		if err != nil || known == nil || known.How == "" {
			continue
		}
		for {
			id, err := c.begin(name, known.Names, known.How, false)
			if errors.Is(err, conflict("certificate_running")) {
				time.Sleep(time.Minute)
				continue
			}
			if err != nil {
				fmt.Fprintln(os.Stderr, "certificates:", name, err)
			}
			for err == nil && c.stateOf(id) == "running" {
				time.Sleep(time.Second)
			}
			break
		}
	}
}

func (c *certificates) stateOf(id string) string {
	c.lock.Lock()
	defer c.lock.Unlock()
	if c.job == nil || c.job.ID != id {
		return ""
	}
	return c.job.State
}

func (c *certificates) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /v1/nginx/certificates", func(w http.ResponseWriter, _ *http.Request) {
		shown, err := c.overview()
		answer(w, shown, err)
	})
	mux.HandleFunc("PUT /v1/nginx/certificates/way", func(w http.ResponseWriter, r *http.Request) {
		next, err := read[way](r)
		if err == nil {
			err = c.setWay(next)
		}
		answer(w, struct{}{}, err)
	})
	mux.HandleFunc("POST /v1/nginx/certificates", func(w http.ResponseWriter, r *http.Request) {
		wish, err := read[struct {
			Name  string   `json:"name"`
			Names []string `json:"names"`
			How   string   `json:"how"`
		}](r)
		if err != nil {
			answer(w, nil, err)
			return
		}
		before, err := readJSON[knownCertificate](c.knownFile(filepath.Base(wish.Name)))
		if err == nil && before != nil && before.How == "" {
			err = conflict("certificate_there")
		}
		if err != nil {
			answer(w, nil, err)
			return
		}
		id, err := c.begin(wish.Name, wish.Names, wish.How, false)
		answer(w, map[string]string{"id": id}, err)
	})
	mux.HandleFunc("POST /v1/nginx/certificates/{name}/renew", func(w http.ResponseWriter, r *http.Request) {
		name := r.PathValue("name")
		known, err := readJSON[knownCertificate](c.knownFile(filepath.Base(name)))
		if err != nil || known == nil || known.How == "" {
			answer(w, nil, errors.Join(err, notFound()))
			return
		}
		id, err := c.begin(name, known.Names, known.How, true)
		answer(w, map[string]string{"id": id}, err)
	})
	mux.HandleFunc("PUT /v1/nginx/certificates/{name}", func(w http.ResponseWriter, r *http.Request) {
		brought, err := read[struct {
			Chain string `json:"chain"`
			Key   string `json:"key"`
		}](r)
		if err == nil {
			err = c.bring(r.PathValue("name"), brought.Chain, brought.Key)
		}
		answer(w, struct{}{}, err)
	})
	mux.HandleFunc("DELETE /v1/nginx/certificates/{name}", func(w http.ResponseWriter, r *http.Request) {
		answer(w, struct{}{}, c.remove(r.PathValue("name")))
	})
	mux.HandleFunc("GET /v1/nginx/jobs/{id}", func(w http.ResponseWriter, r *http.Request) {
		c.lock.Lock()
		defer c.lock.Unlock()
		if c.job == nil || c.job.ID != r.PathValue("id") {
			answer(w, nil, notFound())
			return
		}
		answer(w, *c.job, nil)
	})
	mux.HandleFunc("DELETE /v1/nginx/jobs/{id}", func(w http.ResponseWriter, r *http.Request) {
		c.lock.Lock()
		defer c.lock.Unlock()
		if c.job != nil && c.job.ID == r.PathValue("id") {
			c.job.stop()
		}
		answer(w, struct{}{}, nil)
	})
}
