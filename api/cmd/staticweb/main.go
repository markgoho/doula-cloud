// Command staticweb serves a built SvelteKit static app behind Cloud Run:
// files the build contains, the 200.html SPA fallback for any other page, a
// 404 for a missing /_app/ chunk, and the same Cache-Control rules the
// Firebase Hosting sites carried (#2706, #3716).
package main

import (
	"bytes"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path"
	"strings"
	"time"
)

const (
	defaultPort = "8080"
	defaultRoot = "/web"
)

func main() {
	// coverage:ignore reason: process startup; resolveConfig's own test covers the defaults
	port, root := resolveConfig(os.Getenv)
	// coverage:ignore reason: process startup; resolveConfig's own test covers the defaults
	log.Printf("staticweb listening on %s serving %s", port, root)
	// coverage:ignore reason: listener startup, not exercised by unit tests
	server := &http.Server{
		Addr:              ":" + port,
		Handler:           newHandler(os.DirFS(root)),
		ReadHeaderTimeout: 5 * time.Second,
	}
	// coverage:ignore reason: listener startup, not exercised by unit tests
	if err := server.ListenAndServe(); err != nil {
		// coverage:ignore reason: listener startup, not exercised by unit tests
		log.Fatal(err)
	}
}

func resolveConfig(getenv func(string) string) (port, root string) {
	port = getenv("PORT")
	if port == "" {
		port = defaultPort
	}
	root = getenv("WEB_ROOT")
	if root == "" {
		root = defaultRoot
	}
	return port, root
}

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

func newHandler(root fs.FS) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusMethodNotAllowed)
			_, _ = w.Write([]byte("method not allowed\n"))
			return
		}
		clean := path.Clean("/" + r.URL.Path)
		if clean == "/api" || strings.HasPrefix(clean, "/api/") {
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
