package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"
)

// How long somebody has to say that they are still there (docs/AGENT.md, step 12).
var countdown = 60 * time.Second

const keptChanges = 100

// Tests stop the program here, as a power cut would.
var reached = func(string) {}

// What a change is made to: NGINX, WireGuard.
type target interface {
	name() string
	// Remembers what works now, for `probe`.
	look()
	// Looks at what is on disk without touching what runs.
	test() error
	// Makes it run.
	load() error
	// Whether what ran before still runs.
	probe() error
}

// What stands at a path: a text, or a link to somewhere else. None: nothing.
type content struct {
	Text []byte
	Link string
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
	Link string      `json:"link,omitempty"`
	// It is not there afterwards.
	Gone    bool   `json:"gone,omitempty"`
	NewLink string `json:"newLink,omitempty"`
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

func copyName(at int) string  { return fmt.Sprintf("file-%d", at) }
func afterName(at int) string { return fmt.Sprintf("after-%d", at) }

func contentOf(path string) (*content, fs.FileMode, error) {
	info, err := os.Lstat(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, 0, nil
	}
	if err != nil {
		return nil, 0, err
	}
	if info.Mode()&fs.ModeSymlink != 0 {
		link, err := os.Readlink(path)
		return &content{Link: link}, 0, err
	}
	text, err := os.ReadFile(path)
	return &content{Text: text}, info.Mode().Perm(), err
}

func put(path string, now *content, mode fs.FileMode) error {
	if now != nil && now.Link == "" {
		return writeWhole(path, now.Text, mode)
	}
	if now == nil {
		if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
		return syncFolder(filepath.Dir(path))
	}
	// A link cannot be written over, only a name can.
	beside := path + ".let-there-be"
	if err := os.Remove(beside); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	if err := os.Symlink(now.Link, beside); err != nil {
		return err
	}
	if err := os.Rename(beside, path); err != nil {
		return err
	}
	return syncFolder(filepath.Dir(path))
}

// Writes down what is there and what is wanted, then puts it there.
func (c *changes) place(to target, files map[string]*content, mode fs.FileMode) (journal, error) {
	one := journal{ID: time.Now().UTC().Format("20060102T150405.000000000"), Target: to.name(), At: time.Now(), State: "open"}
	if err := os.Mkdir(filepath.Join(c.folder, one.ID), 0o700); err != nil {
		return one, err
	}
	paths := []string{}
	for path := range files {
		paths = append(paths, path)
	}
	slices.Sort(paths)
	for at, path := range paths {
		before, was, err := contentOf(path)
		if err != nil {
			return one, err
		}
		known := journalled{Path: path, Mode: mode, New: before == nil, Gone: files[path] == nil}
		if before != nil {
			known.Link = before.Link
			if before.Link == "" {
				known.Mode = was
				if err := writeWhole(c.at(one, copyName(at)), before.Text, 0o600); err != nil {
					return one, err
				}
			}
		}
		if now := files[path]; now != nil {
			known.NewLink = now.Link
			if now.Link == "" {
				if err := writeWhole(c.at(one, afterName(at)), now.Text, 0o600); err != nil {
					return one, err
				}
			}
		}
		one.Files = append(one.Files, known)
	}
	if err := errors.Join(c.write(one), syncFolder(c.folder)); err != nil {
		return one, err
	}
	reached("journal")
	for _, file := range one.Files {
		if err := put(file.Path, files[file.Path], file.Mode); err != nil {
			return one, errors.Join(err, c.restore(one))
		}
		reached("write")
	}
	return one, nil
}

// Only asks whether it would be taken, and puts everything back. The lock is held by the caller.
func (c *changes) try(to target, files map[string]*content, mode fs.FileMode) error {
	if c.waiting != nil {
		return conflict("change_waiting")
	}
	one, err := c.place(to, files, mode)
	if err != nil {
		return err
	}
	said := to.test()
	if err := c.restore(one); err != nil {
		return err
	}
	return errors.Join(said, os.RemoveAll(filepath.Join(c.folder, one.ID)))
}

// Writes, tests, loads and asks. Whatever fails, everything is as before. The lock is held by the caller.
func (c *changes) begin(to target, files map[string]*content, mode fs.FileMode) (*pending, error) {
	if c.waiting != nil {
		return nil, conflict("change_waiting")
	}
	to.look()
	one, err := c.place(to, files, mode)
	if err != nil {
		return nil, err
	}
	if err := to.test(); err != nil {
		// Nothing was loaded, so what runs has not noticed.
		return nil, errors.Join(refusal(err), c.restore(one))
	}
	reached("test")
	err = to.load()
	reached("load")
	if err == nil {
		err = to.probe()
	}
	if err != nil {
		return nil, errors.Join(refusal(err), c.restore(one), to.load())
	}
	reached("probe")
	now := &pending{journal: one, target: to, until: time.Now().Add(countdown)}
	now.timer = time.AfterFunc(countdown, func() {
		if err := c.answer(one.ID, false); err != nil {
			fmt.Fprintln(os.Stderr, "going back:", err)
		}
	})
	c.waiting = now
	return now, nil
}

// What the program itself said, unless it is one of our own words.
func refusal(err error) error {
	var known problem
	if errors.As(err, &known) {
		return known
	}
	return refused(err.Error())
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

func (c *changes) before(one journal, at int) (*content, error) {
	file := one.Files[at]
	if file.New {
		return nil, nil
	}
	if file.Link != "" {
		return &content{Link: file.Link}, nil
	}
	text, err := os.ReadFile(c.at(one, copyName(at)))
	return &content{Text: text}, err
}

func (c *changes) after(one journal, at int) (*content, error) {
	file := one.Files[at]
	if file.Gone {
		return nil, nil
	}
	if file.NewLink != "" {
		return &content{Link: file.NewLink}, nil
	}
	text, err := os.ReadFile(c.at(one, afterName(at)))
	return &content{Text: text}, err
}

func (c *changes) restore(one journal) error {
	for at, file := range one.Files {
		before, err := c.before(one, at)
		if err != nil {
			return err
		}
		if err := put(file.Path, before, file.Mode); err != nil {
			return err
		}
	}
	one.State = "undone"
	return c.write(one)
}

// The oldest first.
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

// Whether something was left half done, and is as before now.
func (c *changes) recover(to target) (bool, error) {
	all, err := c.all()
	if err != nil {
		return false, err
	}
	slices.Reverse(all)
	wentBack := false
	for _, one := range all {
		if one.State == "open" && one.Target == to.name() {
			if err := c.restore(one); err != nil {
				return wentBack, err
			}
			wentBack = true
		}
	}
	return wentBack, nil
}

// Takes away what was written down about finished changes of this target.
func (c *changes) forget(to target) error {
	c.Lock()
	defer c.Unlock()
	all, err := c.all()
	if err != nil {
		return err
	}
	for _, one := range all {
		if one.Target == to.name() && one.State != "open" {
			if err := os.RemoveAll(filepath.Join(c.folder, one.ID)); err != nil {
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

type shownChange struct {
	ID    string    `json:"id"`
	Until time.Time `json:"until"`
}

// The one of this target that waits for an answer.
func (c *changes) shown(to target) *shownChange {
	c.Lock()
	defer c.Unlock()
	if c.waiting == nil || c.waiting.Target != to.name() {
		return nil
	}
	return &shownChange{c.waiting.ID, c.waiting.until}
}

func (c *changes) routes(mux *http.ServeMux) {
	mux.HandleFunc("POST /v1/changes/{id}/{answer}", func(w http.ResponseWriter, r *http.Request) {
		said := r.PathValue("answer")
		if said != "keep" && said != "rollback" {
			answer(w, nil, notFound())
			return
		}
		c.Lock()
		now := c.waiting
		mine := now != nil && now.ID == r.PathValue("id") && now.Target == moduleOf(r)
		c.Unlock()
		if !mine {
			answer(w, nil, notFound())
			return
		}
		answer(w, struct{}{}, c.answer(now.ID, said == "keep"))
	})
}
