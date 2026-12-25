package stackswitch_test

import (
	"errors"
	"slices"
	"sync"
	"testing"

	"github.com/google/uuid"

	"doula-cloud/api/internal/stackswitch"
	"doula-cloud/api/internal/testdb"
)

func idsEnv(value string) func(string) string {
	return env(map[string]string{stackswitch.MarkerVar: marker, stackswitch.IDsVar: value})
}

// randomAfter puts uuid's own random source back when the test ends.
func randomAfter(t *testing.T) {
	t.Helper()
	t.Cleanup(func() { uuid.SetRand(nil) })
}

func threeIDs() []string {
	return []string{uuid.NewString(), uuid.NewString(), uuid.NewString()}
}

func TestIDs_UnsetStaysRandomAndReadsNoDatabase(t *testing.T) {
	randomAfter(t)
	start := func() []string {
		if err := stackswitch.IDs(t.Context(), env(map[string]string{stackswitch.MarkerVar: marker}), nil); err != nil {
			t.Fatalf("IDs: %v", err)
		}
		return threeIDs()
	}
	if first, second := start(), start(); slices.Equal(first, second) {
		t.Fatalf("two starts with the switch unset both gave %v", first)
	}
}

func TestIDs_AreTheSameAfterEveryStartOnTheStack(t *testing.T) {
	randomAfter(t)
	db := stackDB(t, "0")
	start := func() []string {
		if err := stackswitch.IDs(t.Context(), idsEnv("1"), db.App); err != nil {
			t.Fatalf("IDs: %v", err)
		}
		return threeIDs()
	}
	first, second := start(), start()
	if !slices.Equal(first, second) {
		t.Fatalf("two starts gave %v and %v, want the same ids", first, second)
	}
	if first[0] == first[1] || first[1] == first[2] {
		t.Fatalf("one start repeated an id: %v", first)
	}
}

func TestIDs_StayDistinctWhenRequestsRunAtOnce(t *testing.T) {
	randomAfter(t)
	if err := stackswitch.IDs(t.Context(), idsEnv("1"), stackDB(t, "0").App); err != nil {
		t.Fatalf("IDs: %v", err)
	}
	const callers, each = 8, 200
	made := make([][]string, callers)
	var wg sync.WaitGroup
	for i := range callers {
		wg.Go(func() {
			for range each {
				made[i] = append(made[i], uuid.NewString())
			}
		})
	}
	wg.Wait()
	seen := map[string]bool{}
	for _, id := range slices.Concat(made...) {
		seen[id] = true
	}
	if len(seen) != callers*each {
		t.Fatalf("%d distinct ids, want %d", len(seen), callers*each)
	}
}

func TestIDs_RefusesAnythingButTheStack(t *testing.T) {
	randomAfter(t)
	if err := stackswitch.IDs(t.Context(), idsEnv("true"), nil); err == nil {
		t.Error("accepted a value other than 1")
	}
	if err := stackswitch.IDs(t.Context(), env(map[string]string{stackswitch.IDsVar: "1"}), stackDB(t, "0").App); !errors.Is(err, stackswitch.ErrNotTheStack) {
		t.Errorf("without the marker = %v, want ErrNotTheStack", err)
	}
	if err := stackswitch.IDs(t.Context(), idsEnv("1"), testdb.New(t).App); !errors.Is(err, stackswitch.ErrNotTheStack) {
		t.Errorf("without the sim schema = %v, want ErrNotTheStack", err)
	}
}
