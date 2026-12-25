package question

import "context"

// Get is get, for a test of the source alone.
func (s *Sources) Get(ctx context.Context) *Source { return s.get(ctx) }

// Instructions is what the answer model is told.
var Instructions = instructions
