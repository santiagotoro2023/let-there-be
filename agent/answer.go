package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"slices"
	"strings"
)

// Everything that it can look after.
var modules = []string{"wireguard", "nginx", "ollama"}

type moduleKey struct{}

// The one whose key came with the request.
func moduleOf(r *http.Request) string {
	module, _ := r.Context().Value(moduleKey{}).(string)
	return module
}

type agent struct {
	store   *store
	modules map[string]bool
	mux     *http.ServeMux
}

// What went wrong, in the words of docs/ARCHITECTURE.md. Detail never holds a secret.
type problem struct {
	status int
	Code   string `json:"code"`
	Detail string `json:"detail,omitempty"`
}

func (p problem) Error() string { return p.Code + ": " + p.Detail }

func invalid(detail string) error  { return problem{http.StatusBadRequest, "invalid", detail} }
func notFound() error              { return problem{http.StatusNotFound, "not_found", ""} }
func conflict(detail string) error { return problem{http.StatusConflict, "conflict", detail} }
func refused(detail string) error  { return problem{http.StatusUnprocessableEntity, "refused", detail} }

func (a *agent) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	token, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	module := a.store.opens(token)
	if module == "" {
		answer(w, nil, problem{http.StatusUnauthorized, "credential_rejected", ""})
		return
	}
	if err := a.store.comesFrom(r.RemoteAddr); err != nil {
		answer(w, nil, err)
		return
	}
	if place := strings.Split(r.URL.Path+"//", "/")[2]; slices.Contains(modules, place) && place != module {
		answer(w, nil, problem{http.StatusForbidden, "forbidden", ""})
		return
	}
	most := int64(4 << 20)
	if strings.HasPrefix(r.URL.Path, "/v1/ollama/api/") {
		most = largestQuestion
	}
	r.Body = http.MaxBytesReader(w, r.Body, most)
	a.mux.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), moduleKey{}, module)))
}

func answer(w http.ResponseWriter, value any, err error) {
	w.Header().Set("Content-Type", "application/json")
	if err == nil {
		_ = json.NewEncoder(w).Encode(value)
		return
	}
	var known problem
	if !errors.As(err, &known) {
		// Only the log of this machine learns what it was.
		fmt.Fprintln(os.Stderr, err)
		known = problem{http.StatusInternalServerError, "internal", ""}
	}
	w.WriteHeader(known.status)
	_ = json.NewEncoder(w).Encode(known)
}

func read[Input any](r *http.Request) (Input, error) {
	var input Input
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil {
		return input, invalid(err.Error())
	}
	if _, err := decoder.Token(); err != io.EOF {
		return input, invalid("more than one value")
	}
	return input, nil
}

func (a *agent) status(w http.ResponseWriter, _ *http.Request) {
	running := []string{}
	for one := range a.modules {
		running = append(running, one)
	}
	name, _ := os.Hostname()
	answer(w, map[string]any{"version": version, "modules": running, "machine": name}, nil)
}
