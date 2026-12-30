package main

import (
	"encoding/json"
	"fmt"
	"net/netip"
	"slices"
	"strconv"
	"strings"
)

// The file of WireGuard. Devices of ours stand between two lines with a mark, with what WireGuard has
// no word for in the first of them. Everything else is somebody's own and stays as it is, to the letter.
const (
	beginMark  = "# let-there-be device "
	endMark    = "# let-there-be end"
	serverMark = "# let-there-be server "
	offMark    = "#off "
)

// What a device may reach.
type reach struct {
	// `everything`, `internet` or `chosen`.
	Kind string `json:"kind"`
	// For `chosen`: addresses or networks.
	Places []string `json:"places,omitempty"`
}

type device struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Whom it belongs to, as Let There Be calls them.
	Person string `json:"person,omitempty"`
	On     bool   `json:"on"`
	Reach  reach  `json:"reach"`
	// Networks behind it, for a router that connects another house.
	Networks  []string `json:"networks,omitempty"`
	Keepalive int      `json:"keepalive,omitempty"`

	PublicKey string   `json:"publicKey"`
	Addresses []string `json:"addresses"`
	shared    string
}

// What the devices are told and WireGuard itself does not need to know.
type advice struct {
	Endpoint string   `json:"endpoint"`
	DNS      []string `json:"dns"`
	// What a device sends through here: everything, or these networks.
	Routes []string `json:"routes"`
}

type section struct {
	name  string
	lines []string
}

func (s section) values(key string) []string {
	found := []string{}
	for _, line := range s.lines {
		name, value, ok := strings.Cut(line, "=")
		if !ok || !strings.EqualFold(strings.TrimSpace(name), key) {
			continue
		}
		value, _, _ = strings.Cut(value, "#")
		for _, one := range strings.Split(value, ",") {
			if one = strings.TrimSpace(one); one != "" {
				found = append(found, one)
			}
		}
	}
	return found
}

func (s section) value(key string) string {
	if all := s.values(key); len(all) > 0 {
		return all[0]
	}
	return ""
}

// A piece of the file: lines of somebody's own, or one device of ours.
type piece struct {
	lines  []string
	device *device
}

type config struct {
	pieces []piece
	advice advice
}

func parseConfig(text string) (*config, error) {
	c := &config{}
	lines := strings.Split(strings.TrimRight(text, "\n"), "\n")
	var own []string
	for at := 0; at < len(lines); at++ {
		line := lines[at]
		if told, ok := strings.CutPrefix(line, serverMark); ok {
			if err := json.Unmarshal([]byte(told), &c.advice); err != nil {
				return nil, fmt.Errorf("line %d: %w", at+1, err)
			}
			continue
		}
		told, ok := strings.CutPrefix(line, beginMark)
		if !ok {
			own = append(own, line)
			continue
		}
		end := slices.Index(lines[at:], endMark)
		if end < 0 {
			return nil, fmt.Errorf("line %d: no end of the device", at+1)
		}
		found := &device{}
		if err := json.Unmarshal([]byte(told), found); err != nil {
			return nil, fmt.Errorf("line %d: %w", at+1, err)
		}
		peer := section{}
		for _, one := range lines[at+1 : at+end] {
			peer.lines = append(peer.lines, strings.TrimPrefix(one, offMark))
		}
		// WireGuard's own lines count, also if somebody has changed them by hand.
		found.PublicKey, found.shared = peer.value("PublicKey"), peer.value("PresharedKey")
		found.Keepalive, _ = strconv.Atoi(peer.value("PersistentKeepalive"))
		found.Addresses = nil
		for _, one := range peer.values("AllowedIPs") {
			if !slices.Contains(found.Networks, one) {
				found.Addresses = append(found.Addresses, one)
			}
		}
		if len(own) > 0 {
			c.pieces, own = append(c.pieces, piece{lines: own}), nil
		}
		c.pieces = append(c.pieces, piece{device: found})
		at += end
	}
	if len(own) > 0 {
		c.pieces = append(c.pieces, piece{lines: own})
	}
	return c, nil
}

func (c *config) text() string {
	var out strings.Builder
	if c.advice.Endpoint != "" || len(c.advice.DNS)+len(c.advice.Routes) > 0 {
		told, _ := json.Marshal(c.advice)
		out.WriteString(serverMark + string(told) + "\n")
	}
	for _, one := range c.pieces {
		if one.device == nil {
			out.WriteString(strings.Join(one.lines, "\n") + "\n")
			continue
		}
		out.WriteString(one.device.text())
	}
	return out.String()
}

func (d *device) text() string {
	told, _ := json.Marshal(d)
	lines := []string{"[Peer]", "PublicKey = " + d.PublicKey}
	if d.shared != "" {
		lines = append(lines, "PresharedKey = "+d.shared)
	}
	lines = append(lines, "AllowedIPs = "+strings.Join(slices.Concat(d.Addresses, d.Networks), ", "))
	if d.Keepalive > 0 {
		lines = append(lines, "PersistentKeepalive = "+strconv.Itoa(d.Keepalive))
	}
	if !d.On {
		for at := range lines {
			lines[at] = offMark + lines[at]
		}
	}
	return beginMark + string(told) + "\n" + strings.Join(lines, "\n") + "\n" + endMark + "\n"
}

func (c *config) devices() []*device {
	found := []*device{}
	for _, one := range c.pieces {
		if one.device != nil {
			found = append(found, one.device)
		}
	}
	return found
}

// The sections of somebody's own: the server itself, and devices that were there before us.
func (c *config) sections() []section {
	found := []section{}
	for _, one := range c.pieces {
		for _, line := range one.lines {
			plain := strings.TrimSpace(line)
			if strings.HasPrefix(plain, "[") && strings.HasSuffix(plain, "]") {
				found = append(found, section{name: strings.ToLower(strings.Trim(plain, "[]"))})
			} else if len(found) > 0 && !strings.HasPrefix(plain, "#") {
				found[len(found)-1].lines = append(found[len(found)-1].lines, line)
			}
		}
	}
	return found
}

func (c *config) server() section {
	for _, one := range c.sections() {
		if one.name == "interface" {
			return one
		}
	}
	return section{}
}

// Sets values of the server and leaves every other line of it alone. Empty takes the line away.
func (c *config) set(values map[string]string) {
	for at := range c.pieces {
		lines := c.pieces[at].lines
		start := slices.IndexFunc(lines, func(line string) bool {
			return strings.EqualFold(strings.TrimSpace(line), "[Interface]")
		})
		if start < 0 {
			continue
		}
		end := len(lines)
		for next := start + 1; next < len(lines); next++ {
			if strings.HasPrefix(strings.TrimSpace(lines[next]), "[") {
				end = next
				break
			}
		}
		kept := slices.DeleteFunc(slices.Clone(lines[start+1:end]), func(line string) bool {
			name, _, _ := strings.Cut(line, "=")
			for key := range values {
				if strings.EqualFold(strings.TrimSpace(name), key) {
					return true
				}
			}
			return false
		})
		fresh := []string{}
		for _, key := range serverKeys {
			if value := values[key]; value != "" {
				fresh = append(fresh, key+" = "+value)
			}
		}
		c.pieces[at].lines = slices.Concat(lines[:start+1], fresh, kept, lines[end:])
		return
	}
}

var serverKeys = []string{"Address", "ListenPort", "MTU", "FwMark", "Table", "PrivateKey"}

// The next free address in each network of the server.
func (c *config) free() ([]string, error) {
	taken := map[netip.Addr]bool{}
	note := func(text string) {
		if prefix, err := netip.ParsePrefix(text); err == nil {
			taken[prefix.Addr()] = true
		} else if address, err := netip.ParseAddr(text); err == nil {
			taken[address] = true
		}
	}
	for _, one := range c.devices() {
		for _, address := range one.Addresses {
			note(address)
		}
	}
	for _, one := range c.sections() {
		for _, address := range slices.Concat(one.values("AllowedIPs"), one.values("Address")) {
			note(address)
		}
	}
	found := []string{}
	for _, text := range c.server().values("Address") {
		network, err := netip.ParsePrefix(text)
		if err != nil {
			continue
		}
		next := network.Masked().Addr().Next()
		for network.Contains(next) && taken[next] {
			next = next.Next()
		}
		// The last one of a network with version 4 is for all of them together.
		if !network.Contains(next) || (next.Is4() && !network.Contains(next.Next())) {
			return nil, conflict("vpn_full")
		}
		found = append(found, netip.PrefixFrom(next, next.BitLen()).String())
	}
	if len(found) == 0 {
		return nil, conflict("no_network")
	}
	return found, nil
}
