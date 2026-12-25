# The standing test Practice on the deployed stack

Checking a feature on `https://app.doula.cloud` as Staff needs a sign-in. This page is the one place a walk finds it ([#3208](https://github.com/markgoho/doula-cloud/issues/3208)). It holds no password and no authenticator secret: both live in Secret Manager in the `doula-cloud` project, and this page names only the secret.

Everything here is made up. Nobody on it is a real person, and nothing on it is data a Practice owns.

## What it is

| Thing | Value |
| --- | --- |
| Practice | `DoulaCloud Test Practice` |
| Owner (also Admin and Doula, as any founding Owner is) | `doulacloud+owner@gmail.com` |
| Admin | `doulacloud+admin@gmail.com` |
| Doula | `doulacloud+doula@gmail.com` |

All three are plus-addresses of `doulacloud@gmail.com`, an inbox the founder reads and an agent reads through the Gmail connector. Gmail delivers `doulacloud+anything@gmail.com` to that one inbox, so mail to all three addresses is readable in one search. The founder chose them on 2026-12-12.

The Practice's name starts "DoulaCloud Test Practice" so that the ops Practices list and the Credits pages, which show a Practice by name, show it as the test one. No count of real Practices should include it: subtract the Practice with that name.

## The password

One password serves all three Staff accounts, kept in Secret Manager as `doula-cloud-test-practice-password`. Read it into your own shell, never into a file in the repo and never into a message:

```
gcloud secrets versions access latest --secret doula-cloud-test-practice-password --project doula-cloud
```

To sign in from a browser, paste it into the sign-in screen's password field. To sign in with `curl` and get a session, follow "Sign-in without a browser" in the deployed-app notes: `POST /v1/accounts:signInWithPassword?key=<web API key>` with the address and password, then `POST /api/session` on the BFF with the returned `idToken` as a Bearer token. The web API key is public by design and is in `app/src/lib/firebase.ts`.

If the password is lost or has to change, set a new one through the Identity Platform admin API (`accounts:update` with the account's `localId`), then add a new version of the secret. Never type the password into an issue, a pull request or a transcript.

## The second factor

Decided on 2026-12-12: the test Owner enrolls an authenticator app (TOTP), and the secret is kept in Secret Manager as `doula-cloud-test-practice-owner-totp`. The Admin and the Doula have no second factor, so they are the cheaper sign-ins when a walk does not need one.

An Owner needs a second factor only for the six acts in `SecondFactorActs` (`api/internal/staffauth/secondfactor.go`), and for everything when the Practice's `require_mfa_for_all_staff` switch is on. Otherwise a walk of an ordinary screen signs in as the Owner with the password alone.

To produce the code for the Owner:

```
gcloud secrets versions access latest --secret doula-cloud-test-practice-owner-totp --project doula-cloud
```

prints the base32 secret. The six-digit code is HMAC-SHA1 of the 30-second counter under that secret (RFC 6238), eight lines of `node:crypto`; any authenticator app given the secret shows the same code. Exchange it with `POST /v2/accounts/mfaSignIn:finalize?key=<web API key>` and `{"totpVerificationInfo":{"verificationCode":"<code>"}}`.

## Creating the Practice, once

Signup is closed until January 2027, so the Owner's address has to be on the signup allowlist first ([`docs/environment.md`](../environment.md), "The signup gate"). That step is the founder's alone: in ops at `https://ops.doula.cloud`, **Signup allowlist**, add `doulacloud+owner@gmail.com` and answer **Yes** to "Is the address for a test Practice?". The Practice that signs up through it is then for testing from its first row (#3364), so its pages never reach doula.cloud and the ops Practices list shows it as "(for testing)". It needs the operator's password and code, and the add is recorded in the Operator log. If the address was already added without that answer, sign up anyway and then use **Mark for testing** in the Practice's Acts on the ops Practices list.

Then, in order:

1. Sign in as the Owner at the app. The Identity Platform account `doulacloud+owner@gmail.com` already exists, with the password above. Complete signup with the Practice name `DoulaCloud Test Practice`, work state New York, time zone `America/New_York`.
2. Invite `doulacloud+admin@gmail.com` as an Admin and `doulacloud+doula@gmail.com` as a Doula. Accepting an Invitation is not gated by the allowlist. Each accepts from the mail in the `doulacloud@gmail.com` inbox and sets the same password.
3. Add a few Clients with made-up names and one Engagement.
4. Enroll the Owner's second factor, and save its secret as `doula-cloud-test-practice-owner-totp`.
5. Check that none of the three addresses is on the Practice's **Blocked email addresses** screen.

## Paying in it

The Practice pays in test money for good, on the Stripe Sandbox, whichever mode production is in ([`docs/environment.md`](../environment.md), "A Practice for testing stays on the Sandbox"). Buy Credits and pay an Invoice with Stripe's test card, `4242 4242 4242 4242` with any future date and any security code. A real card is refused.

Because it never reaches the live account, a payment here proves nothing about the live keys. That check needs a Practice that is not for testing.

## The leftover walk accounts

Listed from Identity Platform on 2026-12-12 (`accounts:batchGet`). The accounts are kept: pre-launch they cost nothing and no customer is behind any, and the walks that made them may still be cited by tickets. Their eleven Practices are not: each is set to be deleted from ops, ten on January 13, 2027 and Walk 1488 Solo on January 24, 2027 (#3208, #3625). None is the standing test Practice, and none is used by this page.

| Account | Second factor | Why kept |
| --- | --- | --- |
| `bounce-743@bounce-test.doula.cloud` | yes | Owner of "Bounce Loop Proof 743"; its address is suppressed |
| `markgoho+adr0013staff@gmail.com` | no | ADR-0013 sign-in notice walk |
| `markgoho+1488solo@gmail.com` | no | #1488 solo-Practice walk |
| `markgoho+1488agency@gmail.com` | yes | #1488 agency walk |
| `markgoho+client245@gmail.com`, `markgoho+issue245@gmail.com` | no | #245 attachment walk |
| `markgoho+triage772@gmail.com` | no | #772 triage walk |
| `wayfinding-283-client@example.com`, `wayfinding-283-test1@example.com`, `wayfinding-283-test2@example.com` | no | wayfinding #283; `example.com` receives no mail |
| `wayfinding-357-test@example.com`, `-test-b`, `-test-c`, `-test-d` (same domain) | no | wayfinding #357; `example.com` receives no mail |

The standing test Practice replaces them for new walks. A walk that needs a Staff sign-in uses it, and does not reset one of these.
