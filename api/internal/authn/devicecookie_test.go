package authn_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/portalaccount"
)

func deviceCookieOf(t *testing.T, rec *httptest.ResponseRecorder) *http.Cookie {
	t.Helper()
	for _, c := range rec.Result().Cookies() {
		if c.Name == authn.DeviceCookieName {
			return c
		}
	}
	t.Fatal("no device cookie")
	return nil
}

func TestSetSessionCookies_AStaffSessionCarriesItsDeviceSecretForExactlyAsLong(t *testing.T) {
	rec := httptest.NewRecorder()
	session := authn.NewSessionCookie("token-1", authn.SessionLifetime)

	authn.SetSessionCookies(rec, session, testUID)

	c := deviceCookieOf(t, rec)
	if c.Value != authn.DeviceSecret("token-1") || c.MaxAge != session.MaxAge {
		t.Fatalf("cookie = %+v, want the session's own secret for %d seconds", c, session.MaxAge)
	}
	if c.HttpOnly || !c.Secure || c.Path != "/" || c.Domain != "" || c.SameSite != http.SameSiteStrictMode {
		t.Fatalf("cookie = %+v, want one the page can read, on this host only", c)
	}
}

func TestSetSessionCookies_APortalSessionDropsTheDeviceSecret(t *testing.T) {
	rec := httptest.NewRecorder()

	authn.SetSessionCookies(rec, authn.NewSessionCookie("token-1", authn.PortalSessionLifetime), portalaccount.NewIdentifier())

	if c := deviceCookieOf(t, rec); c.Value != "" || c.MaxAge >= 0 {
		t.Fatalf("cookie = %+v, want it expired", c)
	}
}

func TestClearSessionCookies_DropsBoth(t *testing.T) {
	rec := httptest.NewRecorder()

	authn.ClearSessionCookies(rec)

	if c := findSessionCookie(t, rec.Result().Cookies()); c.Value != "" || c.MaxAge >= 0 {
		t.Fatalf("session cookie = %+v, want it expired", c)
	}
	if c := deviceCookieOf(t, rec); c.Value != "" || c.MaxAge >= 0 {
		t.Fatalf("device cookie = %+v, want it expired", c)
	}
}

func TestDeviceSecret_IsOneSessionsOwnAndNotItsToken(t *testing.T) {
	first := authn.DeviceSecret("token-1")
	if first != authn.DeviceSecret("token-1") || first == authn.DeviceSecret("token-2") {
		t.Fatal("the secret must be the same for one session and differ between two")
	}
	if len(first) != 43 || strings.Contains(first, "token-1") {
		t.Fatalf("secret = %q, want 32 bytes that do not show the token", first)
	}
}
