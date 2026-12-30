package main

import (
	"strings"
	"testing"
)

const handwritten = `# My own notes
[Interface]
Address = 10.8.0.1/24
ListenPort = 51820
PrivateKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
PostUp = echo hello   # stays

[Peer]
# The old laptop
PublicKey = BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBA=
AllowedIPs = 10.8.0.2/32
`

func parsed(t *testing.T, text string) *config {
	t.Helper()
	c, err := parseConfig(text)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestHandwrittenLinesStayToTheLetter(t *testing.T) {
	c := parsed(t, handwritten)
	if c.text() != handwritten {
		t.Fatalf("changed without a reason:\n%s", c.text())
	}
	c.set(map[string]string{"ListenPort": "51900", "MTU": "1400"})
	text := c.text()
	for _, line := range []string{"# My own notes", "PostUp = echo hello   # stays", "# The old laptop", "ListenPort = 51900", "MTU = 1400"} {
		if !strings.Contains(text, line+"\n") {
			t.Errorf("%q is missing in:\n%s", line, text)
		}
	}
	if strings.Contains(text, "51820") {
		t.Error("the old port is still there")
	}
}

func TestDevicesComeBackAsTheyWereWritten(t *testing.T) {
	c := parsed(t, handwritten)
	addresses, err := c.free()
	if err != nil || strings.Join(addresses, " ") != "10.8.0.3/32" {
		t.Fatalf("not the next free one: %v %v", addresses, err)
	}
	made := &device{
		ID: "one", Name: "Phone, \"mine\"\n[Peer]", On: false, PublicKey: "C=", shared: "D=", Keepalive: 20,
		Addresses: addresses, Networks: []string{"192.168.9.0/24"}, Reach: reach{Kind: "chosen", Places: []string{"10.0.0.5/32"}},
	}
	c.pieces = append(c.pieces, piece{device: made})
	c.advice = advice{Endpoint: "home.example.com", DNS: []string{"10.8.0.1"}, Routes: []string{"0.0.0.0/0"}}
	again := parsed(t, c.text())
	if again.text() != c.text() {
		t.Fatalf("different the second time:\n%s", again.text())
	}
	found, err := again.find("one")
	if err != nil {
		t.Fatal(err)
	}
	if found.Name != made.Name || found.On || found.shared != "D=" || found.Keepalive != 20 || strings.Join(found.Addresses, " ") != "10.8.0.3/32" {
		t.Errorf("%+v", found)
	}
	if len(again.sections()) != 2 {
		t.Errorf("a name became a section: %+v", again.sections())
	}
}

func TestSettingsThatCannotBe(t *testing.T) {
	good := settings{Port: 51820, Addresses: []string{"10.8.0.1/24"}}
	if err := good.check(); err != nil {
		t.Fatal(err)
	}
	for name, change := range map[string]func(*settings){
		"port":     func(s *settings) { s.Port = 0 },
		"mtu":      func(s *settings) { s.MTU = 100 },
		"address":  func(s *settings) { s.Addresses = []string{"10.8.0.1"} },
		"line":     func(s *settings) { s.Addresses = []string{"10.8.0.1/24\nPostUp = reboot"} },
		"endpoint": func(s *settings) { s.Advice.Endpoint = "home example" },
		"dns":      func(s *settings) { s.Advice.DNS = []string{"router"} },
	} {
		bad := good
		change(&bad)
		if bad.check() == nil {
			t.Errorf("taken: %s", name)
		}
	}
}
