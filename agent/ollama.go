package main

import (
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// Ollama as its own installer sets it up: a service of systemd (docs/services/ollama.md).
//
// It has no login, and whoever reaches its port may use it. So it stays closed to the network, and what
// Let There Be asks goes through here.
type ollama struct {
	changes *changes
	// The service, and where its settings lie beside it.
	unit, folder string
	// Only in a test it is another one.
	control  func(args ...string) (string, error)
	patience time.Duration
}

const largestQuestion = 200 << 20

func newOllama(folder string, changes *changes) *ollama {
	return &ollama{
		changes: changes, unit: "ollama.service", folder: folder, patience: time.Minute,
		control: func(args ...string) (string, error) { return command("", "systemctl", args...) },
	}
}

func (g *ollama) name() string { return "ollama" }

// The last one that is read, so that what is set here counts.
func (g *ollama) file() string { return filepath.Join(g.folder, "zz-let-there-be.conf") }

var settingName = regexp.MustCompile(`^(OLLAMA|LLAMA_ARG|CUDA|ROCR|HIP|HSA|GPU|GGML)_[A-Z0-9_]{1,60}$|^(HTTPS?|NO)_PROXY$`)

// `A=1 "B=two words"`, as systemd writes it.
func words(text string) []string {
	found := []string{}
	var now strings.Builder
	open, quoted := false, false
	for at := 0; at < len(text); at++ {
		switch sign := text[at]; {
		case sign == '\\' && at+1 < len(text):
			at++
			now.WriteByte(text[at])
			open = true
		case sign == '"':
			quoted, open = !quoted, true
		case (sign == ' ' || sign == '\n') && !quoted:
			if open {
				found = append(found, now.String())
			}
			now.Reset()
			open = false
		default:
			now.WriteByte(sign)
			open = true
		}
	}
	if open {
		found = append(found, now.String())
	}
	return found
}

func (g *ollama) property(name string) (string, error) {
	text, err := g.control("show", "--value", "--property="+name, g.unit)
	return strings.TrimSpace(text), err
}

// Everything that it is started with and that has to do with it.
func (g *ollama) settings() (map[string]string, error) {
	set, err := g.property("Environment")
	if err != nil {
		return nil, err
	}
	unset, err := g.property("UnsetEnvironment")
	if err != nil {
		return nil, err
	}
	found := map[string]string{}
	for _, one := range words(set) {
		if name, value, _ := strings.Cut(one, "="); settingName.MatchString(name) {
			found[name] = value
		}
	}
	for _, name := range words(unset) {
		delete(found, name)
	}
	return found, nil
}

func writtenSettings(wanted, now map[string]string) string {
	var text strings.Builder
	text.WriteString("# Written by Let There Be. What stands here wins over the other files.\n[Service]\n")
	names := []string{}
	for name := range wanted {
		names = append(names, name)
	}
	slices.Sort(names)
	escape := strings.NewReplacer(`\`, `\\`, `"`, `\"`, `%`, `%%`)
	for _, name := range names {
		fmt.Fprintf(&text, "Environment=\"%s=%s\"\n", name, escape.Replace(wanted[name]))
	}
	gone := []string{}
	for name := range now {
		if _, stays := wanted[name]; !stays {
			gone = append(gone, name)
		}
	}
	slices.Sort(gone)
	for _, name := range gone {
		fmt.Fprintf(&text, "UnsetEnvironment=%s\n", name)
	}
	return text.String()
}

// Where it answers on this machine, whatever it is told about others.
func (g *ollama) address() string {
	settings, _ := g.settings()
	return ollamaAt(settings["OLLAMA_HOST"])
}

func ollamaAt(host string) string {
	if _, rest, has := strings.Cut(host, "://"); has {
		host = rest
	}
	host, _, _ = strings.Cut(host, "/")
	name, port, err := net.SplitHostPort(host)
	if err != nil {
		name, port = strings.Trim(host, "[]"), "11434"
	}
	if at := net.ParseIP(name); name == "" || (at != nil && at.IsUnspecified()) {
		name = "127.0.0.1"
	}
	return net.JoinHostPort(name, port)
}

func (g *ollama) look() {}

// systemd takes what it understands and only warns about the rest. Whether Ollama can live with it shows
// when it starts.
func (g *ollama) test() error { return nil }

func (g *ollama) load() error {
	if _, err := g.control("daemon-reload"); err != nil {
		return err
	}
	_, err := g.control("restart", g.unit)
	return err
}

func (g *ollama) probe() error {
	client := &http.Client{Timeout: 3 * time.Second}
	for end := time.Now().Add(g.patience); time.Now().Before(end); time.Sleep(200 * time.Millisecond) {
		reply, err := client.Get("http://" + g.address() + "/api/version")
		if err != nil {
			continue
		}
		reply.Body.Close()
		if reply.StatusCode == http.StatusOK {
			return nil
		}
	}
	said := "Ollama does not start with this"
	if lines, err := g.log(200); err == nil {
		for _, line := range slices.Backward(lines) {
			if _, text, has := strings.Cut(line, "Error: "); has {
				said += ": " + text
				break
			}
		}
	}
	return refused(said)
}

func (g *ollama) log(lines int) ([]string, error) {
	text, err := command("", "journalctl", "--unit="+g.unit, "--lines="+strconv.Itoa(lines), "--no-pager", "--output=short-iso")
	if err != nil {
		return nil, err
	}
	if text = strings.TrimSpace(text); text == "" {
		return []string{}, nil
	}
	return strings.Split(text, "\n"), nil
}

type graphicsCard struct {
	// `10de:2684`: who made it, and which one it is.
	Code string `json:"code"`
	// What the system drives it with. Empty: nothing, so nobody can use it.
	Driver string `json:"driver"`
}

func graphicsCards(devices string) []graphicsCard {
	found := []graphicsCard{}
	all, _ := filepath.Glob(devices + "/*")
	for _, one := range all {
		text := func(name string) string {
			read, _ := os.ReadFile(filepath.Join(one, name))
			return strings.TrimPrefix(strings.TrimSpace(string(read)), "0x")
		}
		maker := text("vendor")
		// The last three are the screens of virtual machines.
		if !strings.HasPrefix(text("class"), "03") || slices.Contains([]string{"1234", "1b36", "1af4"}, maker) {
			continue
		}
		driver, _ := os.Readlink(filepath.Join(one, "driver"))
		if driver != "" {
			driver = filepath.Base(driver)
		}
		found = append(found, graphicsCard{maker + ":" + text("device"), driver})
	}
	return found
}

type shownOllama struct {
	Machine  string            `json:"machine"`
	Running  bool              `json:"running"`
	Digest   string            `json:"digest"`
	Settings map[string]string `json:"settings"`
	Cards    []graphicsCard    `json:"cards"`
	// In bytes. Of the disk that the models lie on.
	Memory   uint64 `json:"memory"`
	DiskFree uint64 `json:"diskFree"`
	DiskSize uint64 `json:"diskSize"`
}

func (g *ollama) overview() (*shownOllama, error) {
	g.changes.Lock()
	defer g.changes.Unlock()
	settings, err := g.settings()
	if err != nil {
		return nil, err
	}
	state, err := g.property("ActiveState")
	if err != nil {
		return nil, err
	}
	now, _, err := contentOf(g.file())
	if err != nil {
		return nil, err
	}
	shown := &shownOllama{
		Running: state == "active", Digest: digestOf(now), Settings: settings,
		Cards: graphicsCards("/sys/bus/pci/devices"),
	}
	shown.Machine, _ = os.Hostname()
	memory, _ := os.ReadFile("/proc/meminfo")
	kilobytes, _ := strconv.ParseUint(found(`MemTotal:\s+(\d+)`, string(memory), "0"), 10, 64)
	shown.Memory = kilobytes << 10
	var disk syscall.Statfs_t
	for _, at := range []string{settings["OLLAMA_MODELS"], "/usr/share/ollama", "/"} {
		if at != "" && syscall.Statfs(at, &disk) == nil {
			shown.DiskFree, shown.DiskSize = disk.Bavail*uint64(disk.Bsize), disk.Blocks*uint64(disk.Bsize)
			break
		}
	}
	return shown, nil
}

type ollamaWish struct {
	Digest string `json:"digest"`
	// All of them. What is missing is as Ollama has it.
	Settings map[string]string `json:"settings"`
}

func (g *ollama) change(wish ollamaWish) error {
	if len(wish.Settings) > 100 {
		return invalid("settings")
	}
	for name, value := range wish.Settings {
		if !settingName.MatchString(name) || len(value) > 2000 ||
			strings.ContainsFunc(value, func(sign rune) bool { return sign < ' ' || sign == 0x7f }) {
			return invalid(name)
		}
	}
	g.changes.Lock()
	now, _, err := contentOf(g.file())
	if err == nil && digestOf(now) != wish.Digest {
		err = conflict("file_changed")
	}
	var before map[string]string
	if err == nil {
		before, err = g.settings()
	}
	var begun *pending
	if err == nil {
		text := []byte(writtenSettings(wish.Settings, before))
		begun, err = g.changes.begin(g, map[string]*content{g.file(): {Text: text}}, 0o644)
	}
	g.changes.Unlock()
	if err != nil {
		return err
	}
	// It has answered with it, and nobody can lose their way in: that leads through this program.
	return g.changes.answer(begun.ID, true)
}

// Passes a question on, and what comes back at once, word by word.
func (g *ollama) pass() http.Handler {
	proxy := &httputil.ReverseProxy{
		FlushInterval: -1,
		Rewrite: func(r *httputil.ProxyRequest) {
			at := g.address()
			r.SetURL(&url.URL{Scheme: "http", Host: at})
			// It answers only to names that it knows.
			r.Out.Host = at
			r.Out.Header.Del("Authorization")
			r.Out.Header.Del("Origin")
		},
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			if !errors.Is(err, http.ErrAbortHandler) {
				answer(w, nil, problem{http.StatusBadGateway, "unreachable", ""})
			}
		},
	}
	return http.StripPrefix("/v1/ollama", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Pictures are large, and slow lines are slow.
		_ = http.NewResponseController(w).SetReadDeadline(time.Time{})
		proxy.ServeHTTP(w, r)
	}))
}

func (g *ollama) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /v1/ollama", func(w http.ResponseWriter, _ *http.Request) {
		shown, err := g.overview()
		answer(w, shown, err)
	})
	mux.HandleFunc("PUT /v1/ollama", func(w http.ResponseWriter, r *http.Request) {
		wish, err := read[ollamaWish](r)
		if err == nil {
			err = g.change(wish)
		}
		answer(w, struct{}{}, err)
	})
	mux.HandleFunc("GET /v1/ollama/log", func(w http.ResponseWriter, _ *http.Request) {
		lines, err := g.log(500)
		answer(w, map[string]any{"lines": lines}, err)
	})
	mux.Handle("/v1/ollama/api/", g.pass())
}
