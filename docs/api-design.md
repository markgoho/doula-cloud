# Go API Design Guidelines

Standards and architectural rules for designing and implementing HTTP APIs in Go for DoulaCloud. These guidelines are distilled from proven production API practices (see [Sean Goedecke on Good API Design](https://www.seangoedecke.com/good-api-design/)) and adapted to modern Go 1.22+ idioms.

---

## 1. Core Philosophy: "Good APIs Are Boring"

* **Familiarity Over Novelty**: An API consumer should understand how an endpoint behaves before reading documentation. Default to standard HTTP semantics, status codes, and clear JSON payloads over complex or idiosyncratic abstractions.
* **Domain-Driven, Not Database-Driven**: Endpoints must model business entities and relationships defined in [`GLOSSARY.md`](../GLOSSARY.md) (e.g., `Practice`, `Staff`, `Client`, `Engagement`, `Visit`, `Invoice`). Never leak low-level database schemas, internal job queues, or storage mechanics into the public API contract.
* **Simple Integration**: Integrations frequently begin life as simple scripts or frontend fetch calls. Avoid forcing unnecessary complexity (e.g., GraphQL or multi-step handshakes) when a clean REST endpoint with query parameters suffices.

---

## 2. Contract Stability ("We Do Not Break Userspace")

Once an API contract is live, downstream consumers (the Svelte app, third-party integrations, mobile clients) rely on its exact structure.

### Rules
1. **Decouple HTTP DTOs from Database Schemas**: Never marshal raw SQL/database models directly to HTTP responses. Always define dedicated request/response Data Transfer Object (DTO) structs in handler/transport packages.
2. **Explicit JSON Tagging**: Every field in an API DTO must have an explicit `json:"fieldName"` tag. Use camelCase for API JSON fields matching frontend conventions.
3. **Additive Changes Only**:
   * Adding new fields to response structs is non-breaking (consumers must tolerate unknown fields).
   * Renaming, removing, or changing the data type of an existing field is a breaking change and is strictly prohibited.
4. **Avoid Proliferation of Versions (`/v1/`, `/v2/`)**:
   * Versioning introduces duplicate routing, fragmented test suites, and branching in core business logic.
   * Design endpoints defensively upfront so version bumps remain a rare last resort.
5. **One JSON Package**: The API encodes and decodes with `encoding/json/v2` (#2730); `api/.golangci.yml` refuses an import of `encoding/json`. Under v2 a nil slice or map encodes as `[]` or `{}`, `omitempty` keeps a `0` or `false`, so a bool or number that should vanish when zero takes `omitzero`, and keys match case-sensitively: a tag on a third party's payload must be the provider's key to the letter, or the field silently stays at its zero value. **A field that is a struct, a pointer to one, an `any` or a `jsontext.Value` takes `omitzero`, never `omitempty`** ([#3712](https://github.com/markgoho/doula-cloud/issues/3712)): `omitempty` also drops a value that is there and encodes as `{}`, so a Birth Plan with nothing in it read as no Birth Plan. `api/omitempty_guardrail_test.go` fails on one, unless its line says why as `// omitempty: <reason>`. `apierr.DecodeJSON` refuses a duplicate key, invalid UTF-8 and trailing data. A key whose case differs from the tag is an unknown member and is ignored. **A response never carries `null`**: a pointer, `any` or `jsontext.Value` field takes `omitzero`, so a missing value is left out ([ADR-0081](adr/0081-the-apps-response-types-are-generated-from-the-go-types-the-bff-encodes.md)); `tsgen` refuses one that can encode as `null`.
6. **The App's Types Come From the Route** ([ADR-0081](adr/0081-the-apps-response-types-are-generated-from-the-go-types-the-bff-encodes.md)): a route declares the body it answers with by what its handler is built from: `staffauth.HandlerOf[T]` or `clientauth.HandlerOf[T]` (the handler writes `w.JSON(status, v)`, which takes a `T` and nothing else), or `apierr.Respond[T]` and `apierr.Bind[T]` for a handler not built on those. A route that also sends another body under another status (a 409 that names the matches) says so with `.Also(reflect.TypeFor[X]())`; a route with no body is `apierr.NoBody`. `go test -run TestResponses_AreCurrent -update-bff-types .` in `api/` writes `app/src/lib/bff.generated.ts` from the route table, types and a `BffRoutes` interface (`'GET /api/...'` to its body), and the same test fails when the file is stale. A route that declares nothing has no entry and the app reads it as a cast until it is moved (#3815). A field with a closed set of values takes a named string type with typed constants, so the app gets the union; a plain `string` reaches the app as `string`. A type that encodes itself with `MarshalJSON` is refused by the generator. `doula-ops` does the same from `api/cmd/ops` (bodies in `api/internal/opsapi`, `go test -run TestResponses_AreCurrent -update-ops-types .` there, `ops/src/lib/bff.generated.ts`), and every route it mounts declares its body.

```go
// Good: Clear DTO isolated from DB row structures
type ClientResponse struct {
    ID        string    `json:"id"`
    Name      string    `json:"name"`
    CreatedAt time.Time `json:"createdAt"`
    // Additive field added later safely
    Status    string    `json:"status,omitempty"`
}
```

---

## 3. Idempotency & Safe Retries for Mutating Operations

Network calls can time out, drop connections, or return 500s mid-flight. Callers need to retry without risking duplicate side-effects (e.g., double-charging an invoice or creating duplicate visits).

### Rules
1. **`Idempotency-Key` Header**: Support an optional `Idempotency-Key` header on all non-idempotent mutating requests (`POST` endpoints that create records, dispatch messages, or trigger billing actions).
2. **Replay Stored Responses**: When a request with an existing idempotency key is received:
   * Do not re-execute the business logic.
   * Return the cached HTTP status code and response body from the initial execution.
   * A key belongs to the request that first carried it: the method, the path as sent (so the route and every path parameter), the query string and the body. The same key on a request that differs in any of them is refused with `409 IDEMPOTENCY_KEY_REUSED`, and nothing runs ([#4179](https://github.com/markgoho/doula-cloud/issues/4179)). It is a `409` because section 7 gives that status to an idempotency key conflict, and it has its own code so a caller tells it from every other `409`. The row holds a SHA-256 of the request (`request_hash`), never the body.
   * **A retry sends the same body.** JSON is compared byte for byte, so a client that keeps a write to send later (#1933) stores the serialized body and sends that string, and does not build it again. When it was written on the device goes in the `Written-At` header (`internal/devicetime`), so it changes nothing about the request. A form (`multipart/form-data`) is compared by its fields, file names and file contents, because a browser gives the same form a new boundary each time it sends it. No header is compared.
   * A body over the limit (`apierr.MaxRequestBodyBytes`, 1 MiB, or for a form `apierr.MaxFormBodyBytes`, 10 MiB and 64 KiB, which the Message handler reads too), or one that cannot be read, goes to the handler for its own refusal and is not stored. Under a key that is already used it is refused with the same `409`.
   * **Requests with one key run one at a time** ([#4198](https://github.com/markgoho/doula-cloud/issues/4198)). Before it reads the stored answer, a request claims its key with a transaction-scoped advisory lock (`idempotency.claim`), so a duplicate that arrives while the first is still running waits for it and replays its answer. If the first ended with a 5xx, or died, nothing was stored and the duplicate does the act itself.
   * The wait is at most 3 seconds, because a waiting request holds one of the instance's few database connections. Past that the duplicate is refused with `409 IDEMPOTENCY_KEY_IN_FLIGHT` and `Retry-After`, and nothing runs. The caller sends the same request with the **same** key again; a new key would do the act twice.
   * The claim ends with the request's transaction, whether by commit, rollback or a lost connection, so a key cannot stay claimed and nothing has to expire it. It is a lock and not a row inserted before the handler, because that row's foreign key would hold a share lock on the Practice for the whole request and stall every act that locks the Practice, such as spending a Credit.
   * A row stored before #4179 has no hash, so it matches no request and is refused until its 48 hours pass.
3. **Storage & Scope**: Store idempotency keys scoped to the caller with an appropriate TTL (typically 24–48 hours). A Staff member's key is scoped by `PracticeID` and `StaffMemberID` (`idempotency.Wrap`, inside `staffauth.Middleware`). A Client's key on the portal is scoped by `ClientID` and that Client's own `PracticeID` (`idempotency.WrapClient`, inside `clientauth.Middleware`, #1924). One `idempotency_keys` table holds both: exactly one of `staff_id` and `client_id` is set, and its RLS policy gives each population a branch of its own. A key's row lives 48 hours (`idempotency.ttl`): past that, a request with the same key reads it as not found and runs again, and `idempotency.Sweeper` deletes it on the outbox drain's next tick, every five minutes (`sweep_expired_idempotency_keys`, #1987). A Client's Erasure deletes her rows before then, in its own transaction: every row under her `client_id` or a record merged into hers, and every Staff row at her Practice, because a Staff row names no Client and its body can hold anyone's data (`erase_client_idempotency_keys`; the `erased` activity row counts them as `idempotencyKeys`).
4. **Naturally Idempotent Methods**: `GET`, `PUT` (full replacement), and `DELETE /{id}` are inherently idempotent by convention and do not require idempotency keys.
5. **Every mutating route declares its stance**: a Staff write under `/api/practices/{practiceId}` registers through `idempotency.Router`'s `Replayable` or `Exempt`, and a portal write under `/api/portal` through `PortalReplayable` or `PortalExempt`. An exemption names its reason at the route (a single-use token, an upsert, a pre-session call with no caller to key on). `api/idempotency_guardrail_test.go` fails the build on a write that declares neither.
6. **The client seam sends the key**: `apiFetch` in `app/src/lib/api.ts` (which `apiFetchWithSession` calls) gives every `POST` an `Idempotency-Key`, through `app/src/lib/idempotencyKey.ts`, so no call site writes its own. A key is made once per submit: the same `POST` to the same path with the same body reuses its key while the last attempt failed (a dropped connection or a 5xx), so "Try again" after a dropped connection replays the first result rather than repeating the act; any other response below 500 settles the submit, and the next one gets a new key. The exception is a `409` with `Retry-After` (`IDEMPOTENCY_KEY_IN_FLIGHT`): the first attempt is still running, so the key is kept. A caller that already made a key, such as a write queued on the device to send when the signal returns (#1933), sets the `Idempotency-Key` header itself with `newIdempotencyKey()`, stores it with the write, and sends the same key on every replay; the seam leaves a key it was given untouched. The few calls that use a plain `fetch` instead (the sign-in and signup bootstraps, an invitation's acceptance, a magic link, a password reset, a second factor's enrollment) reach routes that take no key: each spends a single-use token or runs before there is a session to key on.

```go
// Handler pattern for idempotent operations
func CreateVisitHandler(service VisitService) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        idempotencyKey := r.Header.Get("Idempotency-Key")
        // Check cache / transactionally insert idempotency record
        // ...
    }
}
```

### Ops acts (`doula-ops`, ADR-0062)

`doula-ops`, the Platform operator's service in `api/cmd/ops`, follows its own rule, not `idempotency.Wrap`'s:

1. **The key is required on every ops act.** A `POST` that changes state (a refund, a founding grant, a signup allowlist address, the signup gate's opening, a legal publication, a second-factor reset) is refused with 400 without an `Idempotency-Key`. One helper reads it, `requestKeyOf`, with one message, "Send an Idempotency-Key header with the *act*." Sign-in, sign-out, the step-up and the asking for a passkey challenge take no key: a repeated stamp is the same stamp, and each refusal is its own try.
2. **The replay comes from `operator_acts`, which is kept forever.** Each act writes its row through `recordAct` with the key in `details.requestKey`. A retry under the same key finds that row and answers what the first request did, writing nothing. There is no TTL and no sweep: the table is append-only and a row is the act's audit record, so a key is never forgotten.
3. **A replay needs no new code.** On the four acts behind a step-up (refund, signup gate, legal publication, second-factor reset), `requireStepUp` admits a request whose key this operator already acted under even when the session holds no unspent step-up, and `spendUnlessReplay` leaves any stamp the session does hold unspent. A retry after a lost response returns the original answer without spending a code or asking for one.
4. **The client seam sends the key.** `ops/src/lib/act.ts`'s `postAct` is the only place the header is set, and `actKey()` the only place a key is made. A check page takes one key per visit and sends it with every press, so a resubmit replays.

---

## 4. Cursor-Based Pagination for Scalable Collections

`OFFSET / LIMIT` pagination suffers from quadratic performance degradation on large tables and skips/duplicates records when items are concurrently inserted or deleted.

### Rules
1. **Default to Cursor Pagination**: For any unbounded or growing dataset (`Messages`, `Visits`, `Invoices`, `Clients`), use cursor-based pagination using indexed columns (e.g. `(created_at, id)` or sequential IDs).
2. **Consistent Response Envelope**: Wrap paginated list responses in a standard envelope providing `items`, `nextCursor`, and `hasMore`.

```go
type PaginatedResponse[T any] struct {
    Items      []T     `json:"items"`
    NextCursor *string `json:"nextCursor,omitempty"`
    HasMore    bool    `json:"hasMore"`
}
```

3. **Efficient Database Querying**:
```sql
-- Query by cursor comparison rather than OFFSET
SELECT id, practice_id, client_id, scheduled_at, created_at
FROM visits
WHERE practice_id = $1 AND (created_at, id) < ($2, $3)
ORDER BY created_at DESC, id DESC
LIMIT $4;
```

### A cursor that can hold a person's data

A cursor is encoded, not encrypted: anyone can decode it. A URL is written to the request log, so a cursor may be in one only when it holds nothing about a person (#4011).

1. **A cursor of when a row was written and its id may be in the query string** of the GET.
2. **A cursor whose sort key is a name, a due date, the day of a Visit or anything else about a person goes in the body of a POST** to the same path under `/list`. The GET answers the first page and refuses any cursor with a 400 `CURSOR_IN_URL` (`pagecursor.RefuseInURL`), in every order, so the app has one way to ask for a later page. The lists are Clients, Contracts, the Schedule, the Visits waiting for a new Doula, an Engagement's Visits, the Client's own Visits and the Practice's Invoices, whose payment due day can be the due date of a birth (#4122).
3. **The POST is a read.** It is mounted exempt from `Idempotency-Key`, writes nothing and attaches no one. Where it takes nothing but the cursor, its body is `pagecursor.ListRequest`.
4. **A new cursor-paged list in `doula-api` is named in `api/cursor_guardrail_test.go`** with what its cursor holds, or the build fails. Its own test decodes the cursor of a full page in every order, with `api/internal/pagecursortest`.

### A credential is not in a URL

The request log keeps a URL's path and query, and the page that made the request (#4012).

1. **A token, a code, a secret or a push endpoint goes in a request body**, never in a path or a query string. A read that needs one is a POST.
2. **An emailed link carries its token in the fragment** (`/verify-email#token=...`), which a browser does not send to a server. The page reads it with `openEmailedLink` (`app/src/lib/emailedLink.svelte.ts`), takes it off the address bar and sends it in a body. The tab keeps a copy for a reload, and the page drops it once the token is spent or the BFF refuses the link for good (#4169).
3. **`api/credential_url_guardrail_test.go` and `app/src/lib/emailedLink.usage.spec.ts` fail the build** on a new one. An exception is named there with its reason.

### Ordering

A list a reader can reorder (#2869) takes the order as a query parameter and keeps the cursor honest about it.

1. **`?order=`** names the order. The empty value, or no parameter, is the list's own default, and a list says in its handler which order that is.
2. **An unknown `order` is a 400**, never a silent fallback to the default: a link with a typo should fail, not show a different order than it names.
3. **The cursor is bound to its order.** `pagecursor.EncodeKeyed` mints base64url JSON `{o, k[], id}`: the order name, the sort key values of the row the page ends on, and that row's id. `pagecursor.DecodeKeyed` takes the request's order, and a cursor minted for another order is a 400 "invalid cursor".
4. **Ties break by `id`**, in the direction of the order, so a page boundary never skips or repeats rows that share a sort key. The cursor comparison is `>` for an ascending key and `<` for a descending one, over the whole `(key, id)` tuple.
5. **The total does not depend on the order.** A count over the same rows reads the same filter whichever order is asked for.

The Visits waiting for a new Doula (`GET /api/practices/{id}/visits/waiting`, Owner and Admin only, #2874) count dated and undated Visits Practice-wide and list the Engagements holding undated ones, by Client name, cursor-paged through `POST .../visits/waiting/list`.

The work with no Doula (`GET /api/practices/{id}/no-doula-yet`, Owner and Admin only) is newest first, then by Client name, cursor-paged through `POST .../no-doula-yet/list`. The Practice-wide Invoices break a tie by reference. **A list whose sort key can repeat breaks the tie with something a person can read before it falls to the id** (#4661): ids are random, so two copies of the same records order by id differently.

The Schedule (`GET /api/practices/{id}/visits`) is the first list on it: empty is soonest first, `latest` is `ORDER BY v.scheduled_at DESC, v.id DESC`. It also takes `limit` (#3510), the page size, a whole number from 1 to 100 with 30 as the default, on the GET and in the body of `POST .../visits/list`; anything else is a 400. The month calendar reads a whole month by following the cursor with `limit=100`, so a Practice of fourteen Doulas is a few requests rather than a dozen; the date window still bounds the read and the cursor is the same.

The Invoices list (`GET /api/practices/{id}/invoices`, and the `order` field of the `POST .../invoices/list` body) is the second. Its views are `all`, `unpaid`, `overdue` (`?unpaid=true`, `?overdue=true` on the GET) and three that split the book with no Invoice in two: `owed` (open and not overdue, so an open Invoice with a payment on its way is Owed), `paid` and `closed` (void or written off). `overdue`, `owed`, `paid` and `closed` together are the whole book, which is how the Invoices screen draws its groups across pages: it reads one view after another, each in its own order, so a later page never drops a row into a group already drawn. A search in the body matches the reference or the Client's name anywhere in it, and an Invoice of exactly the sum it reads as (`750`, `$750`, `1,000`, `1000.50`). Empty is the view's own order: sent newest first on the whole book, Paid and Closed, payment due earliest first on Unpaid, Overdue and Owed. The others are `sent-newest`, `sent-oldest`, `due-earliest`, `due-latest`, `amount-largest` and `amount-smallest`. Its cursor is bound to the view and the order as the request named them, so a cursor from another view or order is a 400. A later page is the POST's only (#4122): an Invoice can fall due at a week of pregnancy, and week 40 is the Client's due date. `doula` (a Staff id) and `mine=true` (#3763), on the GET, in the list body and in the export's, narrow the rows and every total to the care that Doula, or the reader, holds; once care has completed, that is who held it then. A malformed `doula` is a 400, and an id that is no Doula of this Practice matches nothing. Sent, payment due and amount are NOT NULL, so no order has a rule for where a missing value sorts.

The Clients list (`GET /api/practices/{id}/clients`, and the `order` in the body of `POST …/clients/list`) is on it too: empty is grouped by where care stands (#3509), and the group is the order's major key, so a page never splits a group: ended pregnancies come first, then unended births soonest due first, undated births, other open care, Clients with a pending Request, Clients with no work, and Clients whose care has ended last. Each row carries `careGroup` (`onCall` when the due date falls within the Practice's on-call window or has passed, `dueLater`, `ongoing` (which holds a birth with no due date), `notYet`, `past`), `attention` (the one thing most needing someone, in priority gap, no-doula, reply, request, overdue, unsigned; `overdue` is never sent to a contractor Doula; `no-doula` is an Engagement not completed with no Doula on it and no open Offer, the rule `GET …/no-doula-yet` lists by, #4413) and `nextVisitAt`. The default is current care (an open Engagement or a pending Request); `all=true` is everyone including past, and `care` names one part of everyone: `inCare` (an open Engagement), `notYet` (no open Engagement, and either a pending Request or no Engagement of any status) or `past` (care that ended, by name). `owes` and `unsigned` (an open Engagement whose Contract is drafted or sent and not signed, or one past Intake with none) narrow whichever of those lists is chosen (past Clients who owe are `care=past&owes=true`). The first page also carries `careCounts` (`onCall`, `dueLater`, `ongoing`, `notYet`, `past`), how many Clients the narrowing matches in each group whatever `care` was asked for, so a screen can say what each choice holds before it is pressed. `order` is still accepted; `name` and `name-desc` sort by her lower-cased full name; `owed` sorts by what she owes in all (#2874: the sum of her open Invoices with no payment on its way, which each row also carries as `owedCents` with `owedInvoiceCount`), most first, then the default key. `owed` from a contractor Doula is a 400, since she sees no money.

The Clients list also narrows to a due month (#2871): `due=2027-03`, or `dueFrom` and `dueTo` (YYYY-MM-DD, inclusive), on the GET and in the POST body. A Client is in when one of her open Engagements has a `due_date` in the range, a date with no zone, so no conversion. It composes with every other filter, `mine`, the Doula and the order, and `clientCount` follows it. A malformed value, `due` beside `dueFrom` or `dueTo`, one of `dueFrom` and `dueTo` without the other, and `dueTo` before `dueFrom` are each a 400 with `details` keyed by the field.

The on-call roster (`GET /api/practices/{id}/on-call`, #2748) is a list a reader can reorder that is not paged, and says why in `roster.go`: it is every live birth in a range capped at 92 days, and its flags and Doula totals are over that whole range, so a page of it would be a wrong answer, not a slower one. Its `order` follows rules 1 and 2 above and has no cursor: empty is births that include tonight first, a birth that nobody holds tonight ahead of the others, then due date ascending (a birth with none last), then Client name, then id; `cover` puts the births that need cover first, then the same order. `staffId` and `cover=needed` narrow the rows after the flags are computed, so no flag moves when a list is narrowed, and an unknown `order` or `cover` is a 400 with `details` keyed by the parameter, as is a `from` before the Practice's today.

---

## 5. Keep Default Payloads Lean (Use `?include=`)

Default endpoints should be fast, minimal, and avoid heavy joins or expensive sub-queries.

### Rules
1. **Lightweight Defaults**: Return the core resource without unconditionally fetching nested collections or heavy external calculations.
2. **Selective Inclusion via `?include=`**: Allow callers to opt-in to related resources using query parameters rather than forcing a GraphQL layer or returning bloated payloads:
   * Example: `GET /api/practices/{practiceId}/engagements/{id}?include=visits,carePlan`
3. **Parse and Fetch Selectively**: In handlers/services, inspect requested includes and execute additional queries only when explicitly requested.

---

## 6. Defensive Rate Limiting & Safety Controls

APIs run at code speed, not human click speed. Protect the backend against unthrottled polling loops and runaway scripts.

### Rules
1. **Standard Rate Limit Headers**: When rate limiting is enforced, always supply informational headers:
   * `RateLimit-Limit`: Total allowed requests in the time window.
   * `RateLimit-Remaining`: Remaining quota in the current window.
   * `Retry-After`: Seconds to wait before retrying when `429 Too Many Requests` or `409 IDEMPOTENCY_KEY_IN_FLIGHT` is returned.
2. **Stricter Limits on Heavy Endpoints**: Apply tighter rate limits on operations that trigger expensive database queries, PDF generation, or third-party API calls (e.g. Stripe, e-signatures).
3. **Tenant-Level Isolation & Killswitches**: Provide the ability to rate limit or disable access at the `Practice` or `Staff` level to isolate noisy neighbors.

### What's built (#602)

`api/internal/ratelimit` is the one seam every limited handler wraps in, the same decorator shape as `idempotency.Wrap`: `ratelimit.Wrap(db, endpoint, rules)(handler)`. Counters live in Postgres (`rate_limit_buckets`, migration `00060`), not process memory — Cloud Run runs more than one instance, so an in-process counter would not actually limit anything (ADR-0004 made the same call for sessions and idempotency keys). A `Rule` is one dimension: a name, how to read its key off the request, a cap, and a window; an endpoint combines more than one so that evading any single dimension still runs into another. A refused request gets `429`, the headers above, and section 7's structured error body; the refusal is also appended to `rate_limit_refusals` (migration `00060`) so repeated refusals against one address can be seen after the fact. That table is not an `activity` row (ADR-0022) — every endpoint below runs before any Practice exists or is known, and `activity.practice_id` is `NOT NULL` — the same shape ADR-0022 itself names for `staff_work_state_events` (00043): where `activity` cannot hold the fact, the record lives on the table that owns it.

**A limit on the whole site** is `ratelimit.SiteRule` ([#4571](https://github.com/markgoho/doula-cloud/issues/4571)): its key is the same for every request, so requests from different addresses count together. It bounds what an endpoint can cost in all. One caller could spend it for everyone, so each caller's own limit goes in front of it: a request refused there never reaches the site's count.

**The refusal names the limit that was reached** in `reason`, a field for the caller's code and never for a person: `{"code": "RATE_LIMITED", "message": "...", "reason": "ip"}`. It is the rule's dimension (`ip`, `token`, `email`, `site`) unless the endpoint gives the rule a name with `WithReason`, which it does when a caller has to tell two limits on one dimension apart. Two such limits, an hour's and a day's on one address, are two `Wrap`s with two endpoint names, because the counter's row is the endpoint, the dimension and the key, and not the window.

Every public unauthenticated endpoint that existed when this landed, and its disposition:

| Route | Rules | Reason |
| :--- | :--- | :--- |
| `POST /api/session` (login) | Bearer-token digest 30/hr, IP 100/hr | Fires on every sign-in, well above the once-per-person endpoints below; a cached Identity Platform ID token is legitimately reused for close to an hour. |
| `POST /api/staff/signup` | Bearer-token digest 5/hr, IP 50/hr | Once-per-person bootstrap event (`authn.BeginBootstrap`). Values are generous rather than tight — nothing has ever limited this endpoint before, so any finite cap is a real improvement — and sized above a 14-doula agency's onboarding burst from one connection. The Playwright e2e suite is outside that sizing: one pass makes more than 50 signups from its one address, so the e2e stack multiplies every per-address cap by `E2E_ADDRESS_RATE_LIMIT_SCALE` (#1858, behind `api/internal/stackswitch`'s gate, never set on Cloud Run), and a *repeated* batch that spends even that has the harness clear its own counters. Nothing about this sizing changed for either — see `docs/testing/e2e.md`, "Confirming a flake fixed". |
| `POST /api/staff/accept-invite` | Bearer-token digest 5/hr, IP 50/hr | Same bootstrap shape as signup. |
| `POST /api/staff/accept-invite/lookup` | `inviteToken` digest 30/hr, IP 100/hr | #2238. Pre-account and read-only: the accept screen reads its own Invitation on every load, so the per-token cap is looser than a spend's. The token is the whole credential; it answers with the Practice, the invited address, the roles and employment type, and whether that address already has an account. |
| `POST /api/portal/accept-invite` | `inviteToken` digest 10/hr, IP 50/hr | #617: a Client has no Identity Platform account to bootstrap through any more, so this reads no Bearer token either -- the invitation's own token is the whole credential, the same shape as the two token-spend rows below. |
| `POST /api/portal/magic-link/request` | `email` 5/hr, IP 20/hr | #617, ADR-0026: public, keyed on the posted address (`ratelimit.JSONFieldRule`) -- the sizing #166/#170 reserved below, now built. Same shape as `password-reset/request`. |
| `POST /api/portal/magic-link` | `token` digest 10/hr, IP 50/hr | #617. Pre-account, spends a mailed link; same shape as `verify-email`/`password-reset`'s own spend endpoints. |
| `POST /api/portal/sign-in-address/request` | session 5/hr, `email` 5/hr, IP 20/hr | #619, ADR-0026: three dimensions rather than two. It is gated by a live portal session already (`SessionCookieRule`, like `verify-email/request`), *and* it is the one endpoint in the product that mails an address the caller chose rather than one the product already holds -- so `JSONFieldRule` bounds a caller using it to mail somebody else's inbox, and `IPRule` bounds volume across many addresses. |
| `POST /api/portal/sign-in-address` | `token` digest 10/hr, IP 50/hr | #619. Session-free by design -- the confirmation link is read in the new mailbox, possibly on a device that has never signed in -- so the same `tokenSpendRules` every other mailed-link spend uses. |
| `POST /api/portal/engagements/{engagementId}/visit-request` | session 10/hr, `engagementId` 10/hr, IP 50/hr | #3685, ADR-0079. A signed-in Client's ask queues mail to the Doulas, so asking, canceling and asking again must not become a stream of it. The three dimensions bound one Client, one Engagement from any session, and volume across many; a Client who asks, thinks better of it and asks again stays well under all three. Counted through `ratelimit.Enforce` on the request's own transaction, because `clientauth.Middleware` already holds the request's one pool connection and `Wrap` would ask for a second. |
| `GET /api/practices/{practiceId}/device-copy/records` | session 30/hr | #1931, ADR-0059. Signed in, and the heaviest read a Doula makes: every record of up to 30 Engagements in one answer. The app asks once in 15 minutes, so the cap only stops a loop. Counted through `ratelimit.Enforce` on the request's own transaction. |
| `POST /api/offers/{offerId}/lookup` | `offerId` 30/hr, IP 50/hr | Pre-account, token+code authenticated (#230); carries no Bearer token or email to key on before its own check runs, so the Offer being probed is the natural "subject" dimension. Brute force is bounded permanently by the per-Offer code-guess cap (`maxAccessCodeAttempts`, `00041`), not by this rule, which counts every request against the Offer rather than only the wrong guesses. #846 sized the two apart for exactly that reason: at 10 they matched, and a full guess exhaustion left no budget for the read that follows a re-issue. 30 clears a full exhaustion (10), the re-issued read (1), and the ordinary re-reads of a page someone was mailed a link to; what it bounds is request volume — cost — against one Offer, alongside IP volume across many Offers. The two 429s this route can answer are told apart by their code, never their prose (section 7 rule 3): the limiter's is `RATE_LIMITED` and lapses with the window, while the exhausted guess counter is `OFFER_CODE_EXHAUSTED` and holds until the Practice sends the Offer again. |
| `POST /api/offers/{offerId}/decline` | `offerId` 30/hr, IP 50/hr | Same shape as the read above, on its own bucket: `bucketKey` namespaces by endpoint, so a decline never spends the read's budget. |
| `POST /api/staff/verify-email/request` | Session digest 10/hr, IP 50/hr | #613. Signed-in re-request; no Bearer token, only a `__session` cookie to key on (`ratelimit.SessionCookieRule`). |
| `POST /api/staff/verify-email` | `token` digest 10/hr, IP 50/hr | #613. Pre-account, spends a mailed link; keyed on the link's own token (`ratelimit.HashedJSONFieldRule`) since there is no Bearer token or session yet. |
| `POST /api/staff/password-reset/request` | `email` 5/hr, IP 20/hr | #613, same sizing #166 reserved below — public, keyed on the posted address (`ratelimit.JSONFieldRule`). |
| `POST /api/staff/password-reset` | `token` digest 10/hr, IP 50/hr | #613. Same shape as verify-email's spend endpoint. |
| `POST /api/staff/mfa-recovery/spend` | `email` digest 10/hr, IP 50/hr | #615. Public, pre-account — a locked-out person cannot sign in first (Identity Platform challenges for the second factor on every sign-in once one exists). Keyed on the posted address rather than the code itself: #615's AC asks explicitly for a per-account limit on failed attempts, not only per IP, because the issued code is 8 decimal digits (`authtoken.MintCode`) read aloud over a phone call — brute-forceable across the full `10^8` keyspace without this, unlike the 128-bit link tokens `token` digest keys elsewhere in this table. |
| `POST /api/staff/mfa-recovery/saved-codes/rotate` | Session digest 10/hr, IP 50/hr | #615. Signed-in self-service re-request, same shape as `verify-email/request`: revokes and re-mints a sole Owner's whole saved-code set, so it gets the same self-inflicted-spam guard that pure state reads (`PUT /api/staff/work-state`) do not need. |
| `POST /api/staff/mfa` | Bearer-token digest 30/hr, IP 100/hr | #606. Finishes a TOTP enrollment by exchanging a just-enrolled ID token for a session -- same shape and same limits as `POST /api/session`, because it is an ordinary sign-in path (the enrollment flow's own re-sign-in) rather than a once-per-person bootstrap event. |
| `DELETE /api/staff/mfa` | Session digest 10/hr, IP 50/hr | #606. Signed-in voluntary removal of her own factor, guarded by `RequireRecentAuth`'s step-up rather than by a tight limit -- same shape as `verify-email/request`, a low-risk self-service action already gated by a live session. |
| `DELETE /api/staff/account` | Session digest 10/hr, IP 50/hr | #892 (ADR-0033). Deleting her own login. Same sizing as the two rows above, and for a stronger version of the same reason: it is gated by a live session and by `RequireConfirmed`, and it can only ever succeed once — the session it was authorized by is deleted by the act itself. The limit is there for the refusal path, where a sole Owner can retry a 409 as often as she likes. |
| `POST /api/session/passkey-challenges` (doula-ops) | IP 120/hr | #2426. The one write ops takes from a caller with no session: each is a row that lives five minutes. A sign-in and every confirmed act ask for one each. |
| `POST /api/public/questions` | IP 10/hr, IP 30/day, site 300/day | #4575. A stranger asks a question on the marketing site and two paid models read it. The three are three `Wrap`s in that order, named `hour`, `day` and `site` in `reason`, so one address over its own limit uses none of the site's 300. They hold in the BFF, because Cloud Run's own address and a request with no `Origin` both reach it. Behind them sit eight questions at once per instance, and two stops on money read from `qa_spend_days`: $2 a UTC day and $45 in all. |
| `POST /api/assistant/token` | IP 3000/hr | #4636, ADR-0086. An assistant trades a code or a refresh token. Every Practice's assistant calls from its maker's own few addresses, so the cap is per maker, not per person. |
| `POST /api/assistant` | connection 600/hr | #4636, ADR-0086. One person's connected assistant. Counted through `ratelimit.Enforce` on the request's own transaction. |

Deliberately not limited:

- `GET /api/hello` — a liveness/readiness probe with no side effect and no cost, curled in a loop by CI's own smoke tests and by Cloud Run's health check. Limiting it would break exactly the callers it exists for.
- `GET /api/legal/coming` — the versions of the Terms of Service and the Privacy Policy that have not started, which the signup form names (#1824, ADR-0053). It reads no input, no credential and no database: it walks the few entries of `api/internal/legal`'s history at the server's instant, and says only what `/terms` and `/privacy` already print. There is nothing for a repeat to spend or to learn.
- `DELETE /api/session` — only ever clears a cookie the caller already holds (or no-ops if there is none); no credential is checked, so there is nothing for an attacker to gain by repeating it.
- `GET /api/session` — says whose session the browser holds, a Staff member's, a Client's or nobody's, and answers 200 for each (#4291). A signed-out screen asks this one; a signed-in screen reads its own population's session below, where no session is a `401`. The cookie is its only input, so there is nothing for a repeat to spend.
- `GET /api/staff/session`, `PUT /api/staff/work-state`, `PUT /api/staff/email`, `GET /api/portal/session`, and every route behind `staffauth.Middleware` / `clientauth.Middleware` except the ones below — gated by `authn.Begin`'s own `__session` cookie check. A missing or invalid session is a `401` at that gate; there is no bootstrap-style window here for an attacker to spend.
- **Limited although it sits behind `clientauth.Middleware`:** `GET /api/portal/engagements/{engagementId}/invoices/{invoiceId}/payment` (#1020), session 30/hr, `invoiceId` 30/hr, IP 100/hr. Every call is a live Stripe retrieve and returns a payment credential, which is the "heavy endpoint" rule above; a signed-in Client opening one Invoice page a few times finds her card well inside it, and a script does not.
- **Limited although it sits behind `clientauth.Middleware`:** `GET /api/portal/engagements/{engagementId}/invoices/{invoiceId}/receipt` (#3981), session 30/hr, `invoiceId` 30/hr, IP 100/hr. Every call renders a PDF and writes an Activity entry, which is the "heavy endpoint" rule above.
- **Limited although it sits behind `staffauth.Middleware`:** `POST /api/practices/{practiceId}/invoices/export` (#2871), session 30/hr; the response carries `Invoice-Count`, the rows in the file, so the screen can say how many it handed over. Every call reads every Invoice the request's view, search and period match, which is the "heavy endpoint" rule above; a Staff member downloading a few views of the book finds it well inside the cap, and a script does not.
- `POST /api/internal/**` and `POST /api/stripe/**` / `POST /api/mailgun/webhook` — authenticated by a Google-signed OIDC ID token from an allowlisted service account ([ADR-0037](adr/0037-the-internal-boundary-is-a-caller-identity-not-a-shared-secret.md); `X-Internal-Secret` is the local and end-to-end fallback only) or a signature over the request body, not a session, and called only by Cloud Scheduler, Cloud Tasks, or the vendor itself.

---

## 7. Predictable Error Responses

Avoid ad-hoc error formats. Maintain a consistent JSON error schema across all endpoints.

### Rules
1. **Uniform Error Structure**:
```go
type APIError struct {
    Code    Code              `json:"code"`              // Machine-readable code, from apierr's enumeration: "NOT_FOUND", "INVALID_ARGUMENT", "UNAUTHORIZED"
    Message string            `json:"message"`           // Human-readable summary
    Details map[string]string `json:"details,omitempty"` // Field-level validation errors
    Reason  string            `json:"reason,omitempty"`  // Which limit a 429 reached (section 6), for a program
}
```
2. **Standard Status Code Usage**:
   * `400 Bad Request` / `422 Unprocessable Entity`: Request body or parameter validation failure.
   * `401 Unauthorized`: Missing or invalid authentication token.
   * `403 Forbidden`: Authenticated user lacks permission for the practice/resource.
   * `404 Not Found`: Target resource does not exist (or caller lacks permission to know it exists).
   * `409 Conflict`: Resource state conflict or duplicate idempotency key conflict.
   * `410 Gone`: The caller once reached the resource and no longer does. One use today: `ATTACHMENT_ENDED` on the Engagement detail read, for a Doula whose own granted Attachment on it has ended ([#2270](https://github.com/markgoho/doula-cloud/issues/2270)). The message says when the work ended and nothing else about the Engagement; anyone who was never on it still gets the plain `404`.
   * `429 Too Many Requests`: Rate limit reached.
   * `500 Internal Server Error`: Unhandled server or database error (log details internally, do not leak raw stack traces to caller).
   * A record that is not created yet is still `404`, and a screen does not ask for it to find out ([#2591](https://github.com/markgoho/doula-cloud/issues/2591)): the browser logs every failed response as a console error, so a read whose `404` is expected would bury a real failure. The read of the record's parent says whether it exists. The Engagement read carries `hasCarePlan`, `hasBirthPlan` and `hasContract` for the Plans and the Contract, as it carries `hasDoulaFees`, and the screen reads only what the flags name. Likewise a screen does not send a read its role is refused (`403`, [#2601](https://github.com/markgoho/doula-cloud/issues/2601)): that is a courtesy, and the BFF's seam is still the gate.
   * A signed-in caller whose identity resolves to no `staff` row gets `404 No account at a Practice matches this sign-in` on every pre-Practice `/api/staff/*` route, and `403` on a `/api/practices/{practiceId}/...` one (#1182): pre-Practice she asked about her own account and it does not exist, while behind a `{practiceId}` she asked about a Practice she has no standing at, which is the refusal beside it. `staffauth.requireSelf` owns the first, and its tests fail the build on a route in that family that answers anything else.
3. **A refusal that can be pressed through**: three sign-in endpoints — `POST /api/session`, `POST /api/portal/magic-link` and `POST /api/portal/accept-invite` — answer `409 SESSION_EVICTION_UNCONFIRMED` when the caller already holds a live session in the *other* population, because minting would end it (#610, ADR-0026). Nothing is written on that refusal; the same request repeated with `X-Confirmed: true` goes through and deletes the other session. The message names the population being left and nothing else about the session behind the cookie. A client tells this 409 apart by its code, never by its prose (#692) — its own code, not `FAILED_PRECONDITION`, which three unrelated 409s already carry.
4. **`details` is keyed by the request DTO's own JSON field name** (#488), so a client maps a key onto a control with no translation table. A 4xx a person can cause by filling in a form names the field at fault; where a refusal genuinely belongs to no field (an expired link, a rule about server state), `details` is absent and `message` carries it, which the app renders as an untargeted summary entry. A `details` value is read by a person, not by a program, so it follows the same GOV.UK error-message rules `app/src/lib/formErrors.ts` is gated on — say what to do, start with the field's own noun, and never write "please", "valid", "invalid" or "required" <!-- spelling:ignore: the rule has to name the words it forbids -->. `apierr`'s `TestDetailsWording` fails the build on one that does.

   **`message` is also read by a person** ([#1884](https://github.com/markgoho/doula-cloud/issues/1884)). This rule used to call `APIError.Message` "the summary a *caller* reads" and exempt it from the wording rules, but the app prints an untargeted refusal's `message` in an `ErrorSummary` word for word (`app/src/lib/formErrors.ts`'s `targetedErrors`), and a program tells refusals apart by `code`, never by the prose (rule 3). So `message` has one reader, the person at the screen, and there is one string, not a caller-facing one with a person-worded one beside it: a second field would change the wire shape and still leave every existing message to reword. A `message` is a sentence a person would say, in the Voice of [`docs/design/brief.md`](design/brief.md): it opens with a capital, says "you" to the reader, names anyone else by the domain noun and never by a third-person pronoun, and says what the reader can do where there is something to do ("This Contract is voided, so you cannot create an Invoice for it."). Two gates in `apierr/messagewording_test.go` hold it, over every message they can read (a literal, a same-package string constant, a `fmt.Sprintf` format, or the first part of a concatenation, passed to `apierr.WriteError`, `apierr.Write`, `apierr.WriteFieldError`, `apierr.FieldDetails` or `staffauth.EngagementReach`). `TestMessagesUseNoThirdPersonPronoun` fails the build on "she", "her" or another third-person pronoun, in a message or a `details` value. `TestMessagesOpenWithACapital` fails it on a message that opens in lowercase. A message built some other way (a helper function such as `contracts.Transition.Check`) is outside both gates and carries its own test beside the code that builds it. Where a refusal is about one field, the message and the `details` value are the same sentence, written once with `apierr.WriteFieldError`. What a machine cannot check, whether the sentence is one a person would say aloud, is checked in review.
5. **A refusal that carries data keeps the envelope.** The `409` a Client create or edit answers with when a possible duplicate stops it is `{code, message, conflict: {matches, ...}}`, the data in one defined `conflict` field (`client.CreateResponse`, `client.EditConflictResponse`), never merged into the top level. The same type is the plain refusal when `conflict` is absent, so a screen reads one shape and tells the two apart by `conflict` (#3817). A Client's signature on a Contract names the `contractId` and `version` the page showed; when either is not the current one, the `409` is `CONTRACT_CHANGED`, nothing is stored, and `conflict` is the Contract to read again (`contracts.ContractChangedResponse`, #4240). Voiding a Contract names the Invoices to void with it; when one of them was paid, voided or written off, or has a payment on its way, the `409` is `INVOICES_CHANGED`, nothing is voided, and `conflict` is each Invoice that changed and the Contract's open Invoices to choose from again (`contracts.InvoicesChangedResponse`, #4433). Taking the Doula role, the Membership or the invitation away from someone who holds an open Offer is `409 OFFER_STILL_OPEN`: nothing is changed, and `conflict.offers` is each Offer to withdraw first, with its Engagement (`staffauth.OpenOfferResponse`, #4124). Accepting an Offer without the Doula role is `409 DOULA_ROLE_REQUIRED`, which carries no data.
```jsonc
// POST /api/practices/{practiceId}/invitations, 409
{
  "code": "CONFLICT",
  "message": "That address already holds a membership at this Practice.",
  "details": { "email": "That address already holds a membership at this Practice" }
}
```
5. **One Writer**: `api/internal/apierr` is the only place this shape is written from. Every handler calls `apierr.Write` (or `apierr.WriteError` for the common status+message case) rather than `http.Error` or a package-local helper; a new endpoint that needs a `Code` not yet in `apierr.Code`'s enumerated set adds one there (#529). The success body has the same rule: every handler calls `apierr.WriteJSON(w, status, v)` rather than setting `Content-Type` and calling `json.NewEncoder(w).Encode` itself, and every request-body decode calls `apierr.DecodeJSON(w, r, &v)`, which wraps the body in `http.MaxBytesReader` at `apierr.MaxRequestBodyBytes` (1 MiB) before decoding (#842).
6. **A 403 says which kind of refusal it is** (#918). `403` on its own carries no cause, so a client that keys off the status alone can only assert one — and the app's error page asserted "your role does not have permission" for every 403 alike, including two that are not about a role. `apierr.ForbiddenCodes` is the closed set a 403 may carry, one entry per kind of thing the reader can do about it: `FORBIDDEN` for a role refusal (which `CodeForStatus` hands every 403 that names no more specific reason, so it is also the default), `PRACTICE_PENDING_DELETION` for a Practice-level condition that is nothing about the reader, `MFA_REQUIRED` for a step the reader can take and then try again, and `SECOND_FACTOR_REQUIRED` for the same step asked of one act rather than of the whole Practice (#1532: the archive, starting Practice deletion, erasing a Client, vouching for a Staff member, and turning on "require MFA for all staff"). A fifth kind of 403 adds a fifth code there and a fifth state on the app's error page, rather than another shade of the role-refusal wording. `apierr`'s `TestEveryForbiddenWriteCarriesARecordedCode` fails the build on a `Write` that pairs a literal 403 with a code outside the set; the app reads an absent or unrecognized code as the role refusal, so an older client meets today's wording rather than nothing.

---

## 8. Summary Checklist for Code Reviews & Agents

When adding or modifying an HTTP endpoint in `api/`:

| Check | Requirement |
| :--- | :--- |
| **Domain Terms** | Uses exact vocabulary from [`GLOSSARY.md`](../GLOSSARY.md) (e.g., `Engagement`, `Visit`, `Care Plan`). |
| **DTO Decoupling** | Handler accepts and returns dedicated DTO structs, not database models. |
| **JSON Tags** | All DTO struct fields have explicit `json:"camelCase"` tags. |
| **Contract Stability**| Edits to existing responses are purely additive (no deletions/renames). |
| **App Types** | A route a screen reads declares its body (`HandlerOf[T]`, `Respond[T]` or `Bind[T]`) and `app/src/lib/bff.generated.ts` is regenerated (ADR-0081). |
| **Idempotency** | Non-idempotent mutating `POST` actions accept `Idempotency-Key`. |
| **Pagination** | Lists use cursor pagination with a standard `PaginatedResponse[T]` envelope. |
| **Lean Payloads** | Expensive relations are opt-in via `?include=`. |
| **Errors** | Refusals go through `apierr.Write`/`apierr.WriteError`, never `http.Error` or a package-local helper. A 4xx a form can cause carries `details` keyed by the DTO's `json:` tag, worded for a person. `message` is worded for a person too: a sentence that opens with a capital, with no third-person pronoun. A 403 carries a code from `apierr.ForbiddenCodes`, so the reader is told which kind of refusal it is. |

## 9. Where a route is registered

`routes()` in `api/routes.go` builds the mux and hands it to `staffauth.GatedRouter`; no route file can reach the mux directly. It calls one function per file, and each file's doc comment says why its routes sit where they do:

| File | Function | What it mounts |
| :--- | :--- | :--- |
| `api/routes_session.go` | `registerSessionRoutes` | The health probe and every route that belongs to no Practice, through `staffauth.Mount`: sign-up, sign-in, invitation acceptance, the person-level Staff facts (work state, email, MFA), and `staffauth`'s own Practice-scoped routes. |
| `api/routes_practice.go` | `registerPracticeRoutes` | Everything under `/api/practices/{practiceId}/...`, as one `Mount(g, ir, ...)` call per feature package in `api/internal/`. A package whose record has a Client-side sibling also mounts that portal route from here. |
| `api/routes_portal.go` | `registerPortalRoutes` | The Client's own surface behind `clientauth`: her session lifecycle, her Engagement read, and her push preference. |
| `api/routes_internal.go` | `registerInternalRoutes` | Outboxes, the page verifier, and the operator endpoints, authenticated by caller identity (ADR-0037), not by a session. |
| `api/routes_webhook.go` | `registerWebhookRoutes` | Stripe and Mailgun webhooks, each verified by a signature over the body. |
| `api/routes_assistant.go` | `registerAssistantRoutes` | Connected AI assistants (ADR-0086): the OAuth sign-in and the MCP server, authenticated by an assistant's own token, and the Practice-scoped reads and writes Settings makes about them. |

### Writing a CSV: `csvsafe`

Every CSV the BFF writes goes through `csvsafe.NewWriter` (`api/internal/csvsafe`, #2894), never `encoding/csv` directly: the Practice export (`api/internal/export`), the Invoices export (#2871) and the Clients export (#2891) share it. Its `Write` prefixes a cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return with `'`, so text a Client or Staff member typed cannot run as a spreadsheet formula (OWASP "CSV Injection"). `Cell` guards one value for a caller that builds its own record.

Amount columns are not exempt as columns; a plain negative decimal (`-500`, `-5.00`) is exempt by value shape. A refund or credit in an amount column stays a number a spreadsheet can sum, and a cell like `-5+cmd` is still guarded, so no column can be forgotten and none can smuggle a formula. The archive's README says what the leading `'` means.

### Compression: `httpcompress`

`httpcompress.Middleware` (`api/internal/httpcompress`, #3742) is the outermost wrapper in both services' `routes()`, so a handler does nothing to be compressed. It sends brotli or gzip, by the request's `Accept-Encoding`, for a body of 1 KiB or more whose `Content-Type` is `application/json` or `application/problem+json`, and `Vary: Accept-Encoding` on every such response at any size. Everything else passes through untouched: another content type, a response with `Content-Disposition`, `Content-Encoding` or `Content-Range`, a `HEAD`, a request with `Range`, a 204 or 304, and a handler that flushes before 1 KiB. It is outside `idempotency.Wrap`, so a stored body is always plain and a replay is compressed for the request that asks.

A response that returns a secret must not also repeat text from the request: compressed together, the body's length can give the secret away (the BREACH attack). Return the secret in a body of its own.

### Adding a Staff route: the files to touch

1. **The handler and its `Mount`** in the feature package under `api/internal/<package>/`. Register a read with `g.Get(pattern, roles, h)`; an empty role list panics at startup, and `staffauth.AnyStaff` is the deliberate open declaration. Register a write under `/api/practices/...` with `ir.ReplayableGated` or `ir.ExemptGated` (the second takes the reason it is not replayable) and its role list; the forms without a role list need step 3. Pass `attaching=true` when the write is on an Engagement, so `staffauth.AttachingWrite` checks reach.
2. **A new feature package only:** add its `Mount` call to `registerPracticeRoutes` in `api/routes_practice.go`.
3. **A write with no mount-level role list:** add it, with its reason, to `roleFreeWriteRoutes` in `api/write_role_guardrail_test.go`.
4. **An Engagement-scoped write that is not attaching:** add it, with its reason, to `exemptEngagementWriteRoutes` in `api/write_gate_guardrail_test.go`.
5. **A route that belongs to no Practice** (registered in `mountSessionRoutes`, `api/internal/staffauth/mount.go`): classify it in `staffFamilyGroups` in `api/internal/staffauth/population_test.go`, and in either `selfResolvingRoutes` or `notSelfResolving` (with its reason) in `api/internal/staffauth/self_gate_test.go`. Both tests walk the route registry, so a route left out of these tables fails the build.
6. **A new internal route:** add it to `wantInternalRoutes` in `api/routes_internal_guardrail_test.go`.

### Writing the handler: `staffauth.Handler` and `clientauth.Handler`

A handler behind `staffauth.Middleware` is built with `staffauth.Handler(fn, opts...)`, which returns an `http.Handler` and so changes nothing about `Mount` or the tests. `fn` receives a `staffauth.Call`: `Tx`, `PracticeID`, `StaffID` (the actor an Activity entry names), `Reader`, and the ids its options declared. It never re-checks the tx; the adapter answers 500 once if Middleware did not run, and `call_test.go` covers it. Path ids and reach gates are options, applied in order, each writing its own 400 or 404: `EngagementID()` (parse only, sets `c.EngagementID`), `Engagement()` (and belongs to the Practice), `EngagementReach(notFound)` (and the Reader may reach it), `Client()` (parse and reach, sets `c.ClientID`), `PathID(label, wildcard)` for any other UUID, `PathValue(wildcard, validate, refusal)` for a wildcard that is not a UUID (an enum member), both read back with `c.ID(wildcard)`, and the role gates `Owner()` and `NotAmbientContractor()`. A Client-portal handler behind `clientauth.Middleware` uses `clientauth.Handler(fn, opts...)` with its own `PathID`; its `clientauth.Call` already carries `Tx`, `ClientID`, `EngagementID` and `IdentityUID`.

A handler that answers with a body is built with `staffauth.HandlerOf(func(w apierr.Reply[T], r, c) {...})` (or `clientauth.HandlerOf`), and returns an `apierr.Endpoint[T]`, which is an `http.Handler` too. `w` is an `http.ResponseWriter` for every refusal helper and has one more method, `w.JSON(status, v)`, where `v` must be a `T`: sending another struct does not compile. A helper that writes the body takes `apierr.Reply[T]` in place of `http.ResponseWriter` for the same reason (`contracts.writeContract`, `claim.writeView`). A `T` the compiler cannot see, because the value reaches `apierr.WriteJSON` through an `http.ResponseWriter`, is checked as it is written: `WriteJSON` panics when its writer belongs to a route declared with other types, so the first test that reaches the line fails. Middleware that wraps the handler keeps the type with `Endpoint.Through(wrap)`, not by calling the wrapper on it.

`api/gate_guardrail_test.go` and `api/idempotency_guardrail_test.go` walk the registry with no table to edit: they fail a GET with no role declaration and a Practice write that did not go through `idempotency.Router`.
