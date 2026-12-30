package main

import (
	"crypto/rand"
	"encoding/binary"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"syscall"
	"time"
)

// Says what address a question came from, and nothing else (RFC 8489). Asked only when somebody wants
// to know whether they can be reached.
const outside = "stun.cloudflare.com:3478"

type outsideView struct {
	// What the internet sees.
	Address string `json:"address"`
	// The provider shares it among several homes, so nobody gets in from outside.
	Shared bool `json:"shared"`
}

const magic = 0x2112A442

func lookOutside(server string) (*outsideView, error) {
	unreachable := problem{http.StatusBadGateway, "unreachable", "no_outside"}
	to, err := net.ResolveUDPAddr("udp4", server)
	if err != nil {
		return nil, unreachable
	}
	link, err := net.DialUDP("udp4", nil, to)
	if err != nil {
		return nil, unreachable
	}
	defer link.Close()
	shared := isShared(link)
	question := make([]byte, 20)
	binary.BigEndian.PutUint16(question, 1)
	binary.BigEndian.PutUint32(question[4:], magic)
	if _, err := rand.Read(question[8:]); err != nil {
		return nil, err
	}
	reply := make([]byte, 1500)
	for range 3 {
		if _, err := link.Write(question); err != nil {
			continue
		}
		_ = link.SetReadDeadline(time.Now().Add(2 * time.Second))
		size, err := link.Read(reply)
		if err != nil {
			continue
		}
		if address, err := addressIn(reply[:size], question[8:]); err == nil {
			return &outsideView{address.String(), shared}, nil
		}
	}
	return nil, unreachable
}

func addressIn(reply, id []byte) (netip.Addr, error) {
	bad := errors.New("not an answer")
	if len(reply) < 20 || binary.BigEndian.Uint16(reply) != 0x0101 || string(reply[8:20]) != string(id) {
		return netip.Addr{}, bad
	}
	for rest := reply[20:]; len(rest) >= 4; {
		kind, size := binary.BigEndian.Uint16(rest), int(binary.BigEndian.Uint16(rest[2:]))
		if len(rest) < 4+size {
			break
		}
		value := rest[4 : 4+size]
		// Hidden behind a number, because some routers change addresses that they recognise.
		if kind == 0x0020 && size >= 8 && value[1] == 1 {
			var four [4]byte
			binary.BigEndian.PutUint32(four[:], binary.BigEndian.Uint32(value[4:])^magic)
			return netip.AddrFrom4(four), nil
		}
		rest = rest[min(len(rest), 4+(size+3)/4*4):]
	}
	return netip.Addr{}, bad
}

var sharedNetwork = netip.MustParsePrefix("100.64.0.0/10")

// Sends a few packets that die on the way. Whoever drops one says who they are, and providers that share
// addresses have a network of their own for that.
func isShared(link *net.UDPConn) bool {
	raw, err := link.SyscallConn()
	if err != nil {
		return false
	}
	set := func(option, value int) {
		_ = raw.Control(func(fd uintptr) { _ = syscall.SetsockoptInt(int(fd), syscall.IPPROTO_IP, option, value) })
	}
	set(syscall.IP_RECVERR, 1)
	defer set(syscall.IP_RECVERR, 0)
	defer set(syscall.IP_TTL, 64)
	for hop := 1; hop <= 4; hop++ {
		set(syscall.IP_TTL, hop)
		_, _ = link.Write([]byte{0})
		for range 10 {
			time.Sleep(50 * time.Millisecond)
			if address, ok := dropper(raw); ok {
				if sharedNetwork.Contains(address) {
					return true
				}
				break
			}
		}
	}
	return false
}

// Who dropped the last packet, from the socket's queue of errors (ip(7), IP_RECVERR).
func dropper(raw syscall.RawConn) (netip.Addr, bool) {
	var found netip.Addr
	_ = raw.Control(func(fd uintptr) {
		data, extra := make([]byte, 64), make([]byte, 512)
		_, size, _, _, err := syscall.Recvmsg(int(fd), data, extra, syscall.MSG_ERRQUEUE|syscall.MSG_DONTWAIT)
		if err != nil {
			return
		}
		messages, err := syscall.ParseSocketControlMessage(extra[:size])
		if err != nil {
			return
		}
		for _, one := range messages {
			// 16 bytes about the error, then the address of whoever sent it: family, port, address.
			if one.Header.Type == syscall.IP_RECVERR && len(one.Data) >= 24 {
				found = netip.AddrFrom4([4]byte(one.Data[20:24]))
			}
		}
	})
	return found, found.IsValid()
}
