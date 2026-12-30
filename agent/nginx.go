package main

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// NGINX as it comes, on this machine or in a container on it (docs/services/nginx.md).
type nginx struct {
	changes *changes
	// Of the container that it runs in, if it does.
	container string
	version   string
	// As NGINX itself sees them.
	conf, folder, pid string
	// The same folder, as this machine sees it.
	root string
	// It can forward ports without a module of its own.
	streams bool
	// Who answered before the change that is being made.
	answered map[string]bool
}

const largestFile = 512 << 10

func newNginx(container string, changes *changes) (*nginx, error) {
	g := &nginx{changes: changes, container: container}
	_, said, err := g.run("nginx", "-V")
	if err != nil {
		return nil, err
	}
	g.version = found(`nginx/(\S+)`, said, "")
	g.conf = found(`--conf-path=(\S+)`, said, "/etc/nginx/nginx.conf")
	g.pid = found(`--pid-path=(\S+)`, said, "/run/nginx.pid")
	// Debian leaves it to a module, and says "=dynamic" for that.
	g.streams = regexp.MustCompile(`--with-stream(\s|$)`).MatchString(said)
	g.folder = filepath.Dir(g.conf)
	g.root = g.folder
	if container != "" {
		if g.root, err = g.mounted(g.folder); err != nil {
			return nil, err
		}
	}
	g.root, err = filepath.EvalSymlinks(g.root)
	return g, err
}

func found(pattern, text, otherwise string) string {
	if one := regexp.MustCompile(pattern).FindStringSubmatch(text); one != nil {
		return one[1]
	}
	return otherwise
}

func (g *nginx) name() string { return "nginx" }

// Like `command`, with what it says beside its answer: NGINX tells everything there.
func (g *nginx) run(name string, args ...string) (out, said string, err error) {
	if g.container != "" {
		args = append([]string{"exec", g.container, name}, args...)
		name = "docker"
	}
	within, done := context.WithTimeout(context.Background(), 30*time.Second)
	defer done()
	cmd := exec.CommandContext(within, name, args...)
	var first, second strings.Builder
	cmd.Stdout, cmd.Stderr = &first, &second
	err = cmd.Run()
	return first.String(), second.String(), err
}

// The folder has to be shared as a whole: a single file would go on pointing at the old one, because we
// replace files by renaming.
func (g *nginx) mounted(folder string) (string, error) {
	text, err := command("", "docker", "inspect", "-f", "{{json .Mounts}}", g.container)
	if err != nil {
		return "", err
	}
	var mounts []struct{ Source, Destination string }
	if err := json.Unmarshal([]byte(text), &mounts); err != nil {
		return "", err
	}
	for _, one := range mounts {
		if rest, inside := strings.CutPrefix(folder+"/", strings.TrimSuffix(one.Destination, "/")+"/"); inside {
			return filepath.Join(one.Source, rest), nil
		}
	}
	return "", fmt.Errorf("the container %s does not share the whole folder %s with this machine", g.container, folder)
}

var plainName = regexp.MustCompile(`^[A-Za-z0-9_+@][A-Za-z0-9._+@~-]{0,120}$|^\.htpasswd[\w.-]{0,60}$`)

// Where a file of NGINX lies here. Never outside of its folder, whatever a link says.
func (g *nginx) real(path string) (string, error) {
	rest, inside := strings.CutPrefix(filepath.Clean(path), g.folder+"/")
	if !inside || filepath.Clean(path) != path {
		return "", invalid("path")
	}
	for _, one := range strings.Split(rest, "/") {
		if !plainName.MatchString(one) {
			return "", invalid("path")
		}
	}
	at := filepath.Join(g.root, rest)
	folder, err := filepath.EvalSymlinks(filepath.Dir(at))
	if err != nil {
		return "", invalid("path")
	}
	if folder != g.root && !strings.HasPrefix(folder, g.root+"/") {
		return "", invalid("path")
	}
	return filepath.Join(folder, filepath.Base(at)), nil
}

// The text of a file that NGINX uses, through a link too, as long as it stays inside.
func (g *nginx) text(path string) ([]byte, error) {
	at, err := g.real(path)
	if err != nil {
		return nil, err
	}
	if link, err := os.Readlink(at); err == nil {
		if !filepath.IsAbs(link) {
			link = filepath.Join(filepath.Dir(path), link)
		}
		if at, err = g.real(filepath.Clean(link)); err != nil {
			return nil, err
		}
	}
	info, err := os.Lstat(at)
	if err != nil {
		return nil, notFound()
	}
	if !info.Mode().IsRegular() || info.Size() > largestFile {
		return nil, invalid("file")
	}
	return os.ReadFile(at)
}

// Somebody who may read the settings may not read what opens a door.
func isSecret(path string, text []byte) bool {
	return strings.Contains(string(text), "PRIVATE KEY-----") || strings.HasPrefix(filepath.Base(path), ".htpasswd")
}

type tree struct {
	block []*directive
	// Every file that is read when NGINX starts.
	files []string
	// Which pattern brings it into which block, to know where a new site belongs.
	places []place
	faults []string
}
type place struct {
	Block   string `json:"block"`
	Pattern string `json:"pattern"`
}

// Follows every `include`, as NGINX does it.
func (g *nginx) tree() *tree {
	t := &tree{}
	t.block = g.follow(t, g.conf, "main", 0)
	return t
}

func (g *nginx) follow(t *tree, path, block string, depth int) []*directive {
	if depth > 10 {
		return nil
	}
	t.files = append(t.files, path)
	text, err := g.text(path)
	if err != nil {
		t.faults = append(t.faults, path)
		return nil
	}
	lines, err := parseNginx(string(text), path)
	if err != nil {
		t.faults = append(t.faults, path)
		return nil
	}
	return g.includes(t, lines, block, depth)
}

func (g *nginx) includes(t *tree, lines []*directive, block string, depth int) []*directive {
	whole := []*directive{}
	for _, one := range lines {
		if one.Name != "include" {
			if one.Block != nil {
				one.Block = g.includes(t, one.Block, one.Name, depth)
			}
			whole = append(whole, one)
			continue
		}
		pattern := one.arg(0)
		if !filepath.IsAbs(pattern) {
			pattern = filepath.Join(g.folder, pattern)
		}
		t.places = append(t.places, place{block, pattern})
		rest, inside := strings.CutPrefix(pattern, g.folder+"/")
		if !inside {
			t.faults = append(t.faults, pattern)
			continue
		}
		files, _ := filepath.Glob(filepath.Join(g.root, rest))
		for _, file := range files {
			// As in a shell, a star does not mean hidden files.
			if strings.HasPrefix(filepath.Base(file), ".") && !strings.HasPrefix(filepath.Base(pattern), ".") {
				continue
			}
			whole = append(whole, g.follow(t, g.folder+strings.TrimPrefix(file, g.root), block, depth+1)...)
		}
	}
	return whole
}

type site struct {
	Names       []string `json:"names"`
	Listen      []string `json:"listen"`
	Certificate string   `json:"certificate"`
	// Where requests go: addresses, or a folder.
	Targets []string `json:"targets"`
	Root    string   `json:"root"`
	// It only sends people elsewhere.
	Redirect string `json:"redirect"`
	File     string `json:"file"`
	Line     int    `json:"line"`
	// Its own, or those of all.
	Access string `json:"accessLog"`
	Errors string `json:"errorLog"`

	doors []door
}
type door struct {
	network, address string
	secure           bool
}

func logOf(blocks ...[]*directive) func(name string) string {
	return func(name string) string {
		for _, block := range blocks {
			if lines := all(block, name); len(lines) > 0 {
				if path := lines[0].arg(0); filepath.IsAbs(path) {
					return path
				}
				return ""
			}
		}
		return ""
	}
}

func (t *tree) sites() []site {
	found := []site{}
	for _, http := range all(t.block, "http") {
		upstreams := upstreamsOf(http.Block)
		for _, server := range all(http.Block, "server") {
			one := site{Names: []string{}, Listen: []string{}, Targets: []string{}, File: server.File, Line: server.Line}
			for _, names := range all(server.Block, "server_name") {
				one.Names = append(one.Names, names.Args...)
			}
			secure := len(all(server.Block, "ssl")) > 0 && all(server.Block, "ssl")[0].arg(0) == "on"
			for _, listen := range all(server.Block, "listen") {
				one.Listen = append(one.Listen, strings.Join(listen.Args, " "))
				// Those want something that only another proxy says, or do not speak TCP.
				if slices.Contains(listen.Args, "quic") || slices.Contains(listen.Args, "proxy_protocol") {
					continue
				}
				if network, address := doorOf(listen.arg(0)); address != "" {
					one.doors = append(one.doors, door{network, address, secure || slices.Contains(listen.Args, "ssl")})
				}
			}
			if len(one.Listen) == 0 {
				one.doors = []door{{"tcp", "127.0.0.1:80", false}}
			}
			for _, name := range []string{"ssl_certificate", "root"} {
				for _, block := range [][]*directive{server.Block, http.Block} {
					if lines := all(block, name); len(lines) > 0 {
						if name == "root" {
							one.Root = lines[0].arg(0)
						} else {
							one.Certificate = lines[0].arg(0)
						}
						break
					}
				}
			}
			for _, line := range all(server.Block, "return") {
				one.Redirect = line.arg(1)
			}
			walk(server.Block, func(line *directive) {
				if !strings.HasSuffix(line.Name, "_pass") || line.Name == "proxy_cookie_pass" || line.arg(0) == "" {
					return
				}
				target := line.arg(0)
				scheme, rest, has := strings.Cut(target, "://")
				if !has {
					scheme, rest = strings.TrimSuffix(line.Name, "_pass"), target
				}
				host, path, _ := strings.Cut(rest, "/")
				if path != "" {
					path = "/" + path
				}
				targets := []string{host}
				if several, known := upstreams[host]; known {
					targets = several
				}
				for _, each := range targets {
					if whole := scheme + "://" + each + path; !slices.Contains(one.Targets, whole) {
						one.Targets = append(one.Targets, whole)
					}
				}
			})
			for _, place := range all(server.Block, "location") {
				if place.arg(0) == "/" && one.Redirect == "" && len(one.Targets) == 0 {
					for _, line := range all(place.Block, "return") {
						one.Redirect = line.arg(1)
					}
				}
			}
			one.Access = logOf(server.Block, http.Block)("access_log")
			one.Errors = logOf(server.Block, http.Block, t.block)("error_log")
			found = append(found, one)
		}
	}
	return found
}

// A port that goes on to another machine, as it came.
type stream struct {
	Listen  []string `json:"listen"`
	Targets []string `json:"targets"`
	File    string   `json:"file"`
	Line    int      `json:"line"`
}

func upstreamsOf(block []*directive) map[string][]string {
	found := map[string][]string{}
	for _, one := range all(block, "upstream") {
		for _, server := range all(one.Block, "server") {
			found[one.arg(0)] = append(found[one.arg(0)], server.arg(0))
		}
	}
	return found
}

func (t *tree) streams() []stream {
	found := []stream{}
	for _, block := range all(t.block, "stream") {
		upstreams := upstreamsOf(block.Block)
		for _, server := range all(block.Block, "server") {
			one := stream{Listen: []string{}, Targets: []string{}, File: server.File, Line: server.Line}
			scheme := "tcp://"
			for _, listen := range all(server.Block, "listen") {
				one.Listen = append(one.Listen, strings.Join(listen.Args, " "))
				if slices.Contains(listen.Args, "udp") {
					scheme = "udp://"
				}
			}
			for _, line := range all(server.Block, "proxy_pass") {
				targets := []string{line.arg(0)}
				if several, known := upstreams[line.arg(0)]; known {
					targets = several
				}
				for _, target := range targets {
					one.Targets = append(one.Targets, scheme+target)
				}
			}
			found = append(found, one)
		}
	}
	return found
}

func (g *nginx) canStream(t *tree) bool {
	return g.streams || slices.ContainsFunc(all(t.block, "load_module"), func(one *directive) bool {
		return strings.HasSuffix(one.arg(0), "/ngx_stream_module.so")
	})
}

// `443`, `*:443`, `10.0.0.1`, `[::]:443`, `unix:/run/x`: where to knock from here.
func doorOf(listen string) (network, address string) {
	if path, is := strings.CutPrefix(listen, "unix:"); is {
		return "unix", path
	}
	if _, err := strconv.Atoi(listen); err == nil {
		return "tcp", net.JoinHostPort("127.0.0.1", listen)
	}
	host, port, err := net.SplitHostPort(listen)
	if err != nil {
		host, port = strings.Trim(listen, "[]"), "80"
	}
	switch host {
	case "*", "0.0.0.0", "":
		host = "127.0.0.1"
	case "::":
		host = "::1"
	}
	return "tcp", net.JoinHostPort(host, port)
}

// A name that a request can carry, also where the file only has a pattern.
func askable(names []string) string {
	for _, one := range names {
		switch {
		case one == "" || one == "_" || strings.HasPrefix(one, "~") || strings.HasSuffix(one, ".*"):
			continue
		case strings.HasPrefix(one, "*."):
			return "let-there-be" + one[1:]
		case strings.HasPrefix(one, "."):
			return one[1:]
		}
		return one
	}
	return "localhost"
}

// Every site at every address, as somebody outside would ask for it.
func (g *nginx) ask(sites []site) map[string]bool {
	base := g.address()
	found := map[string]bool{}
	var lock sync.Mutex
	var group sync.WaitGroup
	some := make(chan struct{}, 16)
	for _, one := range sites {
		name := askable(one.Names)
		for _, at := range one.doors {
			if g.container != "" {
				if at.network == "unix" {
					continue
				}
				at.address = strings.Replace(strings.Replace(at.address, "127.0.0.1", base, 1), "[::1]", base, 1)
			}
			group.Go(func() {
				some <- struct{}{}
				defer func() { <-some }()
				works := answers(at, name)
				lock.Lock()
				defer lock.Unlock()
				key := name + " " + at.address
				// Two blocks with one name and address: only one of them ever answers.
				found[key] = found[key] || works
			})
		}
	}
	group.Wait()
	return found
}

func answers(at door, name string) bool {
	client := &http.Client{
		Timeout:       5 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport: &http.Transport{
			DisableKeepAlives: true,
			DialContext: func(within context.Context, _, _ string) (net.Conn, error) {
				return (&net.Dialer{}).DialContext(within, at.network, at.address)
			},
			// Whether the certificate is a good one is another question.
			TLSClientConfig: &tls.Config{ServerName: name, InsecureSkipVerify: true},
		},
	}
	scheme := "http"
	if at.secure {
		scheme = "https"
	}
	reply, err := client.Get(scheme + "://" + name + "/")
	if err != nil {
		// 444 hangs up on purpose. That is an answer, as long as somebody was there.
		return errors.Is(err, io.EOF)
	}
	defer reply.Body.Close()
	return reply.StatusCode < 502 || reply.StatusCode > 504
}

func (g *nginx) address() string {
	if g.container == "" {
		return "127.0.0.1"
	}
	const form = "{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}"
	text, err := command("", "docker", "inspect", "-f", form, g.container)
	if words := strings.Fields(text); err == nil && len(words) > 0 {
		return words[0]
	}
	// It has the network of this machine.
	return "127.0.0.1"
}

func (g *nginx) look() { g.answered = g.ask(g.tree().sites()) }

func (g *nginx) probe() error {
	// A site that is gone was taken away on purpose.
	now := g.ask(g.tree().sites())
	broken := []string{}
	for one, worked := range g.answered {
		if works, there := now[one]; there && worked && !works {
			broken = append(broken, one)
		}
	}
	if len(broken) == 0 {
		return nil
	}
	slices.Sort(broken)
	return problem{http.StatusUnprocessableEntity, "refused", "no longer answers: " + strings.Join(broken, ", ")}
}

type saying struct {
	Level string `json:"level"`
	Text  string `json:"text"`
	File  string `json:"file"`
	Line  int    `json:"line"`
}

// Before it has read where its log goes it says "nginx: [emerg] …", afterwards the way it writes to a log.
var spoken = regexp.MustCompile(`(?m)^(?:nginx: |[\d/]+ [\d:]+ )\[(\w+)\] (?:\d+#\d+: )?(.*?)(?: in (/\S+):(\d+))?$`)

func (g *nginx) sayings() ([]saying, error) {
	_, said, err := g.run("nginx", "-t")
	found := []saying{}
	for _, one := range spoken.FindAllStringSubmatch(said, -1) {
		line, _ := strconv.Atoi(one[4])
		found = append(found, saying{one[1], one[2], one[3], line})
	}
	var ended *exec.ExitError
	if err != nil && !errors.As(err, &ended) {
		return found, err
	}
	if err != nil && len(found) == 0 {
		found = append(found, saying{"emerg", strings.TrimSpace(said), "", 0})
	}
	if err != nil {
		return found, errBroken
	}
	return found, nil
}

var errBroken = errors.New("the configuration is broken")

func (g *nginx) test() error {
	said, err := g.sayings()
	if !errors.Is(err, errBroken) {
		return err
	}
	for _, one := range said {
		if one.Level != "warn" && one.Level != "notice" {
			text := one.Text
			if one.File != "" {
				text += " in " + one.File + ":" + strconv.Itoa(one.Line)
			}
			return refused(text)
		}
	}
	return err
}

// The process that reads the configuration. 0: it does not run.
func (g *nginx) master() int {
	if g.container != "" {
		text, err := command("", "docker", "inspect", "-f", "{{.State.Pid}}", g.container)
		first, _ := strconv.Atoi(strings.TrimSpace(text))
		if err != nil || first == 0 {
			return 0
		}
		return masterBelow(first)
	}
	pid := g.pid
	if lines := all(g.tree().block, "pid"); len(lines) > 0 {
		pid = lines[0].arg(0)
	}
	text, err := os.ReadFile(pid)
	at, _ := strconv.Atoi(strings.TrimSpace(string(text)))
	if err != nil || !strings.HasPrefix(titleOf(at), "nginx: master") {
		return 0
	}
	return at
}

// Some images start it through a script that stays.
func masterBelow(at int) int {
	if strings.HasPrefix(titleOf(at), "nginx: master") {
		return at
	}
	for _, one := range childrenOf(at) {
		if found := masterBelow(one); found != 0 {
			return found
		}
	}
	return 0
}

func titleOf(pid int) string {
	text, _ := os.ReadFile(fmt.Sprintf("/proc/%d/cmdline", pid))
	return strings.ReplaceAll(string(text), "\x00", " ")
}

func childrenOf(pid int) []int {
	text, _ := os.ReadFile(fmt.Sprintf("/proc/%d/task/%d/children", pid, pid))
	found := []int{}
	for _, one := range strings.Fields(string(text)) {
		if child, err := strconv.Atoi(one); err == nil {
			found = append(found, child)
		}
	}
	return found
}

func workersOf(master int) []int {
	return slices.DeleteFunc(childrenOf(master), func(one int) bool {
		title := titleOf(one)
		return !strings.HasPrefix(title, "nginx: worker") || strings.Contains(title, "shutting down")
	})
}

func (g *nginx) load() error {
	master := g.master()
	if master == 0 {
		return g.start()
	}
	old := workersOf(master)
	errorLog := g.mainLog()
	before := sizeOf(errorLog)
	if _, said, err := g.run("nginx", "-s", "reload"); err != nil {
		return refused(strings.TrimSpace(said))
	}
	for end := time.Now().Add(10 * time.Second); time.Now().Before(end); time.Sleep(50 * time.Millisecond) {
		now := workersOf(master)
		if len(now) > 0 && !slices.ContainsFunc(now, func(one int) bool { return slices.Contains(old, one) }) {
			return nil
		}
		// It says there why it goes on with the old configuration.
		if text := since(errorLog, before); strings.Contains(text, "[emerg]") {
			line := text[strings.Index(text, "[emerg]"):]
			line, _, _ = strings.Cut(line, "\n")
			return refused(strings.TrimPrefix(line, "[emerg] "))
		}
	}
	return refused("NGINX did not take over the new configuration")
}

func (g *nginx) start() error {
	var err error
	if g.container != "" {
		_, err = command("", "docker", "start", g.container)
	} else {
		_, err = command("", "systemctl", "start", "nginx")
	}
	if err != nil {
		return refused("NGINX does not start: " + err.Error())
	}
	for end := time.Now().Add(10 * time.Second); time.Now().Before(end); time.Sleep(100 * time.Millisecond) {
		if g.master() != 0 {
			return nil
		}
	}
	return refused("NGINX does not start")
}

// Its log, if this machine can read it. In a container it goes to Docker.
func (g *nginx) mainLog() string {
	path := logOf(g.tree().block)("error_log")
	if path == "" {
		path = "/var/log/nginx/error.log"
	}
	if g.container != "" {
		return ""
	}
	return path
}

func sizeOf(path string) int64 {
	info, err := os.Stat(path)
	if err != nil {
		return 0
	}
	return info.Size()
}

func since(path string, at int64) string {
	file, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer file.Close()
	if _, err := file.Seek(at, io.SeekStart); err != nil {
		return ""
	}
	text, _ := io.ReadAll(io.LimitReader(file, 1<<20))
	return string(text)
}

func digestOf(one *content) string {
	if one == nil {
		return ""
	}
	text := one.Text
	if one.Link != "" {
		text = []byte("link:" + one.Link)
	}
	sum := sha256.Sum256(text)
	return hex.EncodeToString(sum[:])
}

type shownFile struct {
	Path   string `json:"path"`
	Digest string `json:"digest"`
	Size   int64  `json:"size"`
	Link   string `json:"link"`
	// NGINX reads it.
	Active bool `json:"active"`
	Secret bool `json:"secret"`
	// Of small files, and never of secret ones.
	Text *string `json:"text"`
}

func (g *nginx) files(t *tree) []shownFile {
	found := []shownFile{}
	_ = filepath.WalkDir(g.root, func(at string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() || len(found) >= 2000 {
			return nil
		}
		path := g.folder + strings.TrimPrefix(at, g.root)
		if _, err := g.real(path); err != nil {
			return nil
		}
		now, _, err := contentOf(at)
		if err != nil || now == nil {
			return nil
		}
		one := shownFile{Path: path, Digest: digestOf(now), Size: int64(len(now.Text)), Link: now.Link, Active: slices.Contains(t.files, path)}
		if now.Link == "" {
			one.Secret = isSecret(path, now.Text)
			if !one.Secret && len(now.Text) <= largestFile && isText(now.Text) {
				text := string(now.Text)
				one.Text = &text
			}
		}
		found = append(found, one)
		return nil
	})
	return found
}

func isText(text []byte) bool {
	return !slices.Contains(text, 0)
}

type shownNginx struct {
	Version   string `json:"version"`
	Running   bool   `json:"running"`
	Container string `json:"container"`
	Folder    string `json:"folder"`
	Conf      string `json:"conf"`
	// This machine has addresses of version 6. Without them, NGINX refuses to listen there.
	IPv6    bool     `json:"ipv6"`
	Places  []place  `json:"places"`
	Sites   []site   `json:"sites"`
	Streams []stream `json:"streams"`
	// It is able to forward ports.
	CanStream bool         `json:"canStream"`
	Files     []shownFile  `json:"files"`
	Unread    []string     `json:"unread"`
	Sayings   []saying     `json:"sayings"`
	Broken    bool         `json:"broken"`
	Waiting   *shownChange `json:"waiting"`
	Machine   string       `json:"machine"`
	Networks  []string     `json:"networks"`
}

func (g *nginx) overview() (*shownNginx, error) {
	// While something is being tried, the files are not what they will be.
	g.changes.Lock()
	t := g.tree()
	said, err := g.sayings()
	files := g.files(t)
	g.changes.Unlock()
	broken := errors.Is(err, errBroken)
	if err != nil && !broken {
		return nil, err
	}
	name, _ := os.Hostname()
	six, _ := os.ReadFile("/proc/net/if_inet6")
	if master := g.master(); g.container != "" && master != 0 {
		six, _ = os.ReadFile(fmt.Sprintf("/proc/%d/net/if_inet6", master))
	}
	networks, _ := (&wireguard{device: "wg0"}).surroundings()
	return &shownNginx{
		Version: g.version, Running: g.master() != 0, Container: g.container, Folder: g.folder, Conf: g.conf,
		IPv6: len(six) > 0, Places: append([]place{}, t.places...), Sites: t.sites(), Files: files,
		Streams: t.streams(), CanStream: g.canStream(t),
		Unread: append([]string{}, t.faults...), Sayings: said, Broken: broken, Waiting: g.changes.shown(g),
		Machine: name, Networks: networks,
	}, nil
}

type draft struct {
	Files []draftFile `json:"files"`
}
type draftFile struct {
	Path string `json:"path"`
	// On which state it is based. Empty: there was nothing.
	Digest string `json:"digest"`
	// Neither: it goes.
	Text *string `json:"text"`
	Link string  `json:"link"`
}

// Every step that would give this machine to whoever writes the file, or stop it. What stands there
// already is the owner's own doing (docs/AGENT.md, "Rights").
var forbidden = []string{
	"load_module", "perl", "perl_modules", "perl_require", "perl_set", "js_import", "js_path", "ssl_engine",
	"daemon", "user", "pid", "master_process", "working_directory", "env", "lock_file",
}

func (g *nginx) mayStand(one *directive) bool {
	if slices.Contains(forbidden, one.Name) || strings.Contains(one.Name, "_by_lua") {
		return false
	}
	inside := func(path string, folders ...string) bool {
		if !filepath.IsAbs(path) {
			path = filepath.Join(g.folder, path)
		}
		path = filepath.Clean(path)
		return slices.ContainsFunc(folders, func(folder string) bool {
			return folder != "" && strings.HasPrefix(path, folder+"/")
		})
	}
	switch one.Name {
	case "include":
		return inside(one.arg(0), g.folder)
	case "ssl_certificate", "ssl_certificate_key", "ssl_trusted_certificate", "ssl_client_certificate",
		"ssl_dhparam", "ssl_password_file", "proxy_ssl_certificate", "proxy_ssl_certificate_key",
		"proxy_ssl_trusted_certificate", "auth_basic_user_file":
		return one.arg(0) == "off" || inside(one.arg(0), g.folder, "/etc/ssl", "/etc/letsencrypt")
	case "access_log", "error_log":
		at := one.arg(0)
		return at == "off" || at == "stderr" || strings.HasPrefix(at, "syslog:") || inside(at, "/var/log")
	}
	return true
}

func (g *nginx) allowed(path string, before *content, text string) error {
	if isSecret(path, []byte(text)) {
		return invalid("private_key")
	}
	lines, err := parseNginx(text, path)
	if err != nil {
		// NGINX says it better.
		return nil
	}
	old := map[string]bool{}
	form := func(one *directive) string { return one.Name + " " + strings.Join(one.Args, " ") }
	if before != nil {
		if known, err := parseNginx(string(before.Text), path); err == nil {
			walk(known, func(one *directive) { old[form(one)] = true })
		}
	}
	var fault error
	walk(lines, func(one *directive) {
		if fault == nil && !old[form(one)] && !g.mayStand(one) {
			fault = problem{http.StatusUnprocessableEntity, "refused", fmt.Sprintf("not from here: %q in %s:%d", form(one), path, one.Line)}
		}
	})
	return fault
}

// From the names of NGINX to those of this machine, once nobody else has touched them. The lock is held.
func (g *nginx) wanted(d draft) (map[string]*content, error) {
	if len(d.Files) == 0 || len(d.Files) > 50 {
		return nil, invalid("files")
	}
	found := map[string]*content{}
	for _, one := range d.Files {
		at, err := g.real(one.Path)
		if err != nil {
			return nil, err
		}
		before, _, err := contentOf(at)
		if err != nil {
			return nil, err
		}
		if digestOf(before) != one.Digest {
			return nil, conflict("file_changed")
		}
		if _, twice := found[at]; twice {
			return nil, invalid("files")
		}
		switch {
		case one.Link != "":
			if one.Text != nil {
				return nil, invalid("files")
			}
			// Only to another file of NGINX.
			to := one.Link
			if !filepath.IsAbs(to) {
				to = filepath.Join(filepath.Dir(one.Path), to)
			}
			if _, err := g.real(to); err != nil {
				return nil, err
			}
			found[at] = &content{Link: one.Link}
		case one.Text != nil:
			if before != nil && before.Link != "" {
				return nil, invalid("link")
			}
			if before != nil && isSecret(one.Path, before.Text) {
				return nil, invalid("private_key")
			}
			if err := g.allowed(one.Path, before, *one.Text); err != nil {
				return nil, err
			}
			found[at] = &content{Text: []byte(*one.Text)}
		default:
			if one.Path == g.conf {
				return nil, invalid("path")
			}
			found[at] = nil
		}
	}
	return found, nil
}

const fileMode = 0o644

// Whether NGINX would take it. Nothing stays, and nothing is loaded.
func (g *nginx) try(d draft) (map[string]any, error) {
	g.changes.Lock()
	defer g.changes.Unlock()
	files, err := g.wanted(d)
	if err != nil {
		return nil, err
	}
	ears := &listening{nginx: g}
	err = g.changes.try(ears, files, fileMode)
	if err != nil && !ears.broken {
		return nil, err
	}
	return map[string]any{"works": err == nil, "sayings": ears.said}, nil
}

// Keeps what NGINX said in a test.
type listening struct {
	*nginx
	said   []saying
	broken bool
}

func (l *listening) test() error {
	var err error
	l.said, err = l.sayings()
	l.broken = errors.Is(err, errBroken)
	return err
}

func (g *nginx) change(d draft) (*shownChange, error) {
	g.changes.Lock()
	defer g.changes.Unlock()
	files, err := g.wanted(d)
	if err != nil {
		return nil, err
	}
	now, err := g.changes.begin(g, files, fileMode)
	if err != nil {
		return nil, err
	}
	return &shownChange{now.ID, now.until}, nil
}

type pastChange struct {
	ID    string     `json:"id"`
	At    time.Time  `json:"at"`
	State string     `json:"state"`
	Files []pastFile `json:"files"`
}
type pastFile struct {
	Path       string  `json:"path"`
	Before     *string `json:"before"`
	After      *string `json:"after"`
	BeforeLink string  `json:"beforeLink"`
	AfterLink  string  `json:"afterLink"`
}

func textOf(one *content) (*string, string) {
	if one == nil || one.Link != "" {
		link := ""
		if one != nil {
			link = one.Link
		}
		return nil, link
	}
	text := string(one.Text)
	return &text, ""
}

func (g *nginx) past(id string) (*pastChange, error) {
	all, err := g.changes.all()
	if err != nil {
		return nil, err
	}
	for _, one := range all {
		if one.ID != id || one.Target != g.name() {
			continue
		}
		shown := &pastChange{one.ID, one.At, one.State, []pastFile{}}
		for at, file := range one.Files {
			before, err := g.changes.before(one, at)
			if err != nil {
				return nil, err
			}
			after, err := g.changes.after(one, at)
			if err != nil {
				return nil, err
			}
			known := pastFile{Path: g.folder + strings.TrimPrefix(file.Path, g.root)}
			known.Before, known.BeforeLink = textOf(before)
			known.After, known.AfterLink = textOf(after)
			shown.Files = append(shown.Files, known)
		}
		return shown, nil
	}
	return nil, notFound()
}

func (g *nginx) pastAll() ([]pastChange, error) {
	all, err := g.changes.all()
	if err != nil {
		return nil, err
	}
	found := []pastChange{}
	for _, one := range slices.Backward(all) {
		if one.Target != g.name() {
			continue
		}
		files := []pastFile{}
		for _, file := range one.Files {
			files = append(files, pastFile{Path: g.folder + strings.TrimPrefix(file.Path, g.root)})
		}
		found = append(found, pastChange{one.ID, one.At, one.State, files})
	}
	return found, nil
}

// The last lines of a log that a site writes to. No other file can be asked for.
func (g *nginx) log(path string) ([]string, error) {
	t := g.tree()
	known := []string{"/var/log/nginx/access.log", "/var/log/nginx/error.log"}
	walk(t.block, func(one *directive) {
		if one.Name == "access_log" || one.Name == "error_log" {
			known = append(known, one.arg(0))
		}
	})
	if !slices.Contains(known, path) || !strings.HasPrefix(filepath.Clean(path), "/var/log/") {
		return nil, notFound()
	}
	var text string
	if g.container != "" {
		// Its logs mostly go to Docker, both in one.
		out, said, err := (&nginx{}).run("docker", "logs", "--tail", "500", g.container)
		if err != nil {
			return nil, err
		}
		if text = out; strings.HasSuffix(path, "error.log") {
			text = said
		}
	} else {
		real, err := filepath.EvalSymlinks(path)
		if err != nil {
			return []string{}, nil
		}
		if !strings.HasPrefix(real, "/var/log/") {
			return nil, notFound()
		}
		at := max(0, sizeOf(real)-256<<10)
		if text = since(real, at); at > 0 {
			_, text, _ = strings.Cut(text, "\n")
		}
	}
	lines := strings.Split(strings.TrimSpace(text), "\n")
	if text = strings.TrimSpace(text); text == "" {
		return []string{}, nil
	}
	return lines[max(0, len(lines)-500):], nil
}

type reply struct {
	Site   string `json:"site"`
	Door   string `json:"door"`
	Works  bool   `json:"works"`
	Target string `json:"target"`
}

// Asks every site here, and knocks at everything that they lead to.
func (g *nginx) replies() []reply {
	t := g.tree()
	sites := t.sites()
	found := []reply{}
	for key, works := range g.ask(sites) {
		name, at, _ := strings.Cut(key, " ")
		found = append(found, reply{Site: name, Door: at, Works: works})
	}
	targets := []string{}
	add := func(some []string) {
		for _, target := range some {
			// Whoever listens for UDP says nothing when somebody knocks.
			if !slices.Contains(targets, target) && !strings.Contains(target, "$") && !strings.HasPrefix(target, "udp://") {
				targets = append(targets, target)
			}
		}
	}
	for _, one := range sites {
		add(one.Targets)
	}
	for _, one := range t.streams() {
		add(one.Targets)
	}
	knocked := make([]reply, len(targets))
	var group sync.WaitGroup
	for at, target := range targets {
		group.Go(func() { knocked[at] = reply{Target: target, Works: knock(target)} })
	}
	group.Wait()
	return append(found, knocked...)
}

func knock(target string) bool {
	scheme, rest, _ := strings.Cut(target, "://")
	host, _, _ := strings.Cut(rest, "/")
	network := "tcp"
	if path, is := strings.CutPrefix(rest, "unix:"); is {
		network, host = "unix", strings.TrimSuffix(path, ":")
	} else if _, _, err := net.SplitHostPort(host); err != nil {
		port := "80"
		if scheme == "https" {
			port = "443"
		}
		host = net.JoinHostPort(strings.Trim(host, "[]"), port)
	}
	link, err := net.DialTimeout(network, host, 3*time.Second)
	if err != nil {
		return false
	}
	link.Close()
	return true
}

func (g *nginx) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /v1/nginx", func(w http.ResponseWriter, _ *http.Request) {
		shown, err := g.overview()
		answer(w, shown, err)
	})
	mux.HandleFunc("GET /v1/nginx/replies", func(w http.ResponseWriter, _ *http.Request) {
		answer(w, map[string]any{"replies": g.replies()}, nil)
	})
	mux.HandleFunc("GET /v1/nginx/log", func(w http.ResponseWriter, r *http.Request) {
		lines, err := g.log(r.URL.Query().Get("path"))
		answer(w, map[string]any{"lines": lines}, err)
	})
	mux.HandleFunc("GET /v1/nginx/changes", func(w http.ResponseWriter, _ *http.Request) {
		all, err := g.pastAll()
		answer(w, map[string]any{"changes": all}, err)
	})
	mux.HandleFunc("GET /v1/nginx/changes/{id}", func(w http.ResponseWriter, r *http.Request) {
		one, err := g.past(r.PathValue("id"))
		answer(w, one, err)
	})
	mux.HandleFunc("POST /v1/nginx/test", func(w http.ResponseWriter, r *http.Request) {
		d, err := read[draft](r)
		if err != nil {
			answer(w, nil, err)
			return
		}
		found, err := g.try(d)
		answer(w, found, err)
	})
	mux.HandleFunc("PUT /v1/nginx", func(w http.ResponseWriter, r *http.Request) {
		d, err := read[draft](r)
		if err != nil {
			answer(w, nil, err)
			return
		}
		now, err := g.change(d)
		answer(w, map[string]any{"waiting": now}, err)
	})
	mux.HandleFunc("POST /v1/nginx/start", func(w http.ResponseWriter, _ *http.Request) {
		g.changes.Lock()
		defer g.changes.Unlock()
		if g.master() != 0 {
			answer(w, struct{}{}, nil)
			return
		}
		answer(w, struct{}{}, g.start())
	})
}
