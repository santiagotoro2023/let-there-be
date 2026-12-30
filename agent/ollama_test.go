package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestOllamaReadsWhatSystemdWrites(t *testing.T) {
	for text, wanted := range map[string][]string{
		`A=1 "B=two words" C=`:  {"A=1", "B=two words", "C="},
		`"A=say \"hi\" \\ now"`: {`A=say "hi" \ now`},
		"":                      {},
	} {
		if got := words(text); !reflect.DeepEqual(got, wanted) {
			t.Errorf("%s: %q", text, got)
		}
	}
	for host, wanted := range map[string]string{
		"": "127.0.0.1:11434", "0.0.0.0": "127.0.0.1:11434", "0.0.0.0:80": "127.0.0.1:80",
		"http://10.0.0.1:81/": "10.0.0.1:81", "[::]:11434": "127.0.0.1:11434", "10.0.0.1": "10.0.0.1:11434",
	} {
		if got := ollamaAt(host); got != wanted {
			t.Errorf("%s: %s", host, got)
		}
	}
}

// Stands in for systemd: it reads the same file and starts an Ollama that dislikes one value.
type machine struct {
	*ollama
	agent    *agent
	token    string
	byHand   string
	restarts int
	works    bool
}

func newMachine(t *testing.T) *machine {
	t.Helper()
	m := &machine{works: true}
	behind := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !m.works {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		if r.URL.Path == "/api/chat" {
			if r.Header.Get("Authorization") != "" {
				t.Error("the key went on to Ollama")
			}
			for _, one := range []string{"one\n", "two\n"} {
				_, _ = io.WriteString(w, one)
				w.(http.Flusher).Flush()
				time.Sleep(300 * time.Millisecond)
			}
			return
		}
		_, _ = io.WriteString(w, `{"version":"0.40.26"}`)
	}))
	t.Cleanup(behind.Close)
	m.byHand = `"OLLAMA_HOST=` + strings.TrimPrefix(behind.URL, "http://") + `" PATH=/usr/bin OLLAMA_DEBUG=1`

	kept, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if m.token, err = kept.enroll("ollama"); err != nil {
		t.Fatal(err)
	}
	all, err := openChanges(kept.path("changes"))
	if err != nil {
		t.Fatal(err)
	}
	m.ollama = newOllama(t.TempDir(), all)
	m.patience = time.Second
	m.control = func(args ...string) (string, error) {
		text, _ := os.ReadFile(m.file())
		of := func(name string) string {
			found := []string{}
			for _, line := range strings.Split(string(text), "\n") {
				if value, is := strings.CutPrefix(line, name+"="); is {
					found = append(found, strings.ReplaceAll(value, "%%", "%"))
				}
			}
			return strings.Join(found, " ")
		}
		switch strings.Join(args, " ") {
		case "show --value --property=Environment ollama.service":
			return m.byHand + " " + of("Environment"), nil
		case "show --value --property=UnsetEnvironment ollama.service":
			return of("UnsetEnvironment"), nil
		case "show --value --property=ActiveState ollama.service":
			return "active\n", nil
		case "restart ollama.service":
			m.restarts++
			m.works = !strings.Contains(string(text), "broken")
		}
		return "", nil
	}
	mux := http.NewServeMux()
	m.routes(mux)
	m.agent = &agent{store: kept, mux: mux}
	return m
}

func (m *machine) ask(t *testing.T, method, body string, status int) map[string]any {
	t.Helper()
	request := httptest.NewRequest(method, "/v1/ollama", strings.NewReader(body))
	request.Header.Set("Authorization", "Bearer "+m.token)
	reply := httptest.NewRecorder()
	m.agent.ServeHTTP(reply, request)
	if reply.Code != status {
		t.Fatalf("%s: %d %s", method, reply.Code, reply.Body)
	}
	var found map[string]any
	_ = json.Unmarshal(reply.Body.Bytes(), &found)
	return found
}

func TestOllamaTakesSettingsAndGoesBack(t *testing.T) {
	m := newMachine(t)
	shown := m.ask(t, "GET", "", 200)
	settings := shown["settings"].(map[string]any)
	if len(settings) != 2 || settings["OLLAMA_DEBUG"] != "1" || shown["digest"] != "" {
		t.Fatal(shown)
	}
	host := settings["OLLAMA_HOST"].(string)
	wish := func(digest any, more map[string]string) string {
		all := map[string]string{"OLLAMA_HOST": host}
		for name, value := range more {
			all[name] = value
		}
		text, _ := json.Marshal(map[string]any{"digest": digest, "settings": all})
		return string(text)
	}
	odd := `50% of "it" \ x`
	m.ask(t, "PUT", wish("", map[string]string{"OLLAMA_ORIGINS": odd}), 200)
	shown = m.ask(t, "GET", "", 200)
	settings = shown["settings"].(map[string]any)
	// What was set by hand elsewhere is gone too, because nobody wants it any more.
	if len(settings) != 2 || settings["OLLAMA_ORIGINS"] != odd {
		t.Fatal(settings)
	}
	kept, _ := os.ReadFile(m.file())
	m.ask(t, "PUT", wish("", nil), 409)
	found := m.ask(t, "PUT", wish(shown["digest"], map[string]string{"OLLAMA_MODELS": "/broken"}), 422)
	if !strings.HasPrefix(found["detail"].(string), "Ollama does not start") {
		t.Error(found)
	}
	if now, _ := os.ReadFile(m.file()); string(now) != string(kept) || !m.works {
		t.Error("it did not go back")
	}
	for _, name := range []string{"PATH", "LD_PRELOAD", "ollama_host", "OLLAMA_A\nExecStart"} {
		m.ask(t, "PUT", wish(shown["digest"], map[string]string{name: "x"}), 400)
	}
	m.ask(t, "PUT", wish(shown["digest"], map[string]string{"OLLAMA_HOST": "a\n[Install]"}), 400)
}

func TestOllamaAnswersWordByWord(t *testing.T) {
	m := newMachine(t)
	front := httptest.NewServer(m.agent)
	defer front.Close()
	ask := func(path string) *http.Response {
		request, _ := http.NewRequest("POST", front.URL+path, strings.NewReader("{}"))
		request.Header.Set("Authorization", "Bearer "+m.token)
		reply, err := http.DefaultClient.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		return reply
	}
	begun := time.Now()
	reply := ask("/v1/ollama/api/chat")
	defer reply.Body.Close()
	first := make([]byte, 4)
	if _, err := io.ReadFull(reply.Body, first); err != nil || time.Since(begun) > 250*time.Millisecond {
		t.Error("the first word waited for the last", err)
	}
	rest, _ := io.ReadAll(reply.Body)
	if string(first)+string(rest) != "one\ntwo\n" {
		t.Error(string(rest))
	}
	for _, path := range []string{"/v1/ollama/other", "/v1/ollama/api/../../status"} {
		if one := ask(path); one.StatusCode == 200 {
			t.Errorf("%s went through", path)
		}
	}
}

func TestOllamaSeesOnlyRealCards(t *testing.T) {
	devices := t.TempDir()
	for name, one := range map[string][3]string{
		"0000:00:01.0": {"0x030000", "0x1234", "0x1111"},
		"0000:01:00.0": {"0x030200", "0x10de", "0x2684"},
		"0000:02:00.0": {"0x020000", "0x8086", "0x100e"},
	} {
		at := filepath.Join(devices, name)
		_ = os.Mkdir(at, 0o755)
		for place, file := range []string{"class", "vendor", "device"} {
			_ = os.WriteFile(filepath.Join(at, file), []byte(one[place]+"\n"), 0o644)
		}
	}
	_ = os.Symlink("../../bus/pci/drivers/nvidia", filepath.Join(devices, "0000:01:00.0", "driver"))
	if got := graphicsCards(devices); len(got) != 1 || got[0] != (graphicsCard{"10de:2684", "nvidia"}) {
		t.Error(got)
	}
}
