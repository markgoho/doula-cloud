package objectstore_test

import (
	"bytes"
	"errors"
	"io"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/objectstore"
)

func TestMemoryStore_PutGetRoundTrip(t *testing.T) {
	store := objectstore.NewMemoryStore()

	if err := store.Put(t.Context(), "path/one", "image/png", bytes.NewReader([]byte("bytes"))); err != nil {
		t.Fatalf("put: %v", err)
	}

	r, err := store.Get(t.Context(), "path/one")
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	defer r.Close()

	data, err := io.ReadAll(r)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if string(data) != "bytes" {
		t.Fatalf("data = %q, want %q", data, "bytes")
	}
}

func TestMemoryStore_GetMissingReturnsErrNotFound(t *testing.T) {
	store := objectstore.NewMemoryStore()

	_, err := store.Get(t.Context(), "does/not/exist")
	if !errors.Is(err, objectstore.ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

// jscpd:ignore-start -- the same Put the round trip makes, as the setup of a test of its own
func TestMemoryStore_DeleteRemovesTheObjectAndIgnoresAMissingOne(t *testing.T) {
	store := objectstore.NewMemoryStore()
	if err := store.Put(t.Context(), "path/one", "image/png", bytes.NewReader([]byte("bytes"))); err != nil {
		t.Fatalf("put: %v", err)
	}
	// jscpd:ignore-end
	if !store.Has("path/one") {
		t.Fatal("Has = false after Put")
	}

	if err := store.Delete(t.Context(), "path/one"); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if store.Has("path/one") {
		t.Fatal("Has = true after Delete")
	}
	if _, err := store.Get(t.Context(), "path/one"); !errors.Is(err, objectstore.ErrNotFound) {
		t.Fatalf("get after delete: err = %v, want ErrNotFound", err)
	}
	if err := store.Delete(t.Context(), "path/one"); err != nil {
		t.Fatalf("delete of a missing object: %v", err)
	}
}

func TestMemoryStore_ListNamesWhatStartsWithThePrefix(t *testing.T) {
	store := objectstore.NewMemoryStore()
	for _, path := range []string{"b/two", "a/one", "b/one"} {
		if err := store.Put(t.Context(), path, "image/png", strings.NewReader("bytes")); err != nil {
			t.Fatalf("put %s: %v", path, err)
		}
	}

	got, err := store.List(t.Context(), "b/")

	if want := []string{"b/one", "b/two"}; err != nil || !slices.Equal(got, want) {
		t.Fatalf("list = %q, %v, want %q", got, err, want)
	}
}

type errReader struct{}

func (errReader) Read(_ []byte) (int, error) {
	return 0, errors.New("boom")
}

func TestMemoryStore_PutReadErrorPropagates(t *testing.T) {
	store := objectstore.NewMemoryStore()

	err := store.Put(t.Context(), "path/two", "image/png", errReader{})
	if err == nil {
		t.Fatal("want error, got nil")
	}
}
