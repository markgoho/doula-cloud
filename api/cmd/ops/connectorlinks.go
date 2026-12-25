package main

import (
	"net/url"
	"strings"
)

type linkInput struct {
	Page       string `json:"page" jsonschema:"one of: flag, flag_for_everyone, flag_for_practice, flag_for_segment, segments, segment, add_segment, practices, refund, founding_grant, for_testing, delete_test_practice, cost_line, two_factor_reset, signup_gate, signup_allowlist, legal_versions, stedi_notices, outbox_failures, feedback, connector_key"`
	PracticeID string `json:"practiceId,omitempty" jsonschema:"needed for refund, founding_grant, for_testing and delete_test_practice"`
	Flag       string `json:"flag,omitempty" jsonschema:"needed for flag, flag_for_everyone, flag_for_practice and flag_for_segment"`
	SegmentID  string `json:"segmentId,omitempty" jsonschema:"needed for segment"`
}

type opsLink struct {
	URL string `json:"url"`
}

// Each page an operator makes a change on. A test holds them to the routes
// ops has.
var opsPages = map[string]string{
	"flag":                 "/flags/{flag}",
	"flag_for_everyone":    "/flags/{flag}/everyone",
	"flag_for_practice":    "/flags/{flag}/practices/add",
	"flag_for_segment":     "/flags/{flag}/segments/add",
	"segments":             "/segments",
	"segment":              "/segments/{segment}",
	"add_segment":          "/segments/add",
	"practices":            "/practices",
	"refund":               "/practices/{practice}/refund",
	"founding_grant":       "/practices/{practice}/founding-grant",
	"for_testing":          "/practices/{practice}/for-testing",
	"delete_test_practice": "/practices/{practice}/deletion",
	"cost_line":            "/costs/lines",
	"two_factor_reset":     "/staff",
	"signup_gate":          "/signup-gate",
	"signup_allowlist":     "/signup-allowlist",
	"legal_versions":       "/legal-versions",
	"stedi_notices":        "/stedi-notices",
	"outbox_failures":      "/system/outbox-failures",
	"feedback":             "/feedback",
	"connector_key":        "/connector",
}

func (c call) link(in linkInput) (any, error) {
	page, ok := opsPages[in.Page]
	if !ok {
		return nil, refusedError("There is no ops page with this name.")
	}
	for _, part := range []struct{ hole, field, value string }{
		{"{flag}", "flag", in.Flag},
		{"{segment}", fieldSegmentID, in.SegmentID},
		{"{practice}", fieldPracticeID, in.PracticeID},
	} {
		if !strings.Contains(page, part.hole) {
			continue
		}
		if part.value == "" {
			return nil, refusedError("This page also needs " + part.field + ".")
		}
		page = strings.ReplaceAll(page, part.hole, url.PathEscape(part.value))
	}
	return opsLink{URL: c.deps.opsAddress(page)}, nil
}

// opsAddress is path on ops itself, whose first origin is its own.
func (d Deps) opsAddress(path string) string {
	if len(d.Origins) == 0 {
		// coverage:ignore reason: only a misconfigured server has no origin, and it refuses every screen's write
		return path
	}
	return d.Origins[0] + path
}

func (d Deps) connectorAddress() string { return d.opsAddress(connectorPath) }
