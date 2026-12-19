// Package staticweb serves a built SvelteKit static app alongside a Go API
// on the same Cloud Run service (#3716): files the build contains, the
// 200.html SPA fallback for any other page, a 404 for a missing /_app/
// chunk, the same Cache-Control rules the Firebase Hosting sites carried
// (#2706), and the brotli or gzip compression Hosting also sent.
package staticweb

import (
	"bytes"
	"compress/gzip"
	"io/fs"
	"net/http"
	"os"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/andybalholm/brotli"
)

const (
	hstsValue   = "max-age=31536000"
	minCompress = 1024
	brotliLevel = 5
)

var contentTypes = map[string]string{
	".css":         "text/css; charset=utf-8",
	".html":        "text/html; charset=utf-8",
	".ico":         "image/x-icon",
	".js":          "text/javascript; charset=utf-8",
	".json":        "application/json",
	".png":         "image/png",
	".svg":         "image/svg+xml",
	".txt":         "text/plain; charset=utf-8",
	".webmanifest": "application/manifest+json",
	".woff2":       "font/woff2",
}

// New returns an http.Handler serving a built SvelteKit static bundle from
// root. Requests under /api are never served here.
func New(root fs.FS) http.Handler {
	s := &server{root: root}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusMethodNotAllowed)
			_, _ = w.Write([]byte("method not allowed\n"))
			return
		}
		clean := path.Clean("/" + r.URL.Path)
		if isAPIPath(clean) {
			http.NotFound(w, r)
			return
		}
		rel := strings.TrimPrefix(clean, "/")
		if rel != "" {
			if info, err := fs.Stat(root, rel); err == nil && !info.IsDir() {
				s.serveFile(w, r, rel)
				return
			}
		}
		if strings.HasPrefix(rel, "_app/") {
			http.NotFound(w, r)
			return
		}
		s.serveFile(w, r, "200.html")
	})
}

// Mount dispatches /api and /api/* requests to apiHandler and all other
// requests to staticHandler.
func Mount(apiHandler, staticHandler http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := path.Clean("/" + r.URL.Path)
		if isAPIPath(clean) {
			if strings.HasPrefix(r.URL.Path, "/_app/") {
				http.NotFound(w, r)
				return
			}
			apiHandler.ServeHTTP(w, r)
			return
		}
		staticHandler.ServeHTTP(w, r)
	})
}

// MountDir mounts static files from dir alongside apiHandler when dir is
// non-empty, and sends Strict-Transport-Security on every response, API
// included; otherwise it returns apiHandler unchanged. Local dev and e2e
// leave WEB_ROOT unset so Vite serves the frontend.
func MountDir(apiHandler http.Handler, dir string) http.Handler {
	dir = strings.TrimSpace(dir)
	if dir == "" {
		return apiHandler
	}
	mounted := Mount(apiHandler, New(os.DirFS(dir)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Strict-Transport-Security", hstsValue)
		mounted.ServeHTTP(w, r)
	})
}

func isAPIPath(clean string) bool {
	return clean == "/api" || strings.HasPrefix(clean, "/api/")
}

type server struct {
	root       fs.FS
	compressed sync.Map
}

func (s *server) serveFile(w http.ResponseWriter, r *http.Request, name string) {
	data, err := fs.ReadFile(s.root, name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	contentType := contentTypes[path.Ext(name)]
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	w.Header().Set("Content-Type", contentType)
	if strings.HasPrefix(name, "_app/immutable/") {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	if isCompressible(contentType) && len(data) >= minCompress {
		w.Header().Add("Vary", "Accept-Encoding")
		if encoding := acceptedEncoding(r); encoding != "" {
			data = s.encode(name, encoding, data)
			w.Header().Set("Content-Encoding", encoding)
		}
	}
	http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
}

func (s *server) encode(name, encoding string, data []byte) []byte {
	key := encoding + ":" + name
	if cached, ok := s.compressed.Load(key); ok {
		return cached.([]byte)
	}
	var buf bytes.Buffer
	if encoding == "br" {
		bw := brotli.NewWriterLevel(&buf, brotliLevel)
		_, _ = bw.Write(data)
		_ = bw.Close()
	} else {
		gw := gzip.NewWriter(&buf)
		_, _ = gw.Write(data)
		_ = gw.Close()
	}
	cached, _ := s.compressed.LoadOrStore(key, buf.Bytes())
	return cached.([]byte)
}

func isCompressible(contentType string) bool {
	return strings.HasPrefix(contentType, "text/") ||
		strings.HasPrefix(contentType, "application/json") ||
		strings.HasPrefix(contentType, "application/manifest+json") ||
		strings.HasPrefix(contentType, "image/svg+xml") ||
		strings.HasPrefix(contentType, "image/x-icon")
}

func acceptedEncoding(r *http.Request) string {
	accepted := map[string]bool{}
	for part := range strings.SplitSeq(r.Header.Get("Accept-Encoding"), ",") {
		token, params, _ := strings.Cut(part, ";")
		if _, q, found := strings.Cut(strings.ReplaceAll(params, " ", ""), "q="); found {
			if weight, err := strconv.ParseFloat(q, 64); err == nil && weight == 0 {
				continue
			}
		}
		accepted[strings.ToLower(strings.TrimSpace(token))] = true
	}
	for _, encoding := range []string{"br", "gzip"} {
		if accepted[encoding] {
			return encoding
		}
	}
	return ""
}
