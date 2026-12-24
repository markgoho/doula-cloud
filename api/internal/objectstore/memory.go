package objectstore

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"sync"
)

// ErrNotFound is returned by MemoryStore.Get for a path nothing was ever
// Put to.
var ErrNotFound = errors.New("objectstore: object not found")

// ErrRefused is returned by Delete when the store answered that this object
// may not be deleted.
var ErrRefused = errors.New("objectstore: delete refused")

// ErrDenied is an ErrRefused whose reason is the caller's access, which one
// object can be denied and so can all of them.
var ErrDenied = fmt.Errorf("%w: access denied", ErrRefused)

// MemoryStore is an in-memory ObjectStore, injected into handler tests
// instead of a real GCS bucket, per #56's testing decisions.
type MemoryStore struct {
	mu      sync.Mutex
	objects map[string][]byte
}

// NewMemoryStore returns an empty MemoryStore.
func NewMemoryStore() *MemoryStore {
	return &MemoryStore{objects: map[string][]byte{}}
}

// Put reads r fully into memory and stores it under path, overwriting any
// existing object there.
func (m *MemoryStore) Put(_ context.Context, path, _ string, r io.Reader) error {
	data, err := io.ReadAll(r)
	if err != nil {
		return fmt.Errorf("objectstore: memory put %s: %w", path, err)
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	m.objects[path] = data
	return nil
}

// Delete removes path's object. A path with none is a success.
func (m *MemoryStore) Delete(_ context.Context, path string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.objects, path)
	return nil
}

// List returns the first limit paths under prefix, from from on.
func (m *MemoryStore) List(_ context.Context, prefix, from string, limit int) ([]string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var paths []string
	for path := range m.objects {
		if strings.HasPrefix(path, prefix) && path >= from {
			paths = append(paths, path)
		}
	}
	slices.Sort(paths)
	return paths[:min(limit, len(paths))], nil
}

// Has reports whether an object is stored at path, for a test.
func (m *MemoryStore) Has(path string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, ok := m.objects[path]
	return ok
}

// Get returns a reader over path's stored bytes, or ErrNotFound.
func (m *MemoryStore) Get(_ context.Context, path string) (io.ReadCloser, error) {
	m.mu.Lock()
	data, ok := m.objects[path]
	m.mu.Unlock()
	if !ok {
		return nil, fmt.Errorf("objectstore: memory get %s: %w", path, ErrNotFound)
	}
	return io.NopCloser(bytes.NewReader(data)), nil
}
