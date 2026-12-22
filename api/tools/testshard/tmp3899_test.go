package main

import "testing"

func TestTemporaryFailure(t *testing.T) {
	t.Fatal("temporary (#3899): the api check must read failure, not skipped")
}
