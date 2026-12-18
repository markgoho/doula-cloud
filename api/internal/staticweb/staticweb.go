// Package staticweb serves a built SvelteKit static app alongside a Go API
// on the same Cloud Run service (#3716): files the build contains, the
// 200.html SPA fallback for any other page, a 404 for a missing /_app/
// chunk, and the same Cache-Control rules the Firebase Hosting sites
// carried (#2706).
package staticweb

import (
	"bytes"
	"io/fs"
	"net/http"
	"os"
	"path"
	"strings"
	"time"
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
				serveFile(w, r, root, rel)
				return
			}
		}
		if strings.HasPrefix(rel, "_app/") {
			http.NotFound(w, r)
			return
		}
		serveFile(w, r, root, "200.html")
	})
}

// Mount dispatches /api and /api/* requests to apiHandler and all other
// requests to staticHandler.
func Mount(apiHandler, staticHandler http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := path.Clean("/" + r.URL.Path)
		if isAPIPath(clean) {
			apiHandler.ServeHTTP(w, r)
			return
		}
		staticHandler.ServeHTTP(w, r)
	})
}

// MountDir mounts static files from dir alongside apiHandler when dir is
// non-empty; otherwise it returns apiHandler unchanged. Local dev and e2e
// leave WEB_ROOT unset so Vite serves the frontend.
func MountDir(apiHandler http.Handler, dir string) http.Handler {
	dir = strings.TrimSpace(dir)
	if dir == "" {
		return apiHandler
	}
	return Mount(apiHandler, New(os.DirFS(dir)))
}

func isAPIPath(clean string) bool {
	return clean == "/api" || strings.HasPrefix(clean, "/api/")
}

func serveFile(w http.ResponseWriter, r *http.Request, root fs.FS, name string) {
	data, err := fs.ReadFile(root, name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	ext := path.Ext(name)
	contentType := contentTypes[ext]
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	w.Header().Set("Content-Type", contentType)
	if strings.HasPrefix(name, "_app/immutable/") {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
}
