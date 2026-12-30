// The program that Let There Be puts on every machine where it has to do something (docs/AGENT.md).
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"slices"
	"strings"
	"syscall"
	"time"
)

// Set when it is built.
var version = "0.0.0"

const usage = `let-there-be-agent serve      answers Let There Be
let-there-be-agent enroll <what>   makes a new key for wireguard, nginx or ollama and prints it once, as JSON
let-there-be-agent version`

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func setting(name, otherwise string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return otherwise
}

func run(args []string) error {
	if len(args) == 0 || len(args) > 2 || (len(args) == 2) != (args[0] == "enroll") {
		return errors.New(usage)
	}
	store, err := openStore(setting("STATE_DIRECTORY", "/var/lib/let-there-be-agent"))
	if err != nil {
		return err
	}
	switch args[0] {
	case "version":
		fmt.Println(version)
		return nil
	case "enroll":
		if !slices.Contains(modules, args[1]) {
			return errors.New(usage)
		}
		token, err := store.enroll(args[1])
		if err != nil {
			return err
		}
		return json.NewEncoder(os.Stdout).Encode(map[string]string{
			"token": token, "fingerprint": store.fingerprint(),
		})
	case "serve":
		return serve(store)
	}
	return errors.New(usage)
}

func serve(store *store) error {
	running := map[string]bool{}
	for _, one := range strings.Fields(setting("AGENT_MODULES", "")) {
		running[one] = true
	}
	agent := &agent{store: store, modules: running, mux: http.NewServeMux()}
	changes, err := openChanges(store.path("changes"))
	if err != nil {
		return err
	}
	agent.mux.HandleFunc("GET /v1/status", agent.status)
	changes.routes(agent.mux)
	if running["wireguard"] {
		vpn := newWireguard(setting("WIREGUARD_DIRECTORY", "/etc/wireguard"), "wg0", changes)
		// Before anything else: what a power cut left half done goes back (docs/AGENT.md, step 14).
		if _, err := changes.recover(vpn); err != nil {
			return err
		}
		if err := vpn.begin(); err != nil {
			fmt.Fprintln(os.Stderr, "wireguard:", err)
		}
		vpn.routes(agent.mux)
		go vpn.watch()
	}
	if running["nginx"] {
		web, err := newNginx(setting("NGINX_CONTAINER", ""), changes)
		if err != nil {
			return fmt.Errorf("nginx: %w", err)
		}
		wentBack, err := changes.recover(web)
		if err != nil {
			return err
		}
		renewed, err := changes.recover(delivery{web})
		if err != nil {
			return err
		}
		if err := changes.forget(delivery{web}); err != nil {
			return err
		}
		if (wentBack || renewed) && web.master() != 0 {
			// It may run with what was taken back.
			if err := web.load(); err != nil {
				fmt.Fprintln(os.Stderr, "nginx:", err)
			}
		}
		web.routes(agent.mux)
		keys, err := newCertificates(web, store.path("certificates"), setting("LEGO", "/usr/local/lib/let-there-be/lego"))
		if err != nil {
			return err
		}
		keys.routes(agent.mux)
		go keys.watch()
	}
	if running["ollama"] {
		models := newOllama(setting("OLLAMA_DIRECTORY", "/etc/systemd/system/ollama.service.d"), changes)
		wentBack, err := changes.recover(models)
		if err != nil {
			return err
		}
		if wentBack {
			if err := models.load(); err != nil {
				fmt.Fprintln(os.Stderr, "ollama:", err)
			}
		}
		models.routes(agent.mux)
	}
	server := &http.Server{
		Addr:              setting("AGENT_LISTEN", ":9443"),
		Handler:           agent,
		TLSConfig:         store.tls(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		IdleTimeout:       2 * time.Minute,
		MaxHeaderBytes:    16 << 10,
	}
	stop, cancel := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer cancel()
	ended := make(chan error, 1)
	go func() { ended <- server.ListenAndServeTLS("", "") }()
	select {
	case err := <-ended:
		return err
	case <-stop.Done():
		within, done := context.WithTimeout(context.Background(), 5*time.Second)
		defer done()
		return server.Shutdown(within)
	}
}
