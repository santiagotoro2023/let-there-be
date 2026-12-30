package main

import (
	"bytes"
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
)

type wireguard struct {
	folder  string
	device  string
	changes *changes
	past    past
}

func newWireguard(folder, device string, changes *changes) *wireguard {
	return &wireguard{folder: folder, device: device, changes: changes}
}

func (g *wireguard) name() string { return "wireguard" }

// `probe` asks the interface itself, which says enough.
func (g *wireguard) look() {}

func (g *wireguard) file() string { return filepath.Join(g.folder, g.device+".conf") }

// Fixed programs with fixed lists of arguments, never a shell.
func command(input string, name string, args ...string) (string, error) {
	within, done := context.WithTimeout(context.Background(), 20*time.Second)
	defer done()
	cmd := exec.CommandContext(within, name, args...)
	cmd.Stdin = strings.NewReader(input)
	var out, said bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &said
	if err := cmd.Run(); err != nil {
		words := strings.TrimSpace(said.String())
		return "", fmt.Errorf("%s: %w: %s", name, err, words)
	}
	return out.String(), nil
}

func (g *wireguard) read() (*config, string, error) {
	text, err := os.ReadFile(g.file())
	if err != nil {
		return nil, "", err
	}
	c, err := parseConfig(string(text))
	sum := sha256.Sum256(text)
	return c, hex.EncodeToString(sum[:]), err
}

func (g *wireguard) running() bool {
	_, err := net.InterfaceByName(g.device)
	return err == nil
}

// On a fresh machine it makes the server, otherwise it starts what is there.
func (g *wireguard) begin() error {
	if _, err := os.Stat(g.file()); errors.Is(err, fs.ErrNotExist) {
		if err := g.make(); err != nil {
			return err
		}
	}
	if !g.running() {
		return g.load()
	}
	return g.guard()
}

func (g *wireguard) make() error {
	secret, err := newSecret()
	if err != nil {
		return err
	}
	// A network of its own that hardly any house has, so that nothing overlaps.
	pick := make([]byte, 2)
	if _, err := rand.Read(pick); err != nil {
		return err
	}
	network := fmt.Sprintf("10.%d.%d.1/24", 64+int(pick[0])%128, pick[1])
	text := fmt.Sprintf("[Interface]\nAddress = %s\nListenPort = 51820\nPrivateKey = %s\n", network, secret)
	return writeWhole(g.file(), []byte(text), 0o600)
}

func newSecret() (string, error) {
	key, err := ecdh.X25519().GenerateKey(rand.Reader)
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(key.Bytes()), nil
}

func publicOf(secret string) (string, error) {
	raw, err := base64.StdEncoding.DecodeString(secret)
	if err != nil {
		return "", err
	}
	key, err := ecdh.X25519().NewPrivateKey(raw)
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(key.PublicKey().Bytes()), nil
}

// Tried on an interface that nobody uses: WireGuard cannot check a file otherwise.
func (g *wireguard) test() error {
	plain, err := command("", "wg-quick", "strip", g.file())
	if err != nil {
		return err
	}
	const trial = "let-there-be-t"
	_, _ = command("", "ip", "link", "delete", trial)
	if _, err := command("", "ip", "link", "add", trial, "type", "wireguard"); err != nil {
		return err
	}
	_, err = command(plain, "wg", "setconf", trial, "/dev/stdin")
	_, gone := command("", "ip", "link", "delete", trial)
	return errors.Join(err, gone)
}

func (g *wireguard) load() error {
	if g.running() {
		// It may have been started with another file than the one that is there by now.
		if _, err := command("", "ip", "link", "delete", g.device); err != nil {
			return err
		}
	}
	if _, err := command("", "wg-quick", "up", g.file()); err != nil {
		return err
	}
	return g.guard()
}

func (g *wireguard) probe() error {
	c, _, err := g.read()
	if err != nil {
		return err
	}
	port, err := command("", "wg", "show", g.device, "listen-port")
	if err != nil {
		return err
	}
	if wanted := c.server().value("ListenPort"); wanted != "" && strings.TrimSpace(port) != wanted {
		return fmt.Errorf("it listens on port %s instead of %s", strings.TrimSpace(port), wanted)
	}
	return nil
}

// What WireGuard knows about a device, always written the same way so that it can be compared.
type peer struct {
	shared, allowed, keepalive, endpoint string
}

func peersIn(text string) (map[string]peer, error) {
	// Without our marks a device of ours is a section like any other.
	lines := slices.DeleteFunc(strings.Split(text, "\n"), func(line string) bool {
		return strings.HasPrefix(strings.TrimSpace(line), "#")
	})
	c, err := parseConfig(strings.Join(lines, "\n"))
	if err != nil {
		return nil, err
	}
	found := map[string]peer{}
	for _, one := range c.sections() {
		if one.name != "peer" {
			continue
		}
		allowed := []string{}
		for _, from := range one.values("AllowedIPs") {
			if address, err := netip.ParseAddr(from); err == nil {
				from = netip.PrefixFrom(address, address.BitLen()).String()
			}
			prefix, err := netip.ParsePrefix(from)
			if err != nil {
				return nil, err
			}
			allowed = append(allowed, prefix.Masked().String())
		}
		slices.Sort(allowed)
		keepalive := one.value("PersistentKeepalive")
		if keepalive == "" || keepalive == "off" {
			keepalive = "0"
		}
		found[one.value("PublicKey")] = peer{one.value("PresharedKey"), strings.Join(slices.Compact(allowed), ", "), keepalive, one.value("Endpoint")}
	}
	return found, nil
}

// Devices come and go without anybody else being cut off. `wg syncconf` is made for that, but it writes
// every device again, and now and then one that was just sending gets no more answers. So only what
// differs is touched.
func (g *wireguard) sync() error {
	plain, err := command("", "wg-quick", "strip", g.file())
	if err != nil {
		return err
	}
	running, err := command("", "wg", "showconf", g.device)
	if err != nil {
		return err
	}
	wanted, err := peersIn(plain)
	if err != nil {
		return err
	}
	known, err := peersIn(running)
	if err != nil {
		return err
	}
	for key, now := range known {
		// Another shared key is a new beginning, and a missing one could not be said otherwise.
		if then, ok := wanted[key]; !ok || then.shared != now.shared {
			if _, err := command("", "wg", "set", g.device, "peer", key, "remove"); err != nil {
				return err
			}
			delete(known, key)
		}
	}
	var changed strings.Builder
	for key, then := range wanted {
		now, ok := known[key]
		// Where a device was seen last is for WireGuard to know.
		if ok && then.allowed == now.allowed && then.keepalive == now.keepalive {
			continue
		}
		fmt.Fprintf(&changed, "[Peer]\nPublicKey = %s\nAllowedIPs = %s\nPersistentKeepalive = %s\n", key, then.allowed, then.keepalive)
		if then.shared != "" {
			fmt.Fprintf(&changed, "PresharedKey = %s\n", then.shared)
		}
		if then.endpoint != "" && !ok {
			fmt.Fprintf(&changed, "Endpoint = %s\n", then.endpoint)
		}
	}
	if changed.Len() > 0 {
		if _, err := command(changed.String(), "wg", "addconf", g.device, "/dev/stdin"); err != nil {
			return err
		}
	}
	return g.guard()
}

var private = []string{"10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16", "100.64.0.0/10", "127.0.0.0/8", "224.0.0.0/4"}
var private6 = []string{"fc00::/7", "fe80::/10", "ff00::/8", "::1/128"}

// Marks the routes that we have made.
const ours = "199"

// Who may reach what, and that answers find their way back. A table of our own, so no rule of somebody
// else is touched. It is replaced in one go.
func (g *wireguard) guard() error {
	c, _, err := g.read()
	if err != nil {
		return err
	}
	// Those of a device that has gone must not stay. Ours have a number of their own.
	for _, version := range []string{"-4", "-6"} {
		if _, err := command("", "ip", version, "route", "flush", "dev", g.device, "proto", ours); err != nil {
			return err
		}
	}
	var forward, input, back strings.Builder
	for _, one := range c.devices() {
		if !one.On {
			continue
		}
		for _, network := range one.Networks {
			if _, err := command("", "ip", "route", "replace", network, "dev", g.device, "proto", ours); err != nil {
				return err
			}
		}
		for _, from := range slices.Concat(one.Addresses, one.Networks) {
			prefix, err := netip.ParsePrefix(from)
			if err != nil {
				return err
			}
			kind, closed := "ip", private
			if prefix.Addr().Is6() {
				kind, closed = "ip6", private6
			}
			rule := fmt.Sprintf("    %s saddr %s ", kind, from)
			switch one.Reach.Kind {
			case "internet":
				fmt.Fprintf(&forward, "%s%s daddr != { %s } accept\n", rule, kind, strings.Join(closed, ", "))
			case "chosen":
				places := slices.DeleteFunc(slices.Clone(one.Reach.Places), func(place string) bool {
					return strings.Contains(place, ":") != prefix.Addr().Is6()
				})
				if len(places) > 0 {
					fmt.Fprintf(&forward, "%s%s daddr { %s } accept\n", rule, kind, strings.Join(places, ", "))
				}
			default:
				fmt.Fprintf(&forward, "%saccept\n", rule)
				fmt.Fprintf(&input, "%saccept\n", rule)
			}
			// Without names nothing works, whatever else a device may reach.
			for _, dns := range c.advice.DNS {
				if strings.Contains(dns, ":") == prefix.Addr().Is6() {
					line := fmt.Sprintf("%s%s daddr %s meta l4proto { tcp, udp } th dport 53 accept\n", rule, kind, dns)
					forward.WriteString(line)
					input.WriteString(line)
				}
			}
		}
	}
	for _, text := range c.server().values("Address") {
		network, err := netip.ParsePrefix(text)
		if err != nil {
			continue
		}
		kind := "ip"
		if network.Addr().Is6() {
			kind = "ip6"
		}
		fmt.Fprintf(&back, "    %s saddr %s oifname != %q masquerade\n", kind, network.Masked(), g.device)
	}
	// Devices that stood in the file before us keep what they had.
	for _, one := range c.sections() {
		for _, from := range one.values("AllowedIPs") {
			if prefix, err := netip.ParsePrefix(from); err == nil && prefix.Bits() > 0 {
				kind := "ip"
				if prefix.Addr().Is6() {
					kind = "ip6"
				}
				fmt.Fprintf(&forward, "    %s saddr %s accept\n", kind, prefix)
				fmt.Fprintf(&input, "    %s saddr %s accept\n", kind, prefix)
			}
		}
	}
	rules := fmt.Sprintf(`table inet let_there_be_vpn
delete table inet let_there_be_vpn
table inet let_there_be_vpn {
  chain forward {
    type filter hook forward priority 0; policy accept;
    iifname != %[1]q return
    ct state established,related accept
%[2]s    drop
  }
  chain input {
    type filter hook input priority 0; policy accept;
    iifname != %[1]q return
    ct state established,related accept
    meta l4proto { icmp, ipv6-icmp } accept
%[3]s    drop
  }
  chain postrouting {
    type nat hook postrouting priority 100; policy accept;
%[4]s  }
}
`, g.device, forward.String(), input.String(), back.String())
	if _, err := command(rules, "nft", "-f", "-"); err != nil {
		return err
	}
	return g.throughDocker()
}

// Docker closes the way through a machine for everybody else, and has one place where that is said.
func (g *wireguard) throughDocker() error {
	if _, err := command("", "iptables", "-w", "-S", "DOCKER-USER"); err != nil {
		return nil
	}
	for _, rule := range [][]string{{"-i", g.device, "-j", "ACCEPT"}, {"-o", g.device, "-j", "ACCEPT"}} {
		if _, err := command("", "iptables", append([]string{"-w", "-C", "DOCKER-USER"}, rule...)...); err == nil {
			continue
		}
		if _, err := command("", "iptables", append([]string{"-w", "-I", "DOCKER-USER"}, rule...)...); err != nil {
			return err
		}
	}
	return nil
}

// What a device sees of itself.
type sight struct {
	Endpoint string `json:"endpoint"`
	// In seconds since 1970. 0: never.
	Seen     int64 `json:"seen"`
	Received int64 `json:"received"`
	Sent     int64 `json:"sent"`
}

func (g *wireguard) sights() (map[string]sight, error) {
	found := map[string]sight{}
	if !g.running() {
		return found, nil
	}
	dump, err := command("", "wg", "show", g.device, "dump")
	if err != nil {
		return nil, err
	}
	for _, line := range strings.Split(strings.TrimSpace(dump), "\n")[1:] {
		part := strings.Split(line, "\t")
		if len(part) < 8 {
			continue
		}
		one := sight{Endpoint: part[2]}
		if one.Endpoint == "(none)" {
			one.Endpoint = ""
		}
		one.Seen, _ = strconv.ParseInt(part[4], 10, 64)
		one.Received, _ = strconv.ParseInt(part[5], 10, 64)
		one.Sent, _ = strconv.ParseInt(part[6], 10, 64)
		found[part[0]] = one
	}
	return found, nil
}

type shownDevice struct {
	device
	sight
	// It stood in the file before us. We show it and leave it alone.
	Foreign bool `json:"foreign"`
}
type overview struct {
	Running    bool          `json:"running"`
	Forwarding bool          `json:"forwarding"`
	Digest     string        `json:"digest"`
	PublicKey  string        `json:"publicKey"`
	Addresses  []string      `json:"addresses"`
	Port       int           `json:"port"`
	MTU        int           `json:"mtu"`
	Advice     advice        `json:"advice"`
	Devices    []shownDevice `json:"devices"`
	Waiting    *shownChange  `json:"waiting"`
	// Lines that run commands. Somebody has written them, and they stay.
	Commands []string `json:"commands"`
	// The networks that this machine stands in, and who leads out of them. Good to propose.
	Networks []string `json:"networks"`
	// Who turns names into addresses for this machine, and so could do it for its devices.
	Resolvers []string `json:"resolvers"`
}

func (g *wireguard) surroundings() (networks []string, resolvers []string) {
	gateway := ""
	networks = []string{}
	routes, err := command("", "ip", "-4", "route", "show", "table", "main")
	if err != nil {
		return networks, resolversOr("")
	}
	for _, line := range strings.Split(routes, "\n") {
		word := strings.Fields(line)
		if len(word) > 2 && word[0] == "default" && word[1] == "via" && gateway == "" {
			gateway = word[2]
		} else if len(word) > 0 && strings.Contains(line, "scope link") && !strings.Contains(line, "dev "+g.device) {
			if network, err := netip.ParsePrefix(word[0]); err == nil {
				networks = append(networks, network.String())
			}
		}
	}
	return networks, resolversOr(gateway)
}

func (g *wireguard) overview() (*overview, error) {
	g.changes.Lock()
	defer g.changes.Unlock()
	c, digest, err := g.read()
	if err != nil {
		return nil, err
	}
	seen, err := g.sights()
	if err != nil {
		return nil, err
	}
	server := c.server()
	key, err := publicOf(server.value("PrivateKey"))
	if err != nil {
		return nil, fmt.Errorf("the key of the server: %w", err)
	}
	forwarding, _ := os.ReadFile("/proc/sys/net/ipv4/ip_forward")
	shown := &overview{
		Running: g.running(), Forwarding: strings.TrimSpace(string(forwarding)) == "1",
		Digest: digest, PublicKey: key, Addresses: server.values("Address"),
		Advice: c.advice, Devices: []shownDevice{}, Commands: []string{},
	}
	shown.Networks, shown.Resolvers = g.surroundings()
	shown.Port, _ = strconv.Atoi(server.value("ListenPort"))
	shown.MTU, _ = strconv.Atoi(server.value("MTU"))
	for _, name := range []string{"PreUp", "PostUp", "PreDown", "PostDown"} {
		for _, one := range server.values(name) {
			shown.Commands = append(shown.Commands, name+" = "+one)
		}
	}
	for _, one := range c.devices() {
		shown.Devices = append(shown.Devices, shownDevice{device: *one, sight: seen[one.PublicKey]})
	}
	for _, one := range c.sections() {
		if one.name != "peer" {
			continue
		}
		public := one.value("PublicKey")
		shown.Devices = append(shown.Devices, shownDevice{
			device: device{ID: public, On: true, PublicKey: public, Addresses: one.values("AllowedIPs"), Reach: reach{Kind: "everything"}},
			sight:  seen[public], Foreign: true,
		})
	}
	if now := g.changes.waiting; now != nil {
		shown.Waiting = &shownChange{now.ID, now.until}
	}
	return shown, nil
}

type wish struct {
	Name      string   `json:"name"`
	Person    string   `json:"person"`
	On        bool     `json:"on"`
	Reach     reach    `json:"reach"`
	Networks  []string `json:"networks"`
	Keepalive int      `json:"keepalive"`
	// Empty: the next free ones.
	Addresses []string `json:"addresses"`
}

func isPlain(text string, most int) bool {
	return len(text) <= most && !strings.ContainsFunc(text, unicode.IsControl)
}

func prefixes(all []string, detail string) ([]string, error) {
	found := []string{}
	for _, text := range all {
		if address, err := netip.ParseAddr(text); err == nil && address.Zone() == "" {
			found = append(found, netip.PrefixFrom(address, address.BitLen()).String())
			continue
		}
		prefix, err := netip.ParsePrefix(text)
		if err != nil {
			return nil, invalid(detail)
		}
		found = append(found, prefix.Masked().String())
	}
	return found, nil
}

// Takes over what somebody wants, if WireGuard and the rules can do something with it.
func (w wish) into(d *device) error {
	if w.Name == "" || !isPlain(w.Name, 100) || !isPlain(w.Person, 100) {
		return invalid("name")
	}
	if !slices.Contains([]string{"everything", "internet", "chosen"}, w.Reach.Kind) {
		return invalid("reach")
	}
	if w.Keepalive < 0 || w.Keepalive > 65535 {
		return invalid("keepalive")
	}
	places, err := prefixes(w.Reach.Places, "reach")
	if err != nil {
		return err
	}
	networks, err := prefixes(w.Networks, "networks")
	if err != nil {
		return err
	}
	for _, one := range networks {
		// Everything would lead to this one device.
		if strings.HasSuffix(one, "/0") {
			return invalid("networks")
		}
	}
	if len(w.Addresses) > 0 {
		if d.Addresses, err = prefixes(w.Addresses, "addresses"); err != nil {
			return err
		}
		for _, one := range d.Addresses {
			if prefix := netip.MustParsePrefix(one); !prefix.IsSingleIP() {
				return invalid("addresses")
			}
		}
	}
	if w.Reach.Kind != "chosen" {
		places = nil
	}
	d.Name, d.Person, d.On, d.Keepalive = w.Name, w.Person, w.On, w.Keepalive
	d.Reach, d.Networks = reach{w.Reach.Kind, places}, networks
	return nil
}

// Two devices with one address: WireGuard would give it to the last one, without a word.
func (c *config) clash(d *device) error {
	taken := []string{}
	for _, one := range c.sections() {
		taken = append(taken, one.values("AllowedIPs")...)
		for _, own := range one.values("Address") {
			if prefix, err := netip.ParsePrefix(own); err == nil {
				taken = append(taken, netip.PrefixFrom(prefix.Addr(), prefix.Addr().BitLen()).String())
			}
		}
	}
	for _, one := range c.devices() {
		if one.ID != d.ID {
			taken = append(taken, slices.Concat(one.Addresses, one.Networks)...)
		}
	}
	for _, own := range slices.Concat(d.Addresses, d.Networks) {
		if slices.Contains(taken, own) {
			return conflict("address_clash")
		}
	}
	return nil
}

// Changes the devices, and only them. If WireGuard does not take it, the file is as before.
func (g *wireguard) edit(do func(*config) error) error {
	g.changes.Lock()
	defer g.changes.Unlock()
	// Going back would take it away again.
	if g.changes.waiting != nil {
		return conflict("change_waiting")
	}
	before, err := os.ReadFile(g.file())
	if err != nil {
		return err
	}
	c, err := parseConfig(string(before))
	if err != nil {
		return err
	}
	if err := do(c); err != nil {
		return err
	}
	if err := writeWhole(g.file(), []byte(c.text()), 0o600); err != nil {
		return err
	}
	if err := g.sync(); err != nil {
		return errors.Join(refused(err.Error()), writeWhole(g.file(), before, 0o600), g.sync())
	}
	return nil
}

func (c *config) find(id string) (*device, error) {
	for _, one := range c.devices() {
		if one.ID == id {
			return one, nil
		}
	}
	return nil, notFound()
}

// Gives it new keys, and what it has to be told. That holds its secret, which is kept nowhere.
func (c *config) introduce(d *device) (string, error) {
	secret, err := newSecret()
	if err != nil {
		return "", err
	}
	if d.PublicKey, err = publicOf(secret); err != nil {
		return "", err
	}
	shared := make([]byte, 32)
	if _, err := rand.Read(shared); err != nil {
		return "", err
	}
	d.shared = base64.StdEncoding.EncodeToString(shared)
	server := c.server()
	public, err := publicOf(server.value("PrivateKey"))
	if err != nil {
		return "", err
	}
	if c.advice.Endpoint == "" {
		return "", conflict("no_endpoint")
	}
	lines := []string{"[Interface]", "PrivateKey = " + secret, "Address = " + strings.Join(d.Addresses, ", ")}
	if len(c.advice.DNS) > 0 {
		lines = append(lines, "DNS = "+strings.Join(c.advice.DNS, ", "))
	}
	if mtu := server.value("MTU"); mtu != "" {
		lines = append(lines, "MTU = "+mtu)
	}
	routes := c.advice.Routes
	if len(routes) == 0 || d.Reach.Kind == "internet" {
		routes = []string{"0.0.0.0/0", "::/0"}
	}
	port := server.value("ListenPort")
	keepalive := d.Keepalive
	if keepalive == 0 {
		// Without it a phone behind a router is not reached any more after a few minutes.
		keepalive = 25
	}
	lines = append(lines, "", "[Peer]", "PublicKey = "+public, "PresharedKey = "+d.shared,
		"Endpoint = "+net.JoinHostPort(strings.Trim(c.advice.Endpoint, "[]"), port),
		"AllowedIPs = "+strings.Join(routes, ", "),
		"PersistentKeepalive = "+strconv.Itoa(keepalive))
	return strings.Join(lines, "\n") + "\n", nil
}

type settings struct {
	Digest    string   `json:"digest"`
	Addresses []string `json:"addresses"`
	Port      int      `json:"port"`
	MTU       int      `json:"mtu"`
	Advice    advice   `json:"advice"`
	// Every device then needs a new file.
	NewKey bool `json:"newKey"`
}

var hostName = regexp.MustCompile(`^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$`)

func (s settings) check() error {
	if s.Port < 1 || s.Port > 65535 {
		return invalid("port")
	}
	if s.MTU != 0 && (s.MTU < 1280 || s.MTU > 9000) {
		return invalid("mtu")
	}
	if len(s.Addresses) == 0 {
		return invalid("addresses")
	}
	for _, one := range s.Addresses {
		if prefix, err := netip.ParsePrefix(one); err != nil || prefix.IsSingleIP() || prefix.Bits() < 8 {
			return invalid("addresses")
		}
	}
	if end := s.Advice.Endpoint; end != "" {
		if _, err := netip.ParseAddr(strings.Trim(end, "[]")); err != nil && !hostName.MatchString(end) {
			return invalid("endpoint")
		}
	}
	for _, one := range s.Advice.DNS {
		if _, err := netip.ParseAddr(one); err != nil {
			return invalid("dns")
		}
	}
	return nil
}

// Of the server itself. It goes back by itself if nobody says that they are still there. Nil: nobody was
// cut off by it, so nobody has to say anything.
func (g *wireguard) change(s settings) (*shownChange, error) {
	if err := s.check(); err != nil {
		return nil, err
	}
	routes, err := prefixes(s.Advice.Routes, "routes")
	if err != nil {
		return nil, err
	}
	s.Advice.Routes = routes
	g.changes.Lock()
	defer g.changes.Unlock()
	c, digest, err := g.read()
	if err != nil {
		return nil, err
	}
	if digest != s.Digest {
		return nil, conflict("file_changed")
	}
	values := map[string]string{"Address": strings.Join(s.Addresses, ", "), "ListenPort": strconv.Itoa(s.Port), "MTU": ""}
	if s.MTU != 0 {
		values["MTU"] = strconv.Itoa(s.MTU)
	}
	if s.NewKey {
		if values["PrivateKey"], err = newSecret(); err != nil {
			return nil, err
		}
	}
	server := c.server()
	same := !s.NewKey && slices.Equal(server.values("Address"), s.Addresses) &&
		server.value("ListenPort") == values["ListenPort"] && server.value("MTU") == values["MTU"]
	c.advice = s.Advice
	if same {
		if g.changes.waiting != nil {
			return nil, conflict("change_waiting")
		}
		return nil, errors.Join(writeWhole(g.file(), []byte(c.text()), 0o600), g.guard())
	}
	c.set(values)
	now, err := g.changes.begin(g, map[string]*content{g.file(): {Text: []byte(c.text())}}, 0o600)
	if err != nil {
		return nil, err
	}
	return &shownChange{now.ID, now.until}, nil
}

func (g *wireguard) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /v1/wireguard/history/{id}", func(w http.ResponseWriter, r *http.Request) {
		c, _, err := g.read()
		if err != nil {
			answer(w, nil, err)
			return
		}
		// Those that were there before us go by their key.
		key := r.PathValue("id")
		if known, err := c.find(key); err == nil {
			key = known.PublicKey
		}
		answer(w, map[string]any{"minutes": g.past.of(key)}, nil)
	})
	mux.HandleFunc("POST /v1/wireguard/outside", func(w http.ResponseWriter, _ *http.Request) {
		found, err := lookOutside(outside)
		answer(w, found, err)
	})
	mux.HandleFunc("GET /v1/wireguard", func(w http.ResponseWriter, _ *http.Request) {
		shown, err := g.overview()
		answer(w, shown, err)
	})
	mux.HandleFunc("PUT /v1/wireguard", func(w http.ResponseWriter, r *http.Request) {
		s, err := read[settings](r)
		if err != nil {
			answer(w, nil, err)
			return
		}
		now, err := g.change(s)
		answer(w, map[string]any{"waiting": now}, err)
	})
	mux.HandleFunc("POST /v1/wireguard/devices", func(w http.ResponseWriter, r *http.Request) {
		wanted, err := read[wish](r)
		if err != nil {
			answer(w, nil, err)
			return
		}
		fresh := &device{ID: rand.Text()}
		var told string
		err = g.edit(func(c *config) error {
			if err := wanted.into(fresh); err != nil {
				return err
			}
			if len(fresh.Addresses) == 0 {
				var err error
				if fresh.Addresses, err = c.free(); err != nil {
					return err
				}
			}
			if err := c.clash(fresh); err != nil {
				return err
			}
			c.pieces = append(c.pieces, piece{device: fresh})
			var err error
			told, err = c.introduce(fresh)
			return err
		})
		answer(w, map[string]string{"id": fresh.ID, "config": told}, err)
	})
	mux.HandleFunc("PUT /v1/wireguard/devices/{id}", func(w http.ResponseWriter, r *http.Request) {
		wanted, err := read[wish](r)
		if err == nil {
			err = g.edit(func(c *config) error {
				known, err := c.find(r.PathValue("id"))
				if err != nil {
					return err
				}
				if err := wanted.into(known); err != nil {
					return err
				}
				return c.clash(known)
			})
		}
		answer(w, struct{}{}, err)
	})
	mux.HandleFunc("POST /v1/wireguard/devices/{id}/key", func(w http.ResponseWriter, r *http.Request) {
		var told string
		err := g.edit(func(c *config) error {
			known, err := c.find(r.PathValue("id"))
			if err != nil {
				return err
			}
			told, err = c.introduce(known)
			return err
		})
		answer(w, map[string]string{"id": r.PathValue("id"), "config": told}, err)
	})
	mux.HandleFunc("DELETE /v1/wireguard/devices/{id}", func(w http.ResponseWriter, r *http.Request) {
		answer(w, struct{}{}, g.edit(func(c *config) error {
			if _, err := c.find(r.PathValue("id")); err != nil {
				return err
			}
			c.pieces = slices.DeleteFunc(c.pieces, func(one piece) bool {
				return one.device != nil && one.device.ID == r.PathValue("id")
			})
			return nil
		}))
	})
}

// resolversOr names those that this machine asks itself. A small home has them on its router.
func resolversOr(gateway string) []string {
	// Where systemd stands in between, /etc/resolv.conf leads only to itself.
	for _, file := range []string{"/run/systemd/resolve/resolv.conf", "/etc/resolv.conf"} {
		text, err := os.ReadFile(file)
		if err != nil {
			continue
		}
		if found := resolversIn(string(text)); len(found) > 0 {
			return found
		}
	}
	if gateway == "" {
		return []string{}
	}
	return []string{gateway}
}

func resolversIn(text string) []string {
	found := []string{}
	for _, line := range strings.Split(text, "\n") {
		word := strings.Fields(line)
		if len(word) < 2 || word[0] != "nameserver" || len(found) == 3 {
			continue
		}
		at, err := netip.ParseAddr(word[1])
		// Nobody else reaches one that only this machine or this cable knows.
		if err == nil && !at.IsLoopback() && !at.IsLinkLocalUnicast() {
			found = append(found, at.String())
		}
	}
	return found
}
