package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestReadsWhatPeopleWrite(t *testing.T) {
	text := `# a comment; with { signs }
http {
  log_format main '$remote_addr "$request" {x}';
  map $http_upgrade $up { default upgrade; '' ''; }
  server {
    listen 443 ssl; server_name a.example "b.example";
    location ~ \.php$ { fastcgi_pass unix:/run/php.sock; }
    location /${name}/x { return 200 "a \"b\" ;"; }
    content_by_lua_block { if x then y = { 1 } end }
  }
}
`
	block, err := parseNginx(text, "x.conf")
	if err != nil {
		t.Fatal(err)
	}
	http := block[0]
	if got := http.Block[0].Args[1]; got != `$remote_addr "$request" {x}` {
		t.Error(got)
	}
	server := all(http.Block, "server")[0]
	if server.Line != 5 || strings.Join(server.Block[1].Args, ",") != "a.example,b.example" {
		t.Error(server.Line, server.Block[1].Args)
	}
	places := all(server.Block, "location")
	if places[0].arg(1) != `\.php$` || places[1].arg(0) != "/${name}/x" || places[1].Block[0].arg(1) != `a "b" ;` {
		t.Error(places[0].Args, places[1].Args, places[1].Block[0].Args)
	}
	if last := server.Block[len(server.Block)-1]; last.Name != "content_by_lua_block" {
		t.Error(last.Name)
	}
	for _, broken := range []string{"a {", "a }", "a", `a "b`, "; ;"} {
		if _, err := parseNginx(broken, "x.conf"); err == nil {
			t.Errorf("took %q", broken)
		}
	}
}

func TestDoors(t *testing.T) {
	for listen, wanted := range map[string]string{
		"80": "127.0.0.1:80", "*:8080": "127.0.0.1:8080", "[::]:443": "[::1]:443",
		"10.0.0.1:81": "10.0.0.1:81", "10.0.0.1": "10.0.0.1:80", "unix:/run/x": "/run/x",
	} {
		if _, got := doorOf(listen); got != wanted {
			t.Errorf("%s: %s", listen, got)
		}
	}
}

type house struct {
	t      *testing.T
	web    *nginx
	keys   *certificates
	agent  *agent
	token  string
	target *httptest.Server
}

const folder = "/etc/nginx/"

// A fresh NGINX with a file by hand that leads to something that answers.
func newHouse(t *testing.T) *house {
	t.Helper()
	if os.Getenv("AGENT_REAL") == "" {
		t.Skip("needs scripts/test-agent.sh")
	}
	stopNginx(t)
	for _, one := range []string{"conf.d", "sites-enabled", "sites-available"} {
		if files, _ := filepath.Glob(folder + one + "/*"); len(files) > 0 {
			must(t, "rm", append([]string{"-f"}, files...)...)
		}
		if err := os.MkdirAll(folder+one, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.RemoveAll(folder + servedFolder); err != nil {
		t.Fatal(err)
	}
	h := &house{t: t}
	h.target = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "from behind")
	}))
	t.Cleanup(h.target.Close)
	h.put("conf.d/hand.conf", "# mine\nserver {\n  listen 8081;\n  server_name hand.test;\n  location / { proxy_pass "+h.target.URL+"; }\n}\n")
	// It stays, so nobody may wait for the end of what it says.
	if err := exec.Command("nginx").Run(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { stopNginx(t) })
	h.start(t.TempDir())
	return h
}

func stopNginx(t *testing.T) {
	t.Helper()
	_, _ = command("", "nginx", "-s", "stop")
	for end := time.Now().Add(5 * time.Second); time.Now().Before(end); time.Sleep(20 * time.Millisecond) {
		if _, err := os.Stat("/run/nginx.pid"); err != nil {
			return
		}
	}
}

func (h *house) put(name, text string) {
	h.t.Helper()
	if err := os.WriteFile(folder+name, []byte(text), 0o644); err != nil {
		h.t.Fatal(err)
	}
}

func (h *house) start(state string) {
	h.t.Helper()
	kept, err := openStore(state)
	if err != nil {
		h.t.Fatal(err)
	}
	if h.token == "" {
		if h.token, err = kept.enroll("nginx"); err != nil {
			h.t.Fatal(err)
		}
	}
	all, err := openChanges(kept.path("changes"))
	if err != nil {
		h.t.Fatal(err)
	}
	if h.web, err = newNginx("", all); err != nil {
		h.t.Fatal(err)
	}
	wentBack, err := all.recover(h.web)
	if err != nil {
		h.t.Fatal(err)
	}
	if wentBack {
		if err := h.web.load(); err != nil {
			h.t.Fatal(err)
		}
	}
	mux := http.NewServeMux()
	h.web.routes(mux)
	if h.keys, err = newCertificates(h.web, kept.path("certificates"), lego); err != nil {
		h.t.Fatal(err)
	}
	h.keys.routes(mux)
	all.routes(mux)
	h.agent = &agent{store: kept, mux: mux}
}

func (h *house) ask(method, path string, input any, status int) map[string]any {
	h.t.Helper()
	body, _ := json.Marshal(input)
	request := httptest.NewRequest(method, "/v1"+path, bytes.NewReader(body))
	request.Header.Set("Authorization", "Bearer "+h.token)
	reply := httptest.NewRecorder()
	h.agent.ServeHTTP(reply, request)
	if reply.Code != status {
		h.t.Fatalf("%s %s: %d %s", method, path, reply.Code, reply.Body)
	}
	var found map[string]any
	_ = json.Unmarshal(reply.Body.Bytes(), &found)
	return found
}

func (h *house) digest(name string) string {
	now, _, err := contentOf(folder + name)
	if err != nil {
		h.t.Fatal(err)
	}
	return digestOf(now)
}

func (h *house) draft(name, text string) draft {
	return draft{[]draftFile{{Path: folder + name, Digest: h.digest(name), Text: &text}}}
}

func (h *house) says(port, name string) string {
	h.t.Helper()
	request, _ := http.NewRequest("GET", "http://127.0.0.1:"+port+"/", nil)
	request.Host = name
	reply, err := (&http.Client{Timeout: 3 * time.Second, Transport: &http.Transport{DisableKeepAlives: true}}).Do(request)
	if err != nil {
		return ""
	}
	defer reply.Body.Close()
	text, _ := io.ReadAll(reply.Body)
	return string(text)
}

// Valid on disk, running, and the handwritten site answers.
func (h *house) wellAndWithout(name string) {
	h.t.Helper()
	if _, err := os.Lstat(folder + name); err == nil {
		h.t.Error(name + " is still there")
	}
	if _, err := h.web.sayings(); err != nil {
		h.t.Error("broken on disk:", err)
	}
	if got := h.says("8081", "hand.test"); got != "from behind" {
		h.t.Errorf("the site by hand says %q", got)
	}
}

const fresh = "server {\n  listen 8082;\n  server_name new.test;\n  location / { return 200 new; }\n}\n"

func TestASiteComesAndGoes(t *testing.T) {
	h := newHouse(t)
	shown := h.ask("GET", "/nginx", nil, 200)
	sites := shown["sites"].([]any)
	if len(sites) != 1 || shown["running"] != true || shown["broken"] != false {
		t.Fatal(shown["sites"], shown["running"], shown["sayings"])
	}
	first := sites[0].(map[string]any)
	if first["file"] != folder+"conf.d/hand.conf" || first["targets"].([]any)[0] != h.target.URL {
		t.Error(first)
	}

	if found := h.ask("POST", "/nginx/test", h.draft("conf.d/new.conf", fresh), 200); found["works"] != true {
		t.Fatal(found)
	}
	h.wellAndWithout("conf.d/new.conf")
	waiting := h.ask("PUT", "/nginx", h.draft("conf.d/new.conf", fresh), 200)["waiting"].(map[string]any)
	if got := h.says("8082", "new.test"); got != "new" {
		t.Fatal(got)
	}
	// Two at once would not know what to go back to.
	if found := h.ask("PUT", "/nginx", h.draft("conf.d/b.conf", fresh), 409); found["detail"] != "change_waiting" {
		t.Error(found)
	}
	h.ask("POST", "/changes/"+waiting["id"].(string)+"/keep", nil, 200)

	// Looking at what was done, with both texts.
	id := h.ask("GET", "/nginx/changes", nil, 200)["changes"].([]any)[0].(map[string]any)["id"].(string)
	file := h.ask("GET", "/nginx/changes/"+id, nil, 200)["files"].([]any)[0].(map[string]any)
	if file["before"] != nil || file["after"] != fresh || file["path"] != folder+"conf.d/new.conf" {
		t.Error(file)
	}

	gone := draft{[]draftFile{{Path: folder + "conf.d/new.conf", Digest: h.digest("conf.d/new.conf")}}}
	waiting = h.ask("PUT", "/nginx", gone, 200)["waiting"].(map[string]any)
	if got := h.says("8082", "new.test"); got != "" {
		t.Error(got)
	}
	h.ask("POST", "/changes/"+waiting["id"].(string)+"/rollback", nil, 200)
	if got := h.says("8082", "new.test"); got != "new" {
		t.Error("it did not come back:", got)
	}
}

func TestALinkSwitchesASiteOnAndOff(t *testing.T) {
	h := newHouse(t)
	if !strings.Contains(must(t, "cat", folder+"nginx.conf"), "sites-enabled") {
		t.Skip("this NGINX has no such folder")
	}
	h.put("sites-available/new", fresh)
	on := draft{[]draftFile{{Path: folder + "sites-enabled/new", Link: "../sites-available/new"}}}
	waiting := h.ask("PUT", "/nginx", on, 200)["waiting"].(map[string]any)
	if got := h.says("8082", "new.test"); got != "new" {
		t.Error(got)
	}
	h.ask("POST", "/changes/"+waiting["id"].(string)+"/rollback", nil, 200)
	h.wellAndWithout("sites-enabled/new")
	if err := os.Symlink("/etc/shadow", folder+"conf.d/x.conf"); err != nil {
		t.Fatal(err)
	}
	if _, err := h.web.text(folder + "conf.d/x.conf"); err == nil {
		t.Error("a link led outside")
	}
	// With it, NGINX would not even stop.
	must(t, "rm", folder+"conf.d/x.conf")
}

func TestWhatIsWrongNeverRuns(t *testing.T) {
	h := newHouse(t)
	for text, wanted := range map[string]string{
		"server {\n  listen 8082;\n  nonsense on;\n}\n":                                                                 folder + "conf.d/new.conf:3",
		"server {\n  listen 8082 ssl;\n  ssl_certificate /etc/ssl/no.pem;\n  ssl_certificate_key /etc/ssl/no.pem;\n}\n": "/etc/ssl/no.pem",
		"server {\n  listen 8082;\n  location / { proxy_pass http://nobody.invalid; }\n}\n":                             "nobody.invalid",
		"load_module /tmp/x.so;\n":                   "not from here",
		"server {\n  access_log /etc/cron.d/x;\n}\n": "not from here",
		"include /etc/passwd;\n":                     "not from here",
		"# -----BEGIN PRIVATE KEY-----\n":            "",
	} {
		status := 422
		if wanted == "" {
			status = 400
		}
		found := h.ask("PUT", "/nginx", h.draft("conf.d/new.conf", text), status)
		if !strings.Contains(found["detail"].(string), wanted) {
			t.Errorf("%q: %v", text, found)
		}
		h.wellAndWithout("conf.d/new.conf")
	}
	said := h.ask("POST", "/nginx/test", h.draft("conf.d/new.conf", "server {\n  nonsense on;\n}\n"), 200)
	first := said["sayings"].([]any)[0].(map[string]any)
	if said["works"] != false || first["line"] != 2.0 || first["file"] != folder+"conf.d/new.conf" {
		t.Error(said)
	}
	h.wellAndWithout("conf.d/new.conf")
	for _, path := range []string{"/etc/passwd", folder + "../passwd", folder + "conf.d/.hidden", folder + "no/x"} {
		text := ""
		h.ask("PUT", "/nginx", draft{[]draftFile{{Path: path, Text: &text}}}, 400)
	}
}

func TestASiteThatBreaksAnotherGoesBack(t *testing.T) {
	h := newHouse(t)
	// The same name, but nobody is behind it.
	text := "server {\n  listen 8081;\n  server_name hand.test;\n  location / { proxy_pass http://127.0.0.1:9; }\n}\n"
	found := h.ask("PUT", "/nginx", h.draft("conf.d/hand.conf", text), 422)
	if !strings.Contains(found["detail"].(string), "hand.test") {
		t.Error(found)
	}
	h.wellAndWithout("conf.d/new.conf")
}

func TestWithoutAnAnswerItGoesBack(t *testing.T) {
	h := newHouse(t)
	countdown = time.Second
	t.Cleanup(func() { countdown = 60 * time.Second })
	h.ask("PUT", "/nginx", h.draft("conf.d/new.conf", fresh), 200)
	time.Sleep(2500 * time.Millisecond)
	h.wellAndWithout("conf.d/new.conf")
	if got := h.says("8082", "new.test"); got != "" {
		t.Error(got)
	}
	// Somebody was quicker, by hand.
	old := h.draft("conf.d/hand.conf", "server {\n  listen 8081;\n}\n")
	text := must(t, "cat", folder+"conf.d/hand.conf") + "# and more\n"
	h.put("conf.d/hand.conf", text)
	if found := h.ask("PUT", "/nginx", old, 409); found["detail"] != "file_changed" {
		t.Error(found)
	}
	if got := must(t, "cat", folder+"conf.d/hand.conf"); got != text {
		t.Error("the change by hand is gone")
	}
}

// Is this program itself, once more, which dies in the middle of a change.
func TestDiesInTheMiddle(t *testing.T) {
	step, state := os.Getenv("AGENT_DIES_AT"), os.Getenv("AGENT_STATE")
	if step == "" {
		t.Skip("called by the next one")
	}
	reached = func(now string) {
		if now == step {
			_ = syscall.Kill(os.Getpid(), syscall.SIGKILL)
		}
	}
	h := &house{t: t}
	h.start(state)
	h.ask("PUT", "/nginx", h.draft("conf.d/new.conf", fresh), 200)
	_ = syscall.Kill(os.Getpid(), syscall.SIGKILL)
}

func TestAPowerCutAtEveryStep(t *testing.T) {
	h := newHouse(t)
	for _, step := range []string{"journal", "write", "test", "load", "probe", "waiting"} {
		state := t.TempDir()
		again := exec.Command(os.Args[0], "-test.run", "^TestDiesInTheMiddle$")
		again.Env = append(os.Environ(), "AGENT_DIES_AT="+step, "AGENT_STATE="+state)
		out, err := again.CombinedOutput()
		if err == nil || !strings.Contains(err.Error(), "killed") {
			t.Fatalf("%s: %v %s", step, err, out)
		}
		h.token = ""
		h.start(state)
		h.wellAndWithout("conf.d/new.conf")
		if got := h.says("8082", "new.test"); got != "" {
			t.Errorf("%s: what was not kept still runs", step)
		}
	}
}

func TestLogsAndNothingElse(t *testing.T) {
	h := newHouse(t)
	h.says("8081", "hand.test")
	h.ask("GET", "/nginx/log?path=/etc/shadow", nil, 404)
	h.ask("GET", "/nginx/log?path=/var/log/nginx/access.log", nil, 200)
	replies := h.ask("GET", "/nginx/replies", nil, 200)["replies"].([]any)
	if len(replies) != 2 || replies[0].(map[string]any)["works"] != true || replies[1].(map[string]any)["works"] != true {
		t.Error(replies)
	}
	// The key of one thing opens only that one.
	h.ask("GET", "/wireguard", nil, 403)
}
