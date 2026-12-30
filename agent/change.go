package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"
)

// How long somebody has to say that they are still there (docs/AGENT.md, step 12).
var countdown = 60 * time.Second

const keptChanges = 100

// What a change is made to: NGINX, WireGuard.
type target interface {
	name() string
	// Looks at what is on disk without touching what runs.
	test() error
	// Makes it run.
	load() error
	// Whether what ran before still runs.
	probe() error
}

type journal struct {
	ID     string    `json:"id"`
	Target string    `json:"target"`
	At     time.Time `json:"at"`
	// `open` until it is `kept` or `undone`. After a crash an open one is undone.
	State string       `json:"state"`
	Files []journalled `json:"files"`
}
type journalled struct {
	Path string `json:"path"`
	// It was not there before.
	New  bool        `json:"new"`
	Mode fs.FileMode `json:"mode"`
}

type pending struct {
	journal
	target target
	until  time.Time
	timer  *time.Timer
}

// One change at a time, and every one can go back.
type changes struct {
	folder string
	// Whoever changes something beside the procedure holds it too.
	sync.Mutex
	waiting *pending
}

func openChanges(folder string) (*changes, error) {
	return &changes{folder: folder}, os.MkdirAll(folder, 0o700)
}

func (c *changes) at(one journal, name string) string { return filepath.Join(c.folder, one.ID, name) }

func (c *changes) write(one journal) error {
	text, err := json.Marshal(one)
	if err != nil {
		return err
	}
	return writeWhole(c.at(one, "journal.json"), text, 0o600)
}

func copyName(at int) string { return fmt.Sprintf("file-%d", at) }

// Writes, tests, loads and asks. Whatever fails, everything is as before. The lock is held by the caller.
func (c *changes) begin(to target, files map[string][]byte) (*pending, error) {
	if c.waiting != nil {
		return nil, conflict("change_waiting")
	}
	one := journal{ID: time.Now().UTC().Format("20060102T150405.000000000"), Target: to.name(), At: time.Now(), State: "open"}
	if err := os.Mkdir(filepath.Join(c.folder, one.ID), 0o700); err != nil {
		return nil, err
	}
	for path := range files {
		before, err := os.ReadFile(path)
		known := journalled{Path: path, Mode: 0o600}
		if errors.Is(err, fs.ErrNotExist) {
			known.New = true
		} else if err != nil {
			return nil, err
		} else {
			info, err := os.Stat(path)
			if err != nil {
				return nil, err
			}
			known.Mode = info.Mode().Perm()
			if err := writeWhole(c.at(one, copyName(len(one.Files))), before, 0o600); err != nil {
				return nil, err
			}
		}
		one.Files = append(one.Files, known)
	}
	if err := errors.Join(c.write(one), syncFolder(c.folder)); err != nil {
		return nil, err
	}
	for _, file := range one.Files {
		if err := writeWhole(file.Path, files[file.Path], file.Mode); err != nil {
			return nil, errors.Join(err, c.restore(one))
		}
	}
	if err := to.test(); err != nil {
		// Nothing was loaded, so what runs has not noticed.
		return nil, errors.Join(refused(err.Error()), c.restore(one))
	}
	err := to.load()
	if err == nil {
		err = to.probe()
	}
	if err != nil {
		return nil, errors.Join(refused(err.Error()), c.restore(one), to.load())
	}
	now := &pending{journal: one, target: to, until: time.Now().Add(countdown)}
	now.timer = time.AfterFunc(countdown, func() {
		if err := c.answer(one.ID, false); err != nil {
			fmt.Fprintln(os.Stderr, "going back:", err)
		}
	})
	c.waiting = now
	return now, nil
}

// Somebody has said that they are still there, or that they want it back. Or nobody has said anything.
func (c *changes) answer(id string, keep bool) error {
	c.Lock()
	defer c.Unlock()
	now := c.waiting
	if now == nil || now.ID != id {
		return notFound()
	}
	now.timer.Stop()
	c.waiting = nil
	if keep {
		now.State = "kept"
		return errors.Join(c.write(now.journal), c.tidy())
	}
	return errors.Join(c.restore(now.journal), now.target.load())
}

func (c *changes) restore(one journal) error {
	for at, file := range one.Files {
		if file.New {
			if err := os.Remove(file.Path); err != nil && !errors.Is(err, fs.ErrNotExist) {
				return err
			}
			continue
		}
		before, err := os.ReadFile(c.at(one, copyName(at)))
		if err != nil {
			return err
		}
		if err := writeWhole(file.Path, before, file.Mode); err != nil {
			return err
		}
	}
	one.State = "undone"
	return c.write(one)
}

func (c *changes) all() ([]journal, error) {
	folders, err := os.ReadDir(c.folder)
	if err != nil {
		return nil, err
	}
	found := []journal{}
	for _, folder := range folders {
		text, err := os.ReadFile(filepath.Join(c.folder, folder.Name(), "journal.json"))
		if errors.Is(err, fs.ErrNotExist) {
			// It was cut off before it had touched anything.
			continue
		}
		if err != nil {
			return nil, err
		}
		var one journal
		if err := json.Unmarshal(text, &one); err != nil {
			return nil, err
		}
		found = append(found, one)
	}
	return found, nil
}

func (c *changes) recover(to target) error {
	all, err := c.all()
	if err != nil {
		return err
	}
	slices.Reverse(all)
	for _, one := range all {
		if one.State == "open" && one.Target == to.name() {
			if err := c.restore(one); err != nil {
				return err
			}
		}
	}
	return nil
}

func (c *changes) tidy() error {
	folders, err := os.ReadDir(c.folder)
	if err != nil {
		return err
	}
	for at := 0; at < len(folders)-keptChanges; at++ {
		if err := os.RemoveAll(filepath.Join(c.folder, folders[at].Name())); err != nil {
			return err
		}
	}
	return nil
}
