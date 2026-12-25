package payments

import (
	"encoding/json/v2"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/stripe/stripe-go/v86"
)

type stripeDestination struct {
	EventPayload       string   `json:"event_payload"`
	SnapshotAPIVersion *string  `json:"snapshot_api_version"`
	EnabledEvents      []string `json:"enabled_events"`
}

func readStripeDestinations(t *testing.T) map[string]stripeDestination {
	t.Helper()
	src, err := os.ReadFile("../../../terraform/stripe/destinations.json")
	if err != nil {
		t.Fatalf("read destinations.json: %v", err)
	}
	var destinations map[string]stripeDestination
	if err := json.Unmarshal(src, &destinations); err != nil {
		t.Fatalf("parse destinations.json: %v", err)
	}
	return destinations
}

func assertSameEvents(t *testing.T, route string, subscribed, handled []string) {
	t.Helper()
	for _, e := range handled {
		if !slices.Contains(subscribed, e) {
			t.Errorf("%s handles %q, but terraform/stripe/destinations.json does not subscribe it to that event", route, e)
		}
	}
	for _, e := range subscribed {
		if !slices.Contains(handled, e) {
			t.Errorf("terraform/stripe/destinations.json subscribes %s to %q, which no handler takes", route, e)
		}
	}
}

func TestStripeDestinationsMatchConnectAndAccountHandlers(t *testing.T) {
	destinations := readStripeDestinations(t)

	assertSameEvents(t, "/api/stripe/connect-webhook",
		destinations["/api/stripe/connect-webhook"].EnabledEvents,
		ConnectEventTypes())
	assertSameEvents(t, "/api/stripe/account-webhook",
		destinations["/api/stripe/account-webhook"].EnabledEvents,
		AccountEventTypes())
}

// unpinnedSnapshotRoutes are snapshot routes whose imported destination
// has no snapshot_api_version. Provider 0.3.0 replaces a destination to
// set one, which rolls its signing secret (#2390). PostPurchaseWebhookHandler
// tolerates any version (stripe.WithIgnoreAPIVersionMismatch).
var unpinnedSnapshotRoutes = map[string]bool{"/api/stripe/webhook": true}

func TestStripeSnapshotDestinationsPinTheSDKsAPIVersion(t *testing.T) {
	for route, d := range readStripeDestinations(t) {
		switch d.EventPayload {
		case "snapshot":
			if unpinnedSnapshotRoutes[route] {
				if d.SnapshotAPIVersion != nil {
					t.Errorf("%s pins snapshot_api_version; remove it from unpinnedSnapshotRoutes", route)
				}
				continue
			}
			if d.SnapshotAPIVersion == nil || *d.SnapshotAPIVersion != stripe.APIVersion {
				t.Errorf("%s: snapshot_api_version must be %q, the version stripe-go sends", route, stripe.APIVersion)
			}
		case "thin":
			if d.SnapshotAPIVersion != nil {
				t.Errorf("%s: a thin destination takes no snapshot_api_version", route)
			}
		default:
			t.Errorf("%s: event_payload %q is neither snapshot nor thin", route, d.EventPayload)
		}
	}
}

// TestStripeLiveRootPinsTheRoutesTheSandboxCannot holds the live root to a
// pin for each of unpinnedSnapshotRoutes: its destinations are created
// fresh, so nothing is replaced to set one (#2463).
func TestStripeLiveRootPinsTheRoutesTheSandboxCannot(t *testing.T) {
	src, err := os.ReadFile("../../../terraform/stripe-live/main.tf")
	if err != nil {
		t.Fatalf("read the live root: %v", err)
	}
	for route := range unpinnedSnapshotRoutes {
		if want := `"` + route + `" = "` + stripe.APIVersion + `"`; !strings.Contains(string(src), want) {
			t.Errorf("terraform/stripe-live/main.tf has no %s in snapshot_api_versions", want)
		}
	}
}

var listenEvents = regexp.MustCompile(`--events '([^']*)'`)

func TestStripeListenForwardsTheAccountRoutesThinEvents(t *testing.T) {
	src, err := os.ReadFile("../../../scripts/stripe-listen.sh")
	if err != nil {
		t.Fatalf("read stripe-listen.sh: %v", err)
	}
	matches := listenEvents.FindAllSubmatch(src, -1)
	if len(matches) != 1 {
		t.Fatalf("stripe-listen.sh has %d --events lists, want the one thin listener's", len(matches))
	}
	assertSameEvents(t, "stripe-listen.sh's thin listener",
		readStripeDestinations(t)["/api/stripe/account-webhook"].EnabledEvents,
		strings.Split(string(matches[0][1]), ","))
}
