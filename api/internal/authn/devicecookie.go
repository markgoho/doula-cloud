package authn

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"net/http"
)

// DeviceCookieName is the cookie that carries a Staff session's device
// secret, which the app makes the key of its on-device copy from
// (ADR-0059's amendment for #1930). The app has to read it with no signal,
// so it is not HttpOnly. It is no credential: nothing in the BFF reads it.
const DeviceCookieName = "__Host-device"

// deviceCopyLabel separates this use of the session token from any other.
const deviceCopyLabel = "doula-cloud device copy v1"

// DeviceSecret is the device secret of the session token names. It is the
// same for the whole session, differs between sessions, and gives nothing of
// the token back.
func DeviceSecret(token string) string {
	mac := hmac.New(sha256.New, []byte(token))
	_, _ = mac.Write([]byte(deviceCopyLabel))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// SetSessionCookies sends the session cookie and, beside it, the device
// secret for a Staff session, with the same lifetime, so the browser drops
// both at once. A portal session sends the device cookie expired: the portal
// keeps nothing on the device, and the Staff session it replaced has ended.
func SetSessionCookies(w http.ResponseWriter, session *http.Cookie, identityUID string) {
	http.SetCookie(w, session)
	if TierOf(identityUID) == TierStaff {
		http.SetCookie(w, deviceCookie(DeviceSecret(session.Value), session.MaxAge))
		return
	}
	http.SetCookie(w, deviceCookie("", -1))
}

// ClearSessionCookies tells the browser to drop its session and the device
// secret that goes with it.
func ClearSessionCookies(w http.ResponseWriter) {
	http.SetCookie(w, ExpiredSessionCookie())
	http.SetCookie(w, deviceCookie("", -1))
}

func deviceCookie(value string, maxAge int) *http.Cookie {
	//nolint:gosec // G124: the app reads it with no signal, so it cannot be HttpOnly; see DeviceCookieName
	return &http.Cookie{
		Name:     DeviceCookieName,
		Value:    value,
		Path:     "/",
		MaxAge:   maxAge,
		Secure:   true,
		SameSite: http.SameSiteStrictMode,
	}
}
