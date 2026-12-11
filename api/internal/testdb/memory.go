package testdb

import (
	"github.com/testcontainers/testcontainers-go"
)

// InMemory returns the request option that keeps a test Postgres's data
// directory on tmpfs and turns off the durability settings that make it
// wait on disk. Test data never has to survive a crash. Pass it to every
// postgres.Run in a Go test.
func InMemory() testcontainers.CustomizeRequestOption {
	return func(req *testcontainers.GenericContainerRequest) error {
		if req.Tmpfs == nil {
			req.Tmpfs = make(map[string]string)
		}
		req.Tmpfs["/var/lib/postgresql/data"] = "rw"
		req.Cmd = append(req.Cmd, "-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off")
		return nil
	}
}
