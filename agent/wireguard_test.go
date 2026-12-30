package main

import (
	"bytes"
	"encoding/json"
	"maps"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// A phone outside, a server at home and one on the internet, each in a network of its own.
type world struct {
	t     *testing.T
	agent http.Handler
	vpn   *wireguard
	token string
	state string
}

func must(t *testing.T, name string, args ...string) string {
	t.Helper()
	out, err := command("", name, args...)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func newWorld(t *testing.T) *world {
	t.Helper()
	if os.Getenv("AGENT_REAL") == "" {
		t.Skip("needs scripts/test-agent.sh")
	}
	for name, network := range map[string]string{"phone": "192.0.2", "home": "10.20.0", "net": "203.0.113"} {
		must(t, "ip", "netns", "add", name)
		must(t, "ip", "link", "add", "to-"+name, "type", "veth", "peer", "name", "eth0", "netns", name)
		must(t, "ip", "address", "add", network+".1/24", "dev", "to-"+name)
		must(t, "ip", "link", "set", "to-"+name, "up")
		must(t, "ip", "-n", name, "address", "add", network+".2/24", "dev", "eth0")
		must(t, "ip", "-n", name, "link", "set", "eth0", "up")
		must(t, "ip", "-n", name, "link", "set", "lo", "up")
	}
	w := &world{t: t, state: t.TempDir()}
	folder := t.TempDir()
	t.Cleanup(func() {
		_, _ = command("", "ip", "link", "delete", "wg0")
		for _, name := range []string{"phone", "home", "net"} {
			must(t, "ip", "link", "delete", "to-"+name)
			must(t, "ip", "netns", "delete", name)
		}
	})
	w.start(folder)
	return w
}

// As after a restart of the machine: what is on disk is all there is.
func (w *world) start(folder string) {
	w.t.Helper()
	kept, err := openStore(w.state)
	if err != nil {
		w.t.Fatal(err)
	}
	if w.token == "" {
		if w.token, err = kept.enroll("wireguard"); err != nil {
			w.t.Fatal(err)
		}
	}
	all, err := openChanges(kept.path("changes"))
	if err != nil {
		w.t.Fatal(err)
	}
	w.vpn = newWireguard(folder, "wg0", all)
	if _, err := all.recover(w.vpn); err != nil {
		w.t.Fatal(err)
	}
	if err := w.vpn.begin(); err != nil {
		w.t.Fatal(err)
	}
	mux := http.NewServeMux()
	w.vpn.routes(mux)
	all.routes(mux)
	w.agent = &agent{store: kept, mux: mux}
}

func (w *world) ask(method, path string, input any, status int) map[string]any {
	w.t.Helper()
	body, _ := json.Marshal(input)
	request := httptest.NewRequest(method, "/v1"+path, bytes.NewReader(body))
	request.Header.Set("Authorization", "Bearer "+w.token)
	reply := httptest.NewRecorder()
	w.agent.ServeHTTP(reply, request)
	if reply.Code != status {
		w.t.Fatalf("%s %s: %d %s", method, path, reply.Code, reply.Body)
	}
	var found map[string]any
	_ = json.Unmarshal(reply.Body.Bytes(), &found)
	return found
}

func (w *world) settings(change func(*settings)) settings {
	w.t.Helper()
	now, err := w.vpn.overview()
	if err != nil {
		w.t.Fatal(err)
	}
	s := settings{Digest: now.Digest, Addresses: now.Addresses, Port: now.Port, MTU: now.MTU, Advice: now.Advice}
	change(&s)
	return s
}

func (w *world) set(change func(*settings)) {
	w.t.Helper()
	// What only the devices are told waits for nobody.
	if w.ask("PUT", "/wireguard", w.settings(change), 200)["waiting"] != nil {
		w.t.Fatal("it asks whether somebody is still there")
	}
}

// The phone takes the file as it is, as a person would.
func (w *world) connect(text string) {
	w.t.Helper()
	_, _ = command("", "ip", "-n", "phone", "link", "delete", "phone0")
	file := filepath.Join(w.t.TempDir(), "phone0.conf")
	if err := os.WriteFile(file, []byte(text), 0o600); err != nil {
		w.t.Fatal(err)
	}
	plain := must(w.t, "wg-quick", "strip", file)
	address := parsed(w.t, text).server().value("Address")
	must(w.t, "ip", "-n", "phone", "link", "add", "phone0", "type", "wireguard")
	if _, err := command(plain, "ip", "netns", "exec", "phone", "wg", "setconf", "phone0", "/dev/stdin"); err != nil {
		w.t.Fatal(err)
	}
	must(w.t, "ip", "-n", "phone", "address", "add", address, "dev", "phone0")
	must(w.t, "ip", "-n", "phone", "link", "set", "phone0", "up")
	for _, network := range []string{"10.0.0.0/8", "203.0.113.0/24"} {
		must(w.t, "ip", "-n", "phone", "route", "add", network, "dev", "phone0")
	}
}

func (w *world) reaches(address string) bool {
	_, err := command("", "ip", "netns", "exec", "phone", "ping", "-c", "1", "-W", "2", address)
	return err == nil
}

func (w *world) expect(home, internet bool) {
	w.t.Helper()
	if found := w.reaches("10.20.0.2"); found != home {
		w.t.Errorf("reaches home: %v", found)
	}
	if found := w.reaches("203.0.113.2"); found != internet {
		w.t.Errorf("reaches the internet: %v", found)
	}
}

func TestAPhoneGetsInAndOutAgain(t *testing.T) {
	w := newWorld(t)
	phone := map[string]any{"name": "Phone", "on": true, "reach": map[string]any{"kind": "everything"}}
	// Nobody could find the way without an address.
	if found := w.ask("POST", "/wireguard/devices", phone, 409); found["detail"] != "no_endpoint" {
		t.Fatal(found)
	}
	w.set(func(s *settings) { s.Advice.Endpoint = "192.0.2.1" })
	made := w.ask("POST", "/wireguard/devices", phone, 200)
	path, text := "/wireguard/devices/"+made["id"].(string), made["config"].(string)
	w.connect(text)
	w.expect(true, true)

	// Its secret was told once, and is nowhere.
	secret := parsed(t, text).server().value("PrivateKey")
	file, _ := os.ReadFile(w.vpn.file())
	if bytes.Contains(file, []byte(secret)) {
		t.Error("the secret of the device was kept")
	}
	shown, _ := json.Marshal(w.ask("GET", "/wireguard", nil, 200))
	server := parsed(t, string(file)).server().value("PrivateKey")
	if bytes.Contains(shown, []byte(server)) || bytes.Contains(shown, []byte("shared")) {
		t.Error("a secret is shown")
	}
	now, err := w.vpn.overview()
	if err != nil || len(now.Devices) != 1 || now.Devices[0].Seen == 0 || now.Devices[0].Received == 0 {
		t.Errorf("%+v %v", now, err)
	}

	phone["reach"] = map[string]any{"kind": "internet"}
	w.ask("PUT", path, phone, 200)
	w.expect(false, true)
	phone["reach"] = map[string]any{"kind": "chosen", "places": []string{"10.20.0.2"}}
	w.ask("PUT", path, phone, 200)
	w.expect(true, false)
	phone["on"] = false
	w.ask("PUT", path, phone, 200)
	w.expect(false, false)
	phone["on"], phone["reach"] = true, map[string]any{"kind": "everything"}
	w.ask("PUT", path, phone, 200)
	// The phone believes that it is still connected, and tries again after 15 seconds without an answer.
	for range 12 {
		if w.reaches("10.20.0.2") {
			break
		}
	}
	w.expect(true, true)

	fresh := w.ask("POST", path+"/key", nil, 200)["config"].(string)
	w.expect(false, false)
	w.connect(fresh)
	w.expect(true, true)
	w.ask("DELETE", path, nil, 200)
	w.expect(false, false)
	w.ask("DELETE", path, nil, 404)
}

func TestAnotherDeviceCutsNobodyOff(t *testing.T) {
	w := newWorld(t)
	w.set(func(s *settings) { s.Advice.Endpoint = "192.0.2.1" })
	device := map[string]any{"name": "Phone", "on": true, "reach": map[string]any{"kind": "everything"}}
	w.connect(w.ask("POST", "/wireguard/devices", device, 200)["config"].(string))
	w.expect(true, true)
	done := make(chan string)
	go func() {
		out, _ := command("", "ip", "netns", "exec", "phone", "ping", "-i", "0.02", "-c", "150", "10.20.0.2")
		done <- out
	}()
	for range 8 {
		id := w.ask("POST", "/wireguard/devices", device, 200)["id"].(string)
		w.ask("PUT", "/wireguard/devices/"+id, map[string]any{"name": "Tablet", "on": true, "reach": map[string]any{"kind": "internet"}, "keepalive": 20}, 200)
		w.ask("DELETE", "/wireguard/devices/"+id, nil, 200)
	}
	if out := <-done; !strings.Contains(out, " 0% packet loss") {
		t.Error(out)
	}
}

func TestNobodyIsTouchedWithoutNeed(t *testing.T) {
	w := newWorld(t)
	w.set(func(s *settings) { s.Advice.Endpoint = "192.0.2.1" })
	// One that somebody has written by hand, in their own way.
	secret, _ := newSecret()
	foreign, _ := publicOf(secret)
	file, _ := os.ReadFile(w.vpn.file())
	own := "\n[Peer]\nPublicKey=" + foreign + " # a laptop\nAllowedIPs = 10.50.0.9, 10.51.0.7/24\nEndpoint = 192.0.2.9:4000\n"
	if err := os.WriteFile(w.vpn.file(), append(file, own...), 0o600); err != nil {
		t.Fatal(err)
	}
	same := func(count int) {
		t.Helper()
		wanted, err := peersIn(must(t, "wg-quick", "strip", w.vpn.file()))
		if err != nil {
			t.Fatal(err)
		}
		running, err := peersIn(must(t, "wg", "showconf", "wg0"))
		if err != nil {
			t.Fatal(err)
		}
		if len(running) != count || !maps.Equal(wanted, running) {
			t.Errorf("%d devices wanted, file:\n%v\nrunning:\n%v", count, wanted, running)
		}
	}
	device := map[string]any{"name": "Router", "on": true, "reach": map[string]any{"kind": "everything"}}
	path := "/wireguard/devices/" + w.ask("POST", "/wireguard/devices", device, 200)["id"].(string)
	same(2)
	for _, change := range []map[string]any{
		{"networks": []string{"10.60.0.0/24"}, "keepalive": 20},
		{"networks": []string{}, "keepalive": 0},
		{"on": false},
		{"on": true},
	} {
		maps.Copy(device, change)
		w.ask("PUT", path, device, 200)
		if device["on"] == true {
			same(2)
		} else {
			same(1)
		}
	}
	w.ask("POST", path+"/key", nil, 200)
	same(2)
	// The address goes from one to the other.
	now, err := w.vpn.overview()
	if err != nil {
		t.Fatal(err)
	}
	device["on"] = true
	w.ask("DELETE", path, nil, 200)
	same(1)
	for _, one := range now.Devices {
		if !one.Foreign {
			device["addresses"] = one.Addresses
		}
	}
	w.ask("POST", "/wireguard/devices", device, 200)
	same(2)
}

func TestTheServerGoesBackWithoutAnAnswer(t *testing.T) {
	w := newWorld(t)
	countdown = time.Second
	t.Cleanup(func() { countdown = 60 * time.Second })
	before, _ := os.ReadFile(w.vpn.file())
	port := func() string { return strings.TrimSpace(must(t, "wg", "show", "wg0", "listen-port")) }
	was := port()
	w.ask("PUT", "/wireguard", w.settings(func(s *settings) { s.Port = 51999 }), 200)
	if port() != "51999" {
		t.Fatal(port())
	}
	// Two at once would not know what to go back to.
	device := map[string]any{"name": "Phone", "on": true, "reach": map[string]any{"kind": "everything"}}
	if found := w.ask("POST", "/wireguard/devices", device, 409); found["detail"] != "change_waiting" {
		t.Error(found)
	}
	time.Sleep(2500 * time.Millisecond)
	after, _ := os.ReadFile(w.vpn.file())
	if port() != was || !bytes.Equal(before, after) {
		t.Errorf("port %s, file:\n%s", port(), after)
	}
	// Somebody has changed the file in between.
	old := w.settings(func(s *settings) { s.Port = 52000 })
	if err := os.WriteFile(w.vpn.file(), append(after, "# by hand\n"...), 0o600); err != nil {
		t.Fatal(err)
	}
	if found := w.ask("PUT", "/wireguard", old, 409); found["detail"] != "file_changed" {
		t.Error(found)
	}
}

func TestAPowerCutLeavesWhatWasThere(t *testing.T) {
	w := newWorld(t)
	before, _ := os.ReadFile(w.vpn.file())
	w.ask("PUT", "/wireguard", w.settings(func(s *settings) { s.Port = 51999 }), 200)
	// Nothing of the process is left, not even its clock.
	w.vpn.changes.waiting.timer.Stop()
	must(t, "ip", "link", "delete", "wg0")
	w.start(w.vpn.folder)
	after, _ := os.ReadFile(w.vpn.file())
	if !bytes.Equal(before, after) {
		t.Errorf("not as before:\n%s", after)
	}
	if port := strings.TrimSpace(must(t, "wg", "show", "wg0", "listen-port")); port != "51820" {
		t.Error(port)
	}
}

func TestABrokenChangeIsNeverLoaded(t *testing.T) {
	w := newWorld(t)
	before, _ := os.ReadFile(w.vpn.file())
	w.vpn.changes.Lock()
	_, err := w.vpn.changes.begin(w.vpn, map[string]*content{w.vpn.file(): {Text: []byte("[Interface]\nListenPort = none\n")}}, 0o600)
	w.vpn.changes.Unlock()
	if err == nil {
		t.Fatal("taken")
	}
	after, _ := os.ReadFile(w.vpn.file())
	if !bytes.Equal(before, after) || !w.vpn.running() {
		t.Errorf("not as before:\n%s", after)
	}
}

func TestNobodyGetsInWithoutTheKey(t *testing.T) {
	kept, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	guarded := &agent{store: kept, mux: http.NewServeMux()}
	try := func(token string) int {
		request := httptest.NewRequest("GET", "/v1/status", nil)
		request.Header.Set("Authorization", "Bearer "+token)
		reply := httptest.NewRecorder()
		guarded.mux = http.NewServeMux()
		guarded.mux.HandleFunc("GET /v1/status", guarded.status)
		guarded.ServeHTTP(reply, request)
		return reply.Code
	}
	if try("") != 401 || try("x") != 401 {
		t.Error("open before anybody had a key")
	}
	old, _ := kept.enroll("wireguard")
	if try(old) != 200 {
		t.Error("the key does not open")
	}
	fresh, _ := kept.enroll("wireguard")
	if try(old) != 401 || try(fresh) != 200 {
		t.Error("the old key still opens")
	}
}

func TestAKeyIsWorthNothingElsewhere(t *testing.T) {
	kept, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := kept.enroll("wireguard"); err != nil {
		t.Fatal(err)
	}
	if kept.comesFrom("192.0.2.5:1000") != nil || kept.comesFrom("192.0.2.5:2000") != nil {
		t.Error("the first one is not let in")
	}
	if kept.comesFrom("192.0.2.6:1000") == nil {
		t.Error("another one is let in")
	}
	_, _ = kept.enroll("wireguard")
	if kept.comesFrom("[2001:db8::1]:1000") != nil || kept.comesFrom("[2001:db8::2]:1000") != nil {
		t.Error("a new address of the same machine is not let in")
	}
}

func TestTrafficByTheMinute(t *testing.T) {
	var p past
	at := time.Unix(1000, 0)
	for _, received := range []int64{100, 150, 20} {
		p.note(at, map[string]sight{"one": {Received: received}})
	}
	found := p.of("one")
	if len(found) != 2 || found[0].Received != 50 || found[1].Received != 20 {
		t.Errorf("%+v", found)
	}
}

func TestTheAddressThatTheInternetSees(t *testing.T) {
	server, err := net.ListenPacket("udp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer server.Close()
	go func() {
		question := make([]byte, 100)
		for {
			size, from, err := server.ReadFrom(question)
			if err != nil {
				return
			}
			if size < 20 {
				continue
			}
			// 192.0.2.1, as RFC 5769 writes it down.
			reply := append([]byte{1, 1, 0, 12, 0x21, 0x12, 0xa4, 0x42}, question[8:20]...)
			reply = append(reply, 0, 0x20, 0, 8, 0, 1, 0xa1, 0x47, 0xe1, 0x12, 0xa6, 0x43)
			_, _ = server.WriteTo(reply, from)
		}
	}()
	found, err := lookOutside(server.LocalAddr().String())
	if err != nil || found.Address != "192.0.2.1" || found.Shared {
		t.Errorf("%+v %v", found, err)
	}
}

func TestResolversThatDevicesCanUse(t *testing.T) {
	text := "# by hand\nsearch home\nnameserver 127.0.0.53\nnameserver 192.168.1.1\nnameserver fe80::1%eth0\nnameserver 2606:4700:4700::1111\n"
	if got := strings.Join(resolversIn(text), " "); got != "192.168.1.1 2606:4700:4700::1111" {
		t.Fatalf("got %q", got)
	}
}
