package main

import (
	"fmt"
	"os"
	"sync"
	"time"
)

// One day. It lives in memory only: whoever comes here later learns nothing about earlier days.
const keptMinutes = 24 * 60

type minute struct {
	// In seconds since 1970.
	At       int64 `json:"at"`
	Received int64 `json:"received"`
	Sent     int64 `json:"sent"`
}

// What each device has moved, minute by minute.
type past struct {
	sync.Mutex
	last    map[string]sight
	minutes map[string][]minute
}

func (p *past) note(now time.Time, seen map[string]sight) {
	p.Lock()
	defer p.Unlock()
	fresh := map[string][]minute{}
	for key, one := range seen {
		before, known := p.last[key]
		// It counts from zero again after a new start.
		if one.Received < before.Received || one.Sent < before.Sent {
			before = sight{}
		}
		all := p.minutes[key]
		if known {
			all = append(all, minute{now.Unix(), one.Received - before.Received, one.Sent - before.Sent})
		}
		if len(all) > keptMinutes {
			all = all[len(all)-keptMinutes:]
		}
		fresh[key] = all
	}
	p.last, p.minutes = seen, fresh
}

func (p *past) of(key string) []minute {
	p.Lock()
	defer p.Unlock()
	return append([]minute{}, p.minutes[key]...)
}

func (g *wireguard) watch() {
	for now := range time.Tick(time.Minute) {
		seen, err := g.sights()
		if err != nil {
			fmt.Fprintln(os.Stderr, "wireguard:", err)
			continue
		}
		g.past.note(now, seen)
	}
}
