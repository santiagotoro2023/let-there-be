package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/hex"
	"encoding/pem"
	"errors"
	"io/fs"
	"math/big"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// What the agent keeps: its certificate, and only the hash of the key that opens it.
type store struct {
	folder      string
	certificate tls.Certificate
}

func (s *store) path(name string) string { return filepath.Join(s.folder, name) }

func openStore(folder string) (*store, error) {
	if err := os.MkdirAll(folder, 0o700); err != nil {
		return nil, err
	}
	s := &store{folder: folder}
	certificate, err := tls.LoadX509KeyPair(s.path("certificate.pem"), s.path("key.pem"))
	if errors.Is(err, fs.ErrNotExist) {
		if err := s.makeCertificate(); err != nil {
			return nil, err
		}
		certificate, err = tls.LoadX509KeyPair(s.path("certificate.pem"), s.path("key.pem"))
	}
	if err != nil {
		return nil, err
	}
	s.certificate = certificate
	return s, nil
}

// Let There Be compares its fingerprint and nothing else, so names and dates in it do not matter.
func (s *store) makeCertificate() error {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 120))
	if err != nil {
		return err
	}
	form := &x509.Certificate{
		SerialNumber: serial,
		Subject:      pkix.Name{CommonName: "let-there-be-agent"},
		NotBefore:    time.Now().Add(-24 * time.Hour),
		NotAfter:     time.Now().AddDate(30, 0, 0),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		DNSNames:     []string{"let-there-be-agent"},
	}
	made, err := x509.CreateCertificate(rand.Reader, form, form, &key.PublicKey, key)
	if err != nil {
		return err
	}
	secret, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return err
	}
	// The key first: a certificate without one would look finished.
	if err := writeWhole(s.path("key.pem"), pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: secret}), 0o600); err != nil {
		return err
	}
	return writeWhole(s.path("certificate.pem"), pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: made}), 0o600)
}

func (s *store) tls() *tls.Config {
	return &tls.Config{Certificates: []tls.Certificate{s.certificate}, MinVersion: tls.VersionTLS13}
}

// As Node writes it: `AB:CD:…`.
func (s *store) fingerprint() string {
	sum := sha256.Sum256(s.certificate.Certificate[0])
	parts := make([]string, len(sum))
	for at, one := range sum {
		parts[at] = strings.ToUpper(hex.EncodeToString([]byte{one}))
	}
	return strings.Join(parts, ":")
}

// A new key ends the one before.
func (s *store) enroll() (string, error) {
	random := make([]byte, 32)
	if _, err := rand.Read(random); err != nil {
		return "", err
	}
	token := base64.RawURLEncoding.EncodeToString(random)
	sum := sha256.Sum256([]byte(token))
	return token, writeWhole(s.path("token.sha256"), []byte(hex.EncodeToString(sum[:])), 0o600)
}

func (s *store) opens(token string) bool {
	kept, err := os.ReadFile(s.path("token.sha256"))
	if err != nil || token == "" {
		return false
	}
	sum := sha256.Sum256([]byte(token))
	return subtle.ConstantTimeCompare(kept, []byte(hex.EncodeToString(sum[:]))) == 1
}

// Either the old file or the whole new one, also after a power cut.
func writeWhole(path string, content []byte, mode fs.FileMode) error {
	folder := filepath.Dir(path)
	file, err := os.CreateTemp(folder, ".let-there-be-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	if err := errors.Join(file.Chmod(mode), keepOwner(file, path)); err != nil {
		file.Close()
		return err
	}
	_, err = file.Write(content)
	if err := errors.Join(err, file.Sync(), file.Close()); err != nil {
		return err
	}
	if err := os.Rename(file.Name(), path); err != nil {
		return err
	}
	return syncFolder(folder)
}

func syncFolder(folder string) error {
	opened, err := os.Open(folder)
	if err != nil {
		return err
	}
	defer opened.Close()
	return opened.Sync()
}
