package main

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"testing"
	"time"
)

const lego = "/usr/local/lib/let-there-be/lego"

// A certificate authority of our own, with a DNS that says what we want.
type authority struct {
	root  string
	names *httptest.Server
	// What came to the DNS with a wrong password.
	turnedAway int
}

func newAuthority(t *testing.T) *authority {
	t.Helper()
	if _, err := os.Stat(lego); err != nil {
		t.Skip("only in the container of agent/Dockerfile.test")
	}
	config := filepath.Join(t.TempDir(), "pebble.json")
	text := `{"pebble":{"listenAddress":"127.0.0.1:14000","managementListenAddress":"127.0.0.1:15000",
"certificate":"/pebble/certs/localhost/cert.pem","privateKey":"/pebble/certs/localhost/key.pem",
"httpPort":80,"tlsPort":443,"retryAfter":{"authz":1,"order":1},
"profiles":{"default":{"description":"as usual","validityPeriod":7776000}}}}`
	if err := os.WriteFile(config, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
	names := exec.Command("pebble-names", "-defaultIPv4", "127.0.0.1", "-defaultIPv6", "", "-dnsserver", ":8053", "-management", ":8055", "-http01", "", "-https01", "", "-tlsalpn01", "", "-doh", "")
	pebble := exec.Command("pebble", "-config", config, "-dnsserver", "127.0.0.1:8053")
	pebble.Env = append(os.Environ(), "PEBBLE_VA_NOSLEEP=1", "PEBBLE_WFE_NONCEREJECT=0", "PEBBLE_AUTHZREUSE=0")
	for _, one := range []*exec.Cmd{names, pebble} {
		var said bytes.Buffer
		one.Stdout, one.Stderr = &said, &said
		if err := one.Start(); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			_ = one.Process.Kill()
			_ = one.Wait()
			if t.Failed() {
				t.Log(said.String())
			}
		})
	}
	root, err := os.ReadFile("/pebble/certs/pebble.minica.pem")
	if err != nil {
		t.Fatal(err)
	}
	a := &authority{root: string(root)}
	// The way of lego that speaks to a program of one's own, and hands on to the DNS.
	a.names = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, password, _ := r.BasicAuth(); password != "opens-the-dns" {
			a.turnedAway++
			http.Error(w, "wrong password "+password, http.StatusUnauthorized)
			return
		}
		var said struct{ Fqdn, Value string }
		_ = json.NewDecoder(r.Body).Decode(&said)
		call := map[string]string{"/present": "set-txt", "/cleanup": "clear-txt"}[r.URL.Path]
		body, _ := json.Marshal(map[string]string{"host": said.Fqdn, "value": said.Value})
		if _, err := http.Post("http://127.0.0.1:8055/"+call, "application/json", bytes.NewReader(body)); err != nil {
			t.Error(err)
		}
	}))
	t.Cleanup(a.names.Close)
	client := &http.Client{Transport: &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}}}
	for end := time.Now().Add(10 * time.Second); ; time.Sleep(50 * time.Millisecond) {
		if _, err := client.Get("https://127.0.0.1:14000/dir"); err == nil {
			return a
		} else if time.Now().After(end) {
			t.Fatal(err)
		}
	}
}

func (a *authority) way(password string) map[string]any {
	return map[string]any{
		"authority": "https://localhost:14000/dir", "root": a.root, "email": "", "provider": "httpreq",
		"values":    map[string]string{"HTTPREQ_ENDPOINT": a.names.URL, "HTTPREQ_USERNAME": "me", "HTTPREQ_PASSWORD": password, "HTTPREQ_POLLING_INTERVAL": "1"},
		"resolvers": []string{"127.0.0.1:8053"}, "wait": 1,
	}
}

// Like `ask`, for whoever wants to see how it was refused.
func (h *house) call(method, path string, input any) (int, map[string]any) {
	h.t.Helper()
	body, _ := json.Marshal(input)
	request := httptest.NewRequest(method, path, bytes.NewReader(body))
	request.Header.Set("Authorization", "Bearer "+h.token)
	reply := httptest.NewRecorder()
	h.agent.ServeHTTP(reply, request)
	var found map[string]any
	_ = json.Unmarshal(reply.Body.Bytes(), &found)
	return reply.Code, found
}

// Waits until it is over, and gives back how it went.
func (h *house) follow(id any) job {
	h.t.Helper()
	for end := time.Now().Add(60 * time.Second); ; time.Sleep(100 * time.Millisecond) {
		_, said := h.call("GET", "/v1/nginx/jobs/"+id.(string), nil)
		text, _ := json.Marshal(said)
		var now job
		_ = json.Unmarshal(text, &now)
		if now.State != "running" {
			return now
		}
		if time.Now().After(end) {
			h.t.Fatal("it takes too long", now.Lines)
		}
	}
}

func (h *house) certificates() []map[string]any {
	_, said := h.call("GET", "/v1/nginx/certificates", nil)
	found := []map[string]any{}
	for _, one := range said["certificates"].([]any) {
		found = append(found, one.(map[string]any))
	}
	return found
}

// What somebody sees who opens this name with https.
func served(t *testing.T, name string) *x509.Certificate {
	t.Helper()
	link, err := tls.Dial("tcp", "127.0.0.1:443", &tls.Config{ServerName: name, InsecureSkipVerify: true})
	if err != nil {
		t.Fatal(err)
	}
	defer link.Close()
	return link.ConnectionState().PeerCertificates[0]
}

func secureSite(name string) string {
	return "server {\n  listen 443 ssl;\n  server_name docs.home.test;\n" +
		"  ssl_certificate " + folder + "let-there-be/certificates/" + name + "/fullchain.pem;\n" +
		"  ssl_certificate_key " + folder + "let-there-be/certificates/" + name + "/privkey.pem;\n" +
		"  location / { return 200 ok; }\n}\n"
}

func TestCertificateFromTheDNS(t *testing.T) {
	h, a := newHouse(t), newAuthority(t)
	wish := map[string]any{"name": "home", "names": []string{"home.test", "*.home.test"}, "how": "dns"}
	if status, said := h.call("POST", "/v1/nginx/certificates", wish); status != 409 || said["detail"] != "no_way" {
		t.Fatal(status, said)
	}
	// A wrong password: it says so, without saying the password, and nothing is there.
	if status, said := h.call("PUT", "/v1/nginx/certificates/way", a.way("not-the-right-one")); status != 200 {
		t.Fatal(status, said)
	}
	_, said := h.call("POST", "/v1/nginx/certificates", wish)
	went := h.follow(said["id"])
	all := strings.Join(went.Lines, "\n")
	if went.State != "failed" || !strings.Contains(all, "wrong password ***") || strings.Contains(all, "not-the-right-one") {
		t.Fatal(went)
	}
	if found := h.certificates(); len(found) != 0 {
		t.Fatal(found)
	}
	// What is not said again stays, and nothing of it is read out.
	better := map[string]any{"authority": "https://localhost:14000/dir", "root": a.root, "email": "", "provider": "httpreq",
		"values": map[string]string{"HTTPREQ_PASSWORD": "opens-the-dns"}, "resolvers": []string{"127.0.0.1:8053"}, "wait": 1}
	if status, said := h.call("PUT", "/v1/nginx/certificates/way", better); status != 200 {
		t.Fatal(status, said)
	}
	_, shown := h.call("GET", "/v1/nginx/certificates", nil)
	text, _ := json.Marshal(shown)
	if strings.Contains(string(text), "opens-the-dns") || !strings.Contains(string(text), "HTTPREQ_ENDPOINT") {
		t.Fatal(string(text))
	}
	_, said = h.call("POST", "/v1/nginx/certificates", wish)
	if status, other := h.call("POST", "/v1/nginx/certificates", wish); status != 409 || other["detail"] != "certificate_running" {
		t.Error(status, other)
	}
	if went := h.follow(said["id"]); went.State != "done" {
		t.Fatal(went)
	}
	one := h.certificates()[0]
	names := []string{}
	for _, name := range one["names"].([]any) {
		names = append(names, name.(string))
	}
	if slices.Sort(names); one["how"] != "dns" || strings.Join(names, " ") != "*.home.test home.test" {
		t.Fatal(one)
	}
	for _, file := range []string{"fullchain.pem", "privkey.pem"} {
		if info, err := os.Stat(folder + "let-there-be/certificates/home/" + file); err != nil || info.Mode().Perm() != 0o600 {
			t.Error(file, info, err)
		}
	}
	// The key is among the files, and nobody can read it.
	_, whole := h.call("GET", "/v1/nginx", nil)
	if text, _ := json.Marshal(whole); strings.Contains(string(text), "PRIVATE KEY") || !strings.Contains(string(text), "privkey.pem") {
		t.Error("the key is read out, or it is missing")
	}

	// A site takes it, and goes on with the next one without a break.
	status, now := h.call("PUT", "/v1/nginx", map[string]any{"files": []any{
		map[string]any{"path": folder + "conf.d/docs.conf", "digest": "", "text": secureSite("home")},
	}})
	if status != 200 {
		t.Fatal(status, now)
	}
	id := now["waiting"].(map[string]any)["id"].(string)
	// While somebody is asked, the new one waits.
	_, said = h.call("POST", "/v1/nginx/certificates/home/renew", nil)
	time.Sleep(6 * time.Second)
	if _, said := h.call("GET", "/v1/nginx/jobs/"+said["id"].(string), nil); said["state"] != "running" {
		t.Error("did not wait", said)
	}
	first := served(t, "docs.home.test")
	if status, said := h.call("POST", "/v1/changes/"+id+"/keep", nil); status != 200 {
		t.Fatal(status, said)
	}
	if went := h.follow(said["id"]); went.State != "done" {
		t.Fatal(went)
	}
	if served(t, "docs.home.test").SerialNumber.Cmp(first.SerialNumber) == 0 {
		t.Error("still the old one")
	}
	// Those who undo something later must not get the old key, and nobody may find it.
	for _, file := range changeFiles(t, h) {
		if text, _ := os.ReadFile(file); bytes.Contains(text, []byte("PRIVATE KEY")) {
			t.Error("a key was left in", file)
		}
	}
	if status, said := h.call("DELETE", "/v1/nginx/certificates/home", nil); status != 409 || said["detail"] != "certificate_used" {
		t.Error(status, said)
	}
	if used := h.certificates()[0]["sites"].([]any); len(used) != 1 || used[0] != "docs.home.test" {
		t.Error(used)
	}

	// Twice a day it looks. It is not time yet, so nothing happens and nothing is loaded.
	before := served(t, "docs.home.test")
	h.keys.renewAll()
	if after := served(t, "docs.home.test"); after.SerialNumber.Cmp(before.SerialNumber) != 0 {
		t.Error("renewed far too early")
	}
	if problem := h.certificates()[0]["problem"]; problem != "" {
		t.Error(problem)
	}
}

func changeFiles(t *testing.T, h *house) []string {
	t.Helper()
	found := []string{}
	_ = filepath.WalkDir(h.web.changes.folder, func(path string, entry os.DirEntry, err error) error {
		if err == nil && !entry.IsDir() {
			found = append(found, path)
		}
		return err
	})
	return found
}

func TestCertificateOverPort80(t *testing.T) {
	// As the service runs, and with workers who are nobody special.
	before := syscall.Umask(0o077)
	t.Cleanup(func() { syscall.Umask(before) })
	h, a := newHouse(t), newAuthority(t)
	h.put("conf.d/door.conf", "server {\n  listen 80 default_server;\n  location ^~ /.well-known/acme-challenge/ { root "+folder+"let-there-be/answers; }\n  location / { return 444; }\n}\n")
	must(t, "nginx", "-s", "reload")
	way := a.way("")
	way["provider"], way["values"] = "", map[string]string{}
	if status, said := h.call("PUT", "/v1/nginx/certificates/way", way); status != 200 {
		t.Fatal(status, said)
	}
	for _, how := range []string{"dns", "http"} {
		names := []string{"docs.home.test"}
		if how == "http" {
			names[0] = "*.home.test"
		}
		if status, _ := h.call("POST", "/v1/nginx/certificates", map[string]any{"name": "docs", "names": names, "how": how}); status < 400 {
			t.Error("took", how, names)
		}
	}
	_, said := h.call("POST", "/v1/nginx/certificates", map[string]any{"name": "docs", "names": []string{"docs.home.test"}, "how": "http"})
	if went := h.follow(said["id"]); went.State != "done" {
		t.Fatal(went)
	}
	// Another name for the same certificate: it gets a new one.
	_, said = h.call("POST", "/v1/nginx/certificates", map[string]any{"name": "docs", "names": []string{"docs.home.test", "wiki.home.test"}, "how": "http"})
	if went := h.follow(said["id"]); went.State != "done" || len(h.certificates()[0]["names"].([]any)) != 2 {
		t.Fatal(went, h.certificates())
	}
	if status, said := h.call("DELETE", "/v1/nginx/certificates/docs", nil); status != 200 {
		t.Fatal(status, said)
	}
	if found := h.certificates(); len(found) != 0 {
		t.Error(found)
	}
}

func pairFor(t *testing.T, name string, until time.Time) (string, string) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	form := &x509.Certificate{SerialNumber: big.NewInt(time.Now().UnixNano()), DNSNames: []string{name}, NotBefore: time.Now().Add(-48 * time.Hour), NotAfter: until}
	made, err := x509.CreateCertificate(rand.Reader, form, form, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	secret, _ := x509.MarshalPKCS8PrivateKey(key)
	return string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: made})), string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: secret}))
}

func TestCertificateThatSomebodyBrings(t *testing.T) {
	h := newHouse(t)
	later := time.Now().AddDate(1, 0, 0)
	chain, key := pairFor(t, "own.test", later)
	other, otherKey := pairFor(t, "own.test", later)
	old, oldKey := pairFor(t, "own.test", time.Now().Add(-time.Hour))
	for detail, wish := range map[string][2]string{
		"certificate": {"nonsense", key}, "certificate_key": {chain, otherKey},
		"certificate_chain": {chain + other, key}, "certificate_expired": {old, oldKey},
	} {
		if status, said := h.call("PUT", "/v1/nginx/certificates/own", map[string]any{"chain": wish[0], "key": wish[1]}); status != 400 || said["detail"] != detail {
			t.Error(detail, status, said)
		}
	}
	if status, said := h.call("PUT", "/v1/nginx/certificates/own", map[string]any{"chain": chain, "key": key}); status != 200 {
		t.Fatal(status, said)
	}
	one := h.certificates()[0]
	if one["how"] != "brought" || one["name"] != "own" || one["names"].([]any)[0] != "own.test" {
		t.Error(one)
	}
	for _, name := range []string{"..", "Own", "a/b", ".x"} {
		if status, _ := h.call("PUT", "/v1/nginx/certificates/"+strings.ReplaceAll(name, "/", "%2F"), map[string]any{"chain": chain, "key": key}); status < 300 {
			t.Error("took", name)
		}
	}
}

func TestWaysThatAreRefused(t *testing.T) {
	h := newHouse(t)
	if _, err := os.Stat(lego); err != nil {
		t.Skip("only in the container of agent/Dockerfile.test")
	}
	for name, change := range map[string]map[string]any{
		"a program of one's own":  {"provider": "exec", "values": map[string]string{"EXEC_PATH": "/bin/sh"}},
		"an option as a provider": {"provider": "--help"},
		"a value of its own":      {"provider": "cloudflare", "values": map[string]string{"LD_PRELOAD": "/tmp/x.so"}},
		"a file of the machine":   {"provider": "gcloud", "values": map[string]string{"GCE_SERVICE_ACCOUNT_FILE": "/etc/shadow"}},
		"without encryption":      {"authority": "http://ca.test/dir"},
		"an option as a resolver": {"resolvers": []string{"--path"}},
	} {
		wish := map[string]any{"authority": "", "root": "", "email": "", "provider": "", "values": map[string]string{}, "resolvers": []string{}, "wait": 0}
		for field, value := range change {
			wish[field] = value
		}
		if status, _ := h.call("PUT", "/v1/nginx/certificates/way", wish); status != 400 {
			t.Error("took", name, status)
		}
	}
}
