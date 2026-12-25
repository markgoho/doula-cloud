# Log review

**Reviewed 2026-12-22** by an agent for [#3719](https://github.com/markgoho/doula-cloud/issues/3719), against trunk at `cd9e19806` plus that issue's own change. It is the evidence for R-9 in the [risk analysis](risk-analysis.md).

It answers three questions: what DoulaCloud's code writes to a log, what else reaches Cloud Logging, and how long it stays and who can read it.

## How each line was judged

PHI here is anything that ties a person to care: a Client's name, email address, phone number, address, date of birth or due date, a member ID or patient control number, message and note text, Visit notes, plan answers, claim contents, and any free text. An opaque id (a UUID, or a Stripe or Stedi id) names a row and not a person to anyone without the database, and a Staff member's identity is not PHI by itself. Both may be logged.

An error counts as whatever its text can hold, not as "an error". Three kinds held values:

- **An outbound request's error.** Go puts the request URL in it, and Mailgun's bounce list is addressed by email address. `api/internal/httperr` drops the URL.
- **An upstream's answer.** Mailgun's body and Stripe's whole JSON error were in the text. The Mailgun adapter keeps the status, and `api/internal/stripeapi` keeps the status, type, code, parameter name and request id. The Stedi adapter already did this.
- **A database error that quotes a value.** Postgres's message for a data exception (SQLSTATE class 22), and a failed conversion in `database/sql`, pgx, `strconv`, `time` or the JSON decoder, print the value. `pgerr.Loggable` withholds those and passes every other error through. The message of a constraint violation names the constraint only; the row is in its detail, which `Error()` leaves out.

## What the code writes

119 sites. "Fixed" means the change for #3719 fixed it. `api/` has no structured logger, no request-logging middleware and no `recover`. A panic in a handler is caught by `net/http`, which writes the panic's value and a stack trace; every `panic` in the code is listed here, and Go's own runtime panics hold types, lengths and indexes.

### `doula-api`, and `doula-ops` where it uses the package

| Site in `api/` | What it writes | Verdict |
| --- | --- | --- |
| `internal/apierr/reply.go`:130 | Go type names | No PHI |
| `internal/billing/creditprice.go`:137 | Ids and a database error, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/billing/webhook.go`:35 | A Payment or Stripe id and a Stripe error. stripe-go's error text was the whole JSON answer, with the payer's billing details and the client secret; `stripeapi` now gives the status, code and request id | Could carry PHI. Fixed |
| `internal/billing/webhook.go`:42 | Stripe event type and id, Stripe account, PaymentIntent and Refund ids, Invoice id, a status, or a fixed refusal | No PHI |
| `internal/claim/responses.go`:178, 253 | The clearinghouse transaction id. It also printed the patient control number the payer sent, an account number that may not be DoulaCloud's own | Could carry PHI. Fixed |
| `internal/clearinghouse/webhook.go`:91, 100 | Stedi event name and id, and the environment | No PHI |
| `internal/clearinghouse/webhook.go`:107, 139 | Stedi event name and id, and an error. The Stedi adapter's errors are fixed text and a status. The database half writes payer-supplied dates and amounts, so its error goes through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/clientauth/call.go`:32 | A route pattern or path parameter name, from source | No PHI |
| `internal/consultationrequest/handler.go`:94 | The SQLSTATE and nothing else | No PHI |
| `internal/export/export.go`:91, 102, 108, 113 | The file's name in the archive and an error from reading the Practice's records, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/export/export.go`:118 | A failed write to the browser | No PHI |
| `internal/idempotency/idempotency.go`:163 | Ids and a database error, through `pgerr.Loggable`. The stored response is a parameter of that statement | Could carry PHI. Fixed |
| `internal/idempotency/router.go`:153, 179, 209, 222 | A route pattern or path parameter name, from source | No PHI |
| `internal/mailsuppress/handlers.go`:120 | A failed Mailgun or database call. The Mailgun error held the request URL, which ends in the suppressed email address (a Client's or a Staff member's), and up to 4 KB of Mailgun's answer | Could carry PHI. Fixed |
| `internal/message/push.go`:52 | Ids and a database error, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/outbox/drain.go`:173 | The outbox's path and a worker's error, through `pgerr.Loggable`. A worker's error names row and Client ids, never an address | Could carry PHI. Fixed |
| `internal/outbox/outbox.go`:451 | The Go type of a value a handler panicked with, never the value, and a stack trace | No PHI |
| `internal/outbox/outbox.go`:460 | The outbox's table, the row's id, the attempt and the handler's error, through `pgerr.Loggable`. A refused email is recorded on the row and not logged | Could carry PHI. Fixed |
| `internal/pagecursor/keyed.go`:28 | Unreachable: encoding strings cannot fail | No PHI |
| `internal/payerenrollment/handlers.go`:231, 262, 351 | Ids and a database error, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/payerenrollment/handlers.go`:315 | A payer or task id and the Stedi adapter's error: fixed text and a status | No PHI |
| `internal/payerenrollment/handlers.go`:343, 465 | Practice, provider and enrollment ids | No PHI |
| `internal/payerenrollment/tasks.go`:400, 446 | A payer or task id and the Stedi adapter's error: fixed text and a status | No PHI |
| `internal/payerrates/payerrates.go`:172 | A failure to load data built into the binary (a time zone, the payer rates file) | No PHI |
| `internal/payments/client_pay.go`:157 | Fixed text | No PHI |
| `internal/payments/client_pay.go`:196, 215 | A Payment or Stripe id and a Stripe error. stripe-go's error text was the whole JSON answer, with the payer's billing details and the client secret; `stripeapi` now gives the status, code and request id | Could carry PHI. Fixed |
| `internal/payments/client_pay.go`:206 | Ids and a database error, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/payments/refund_payment.go`:284 | A Payment or Stripe id and a Stripe error. stripe-go's error text was the whole JSON answer, with the payer's billing details and the client secret; `stripeapi` now gives the status, code and request id | Could carry PHI. Fixed |
| `internal/payments/refund_webhook.go`:106, 140, 159 | Stripe event type and id, Stripe account, PaymentIntent and Refund ids, Invoice id, a status, or a fixed refusal | No PHI |
| `internal/payments/refund_webhook.go`:118 | Stripe event type and id, and a refusal or database error, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/payments/settle_without_card.go`:43, 55 | A Payment or Stripe id and a Stripe error. stripe-go's error text was the whole JSON answer, with the payer's billing details and the client secret; `stripeapi` now gives the status, code and request id | Could carry PHI. Fixed |
| `internal/payments/webhook.go`:129, 277, 408, 518, 638, 710, 765 | Stripe event type and id, Stripe account, PaymentIntent and Refund ids, Invoice id, a status, or a fixed refusal | No PHI |
| `internal/payments/webhook.go`:627 | A Payment or Stripe id and a Stripe error. stripe-go's error text was the whole JSON answer, with the payer's billing details and the client secret; `stripeapi` now gives the status, code and request id | Could carry PHI. Fixed |
| `internal/pdffont/pdffont.go`:140, 149 | A font built into the binary that does not parse | No PHI |
| `internal/pdffont/shape.go`:52 | A font built into the binary that does not parse | No PHI |
| `internal/push/recipient.go`:30 | A failure to encode a payload that holds an Engagement id only (ADR-0002) | No PHI |
| `internal/push/recipient.go`:41, 51, 59 | Ids and a database error, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/push/recipient.go`:66 | A failed push. The error held the push endpoint URL, which is a credential for that person's device | Could carry PHI. Fixed |
| `internal/question/handler.go`:185 | A database error on the Q&A's page, through `pgerr.Loggable` | No PHI |
| `internal/question/handler.go`:240 | The fixed name of why a question to the Q&A got no answer. Never its words | No PHI |
| `internal/question/source.go`:190 | A failure to read the site's own published file | No PHI |
| `internal/ratelimit/ratelimit.go`:147 | Ids and a database error, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/stackswitch/stackswitch.go`:136 | The simulated clock's offset; runs on the end-to-end stack only | No PHI |
| `internal/staffauth/attach.go`:91 | Ids and a database error, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/staffauth/call.go`:35 | A route pattern or path parameter name, from source | No PHI |
| `internal/staffauth/gate.go`:118, 146, 208, 221, 224 | A route pattern or path parameter name, from source | No PHI |
| `internal/staffauth/middleware.go`:337 | Ids and a database error, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `internal/staffauth/picture.go`:181 | A Staff picture's object path (ids) and a Cloud Storage error | No PHI |
| `internal/stripeapi/stripeapi.go`:72 | Method, path (Stripe ids), and the status, type, code, parameter name and request id of the error. Replaces stripe-go's own logger, which printed the whole error | Could carry PHI. Fixed |
| `internal/tasknudge/tasknudge.go`:123 | The outbox's type and a Cloud Tasks error. A task carries no payload | No PHI |
| `internal/webhookarrival/open.go`:45 | Stripe event id and the key mode | No PHI |
| `internal/webhookarrival/webhookarrival.go`:95 | Ids and a database error, through `pgerr.Loggable` | Could carry PHI. Fixed |
| `main.go`:154, 161, 170, 185, 197, 208, 216, 231, 481, 497, 510 | A startup failure, before any request: configuration names, a dial error. pgx removes the password from a DSN error | No PHI |
| `main.go`:507 | The port | No PHI |

### `doula-ops` only

| Site in `api/` | What it writes | Verdict |
| --- | --- | --- |
| `cmd/ops/check.go`:66, 70, 72 | An outbox's table name with a count or a time | No PHI |
| `cmd/ops/costs.go`:99 | A failed read of DoulaCloud's own costs: status, transport or parse error | No PHI |
| `cmd/ops/dates.go`:13 | A failure to load data built into the binary (a time zone, the payer rates file) | No PHI |
| `cmd/ops/legal.go`:137 | A price in cents and a Stripe error, through `stripeapi` | No PHI |
| `cmd/ops/main.go`:31, 37, 110 | A startup failure, before any request | No PHI |
| `cmd/ops/main.go`:33 | The port | No PHI |
| `cmd/ops/marginal.go`:129 | A failed read of DoulaCloud's own costs: status, transport or parse error | No PHI |
| `cmd/ops/secondfactor.go`:177 | An Identity Platform error about a Staff login, asked by its opaque UID | No PHI |
| `cmd/ops/system.go`:62, 67 | A Stripe error about the platform's own account, through `stripeapi` | No PHI |

### Commands and tools, which run in CI or on a workstation

| Site in `api/` | What it writes | Verdict |
| --- | --- | --- |
| `cmd/hostingedge/main.go`:69, 71 | A check of Google's published address ranges: IP ranges and usage text | No PHI |
| `cmd/migrate/main.go`:35, 78 | The result of the migrations. A failed data migration prints Postgres's message, without its detail | No PHI |
| `cmd/simclock/main.go`:52, 100, 110, 137 | A database role name, a duration, or a startup failure | No PHI |
| `cmd/answercheck/main.go`:57 | A startup failure of the answer check, and test questions from `docs/copy/qa-questions.md`. No Practice, no visitor | No PHI |
| `internal/testdb/setup.go`:84 | A test container that would not stop | No PHI |
| `tools/covcheck/main.go`:38, 43, 49, 57, 62, 66, 68 | Coverage and test sharding output: package names, file paths, line numbers | No PHI |
| `tools/testshard/main.go`:31, 35, 51 | Coverage and test sharding output: package names, file paths, line numbers | No PHI |

### What the libraries write

- **`net/http`'s server** writes to the same log: a failed connection, a header written twice, and a handler's panic with its stack and the caller's IP address. No URL, header or body.
- **stripe-go** had its own logger, which printed the whole error. `stripeapi` turns it off.
- **pgx** logs only through a tracer, and none is set.
- **gRPC and Google's client libraries** (Cloud Storage, Cloud Tasks, Identity Platform): gRPC writes its own connection errors to stderr and nothing below that level. The client libraries log requests only when `GOOGLE_SDK_GO_LOGGING_LEVEL` is set, and nothing in this repository sets it.
- **goose** prints migration file names and times, in CI.

### Repeating it

```sh
grep -rnE '^[^/]*\b(log\.(Print|Fatal|Panic|Output)\w*\(|slog\.\w+\(|os\.Std(err|out)|fmt\.Print|panic\(|println\(|recover\(\))' api --include='*.go' --exclude='*_test.go'
```

It prints one line per site, 119 at this review, and leaves out comments. Compare the result with the tables, and judge each new line by the section above. Nothing in the build finds PHI in a log line. `api/.golangci.yml` refuses two calls that would put a whole payload in one, `httputil.Dump*` and `stripe.NewClient`, and no more than that.

## What else reaches Cloud Logging

Read from the live project on 2026-12-22, by field name and shape, over the last 7 days (Postgres errors: 30 days).

| Log | What it holds | PHI |
| --- | --- | --- |
| Cloud Run request log, `doula-api` and `doula-ops` | Method, full URL with its query string, status, sizes, latency, the reader's IP address, user agent and referring page. No cookie, no other header and no body | **Yes, in one way**, and in two more until #4011 and #4012. See below |
| Load balancer request log | Nothing: no backend service turns logging on | No |
| Cloud Run stdout and stderr | The lines in the tables above. In 7 days: startup lines and two dropped Stedi events | No |
| Cloud SQL `postgres.log` | Checkpoints, vacuums, and for a failed statement its error, detail and text. Parameters are not logged (`log_parameter_max_length_on_error` is 0), so a statement from the API shows `$1`. A constraint violation's detail prints the row's values, and a data exception's message quotes the value it refused. `pgerr.Loggable` keeps that message out of the API's own lines, but Postgres writes it here itself. No detail line that quotes a row was there in the 30 days | **It can**, on the first violated constraint or refused value |
| Cloud Scheduler | Job names and the result of each run | No |
| Audit logs | Who called which Google API | No |

The request log carries:

1. **A Client's name or due date, inside a list cursor.** A cursor holds the last row's sort key as base64 JSON, which anyone can decode. The Clients list ordered by name puts the Client's name in it, and in its own order her due date and id; the Contracts list ordered by Client puts her name in it. The app sent the second page of both as a GET, so the cursor was in the URL. #1829 moved a typed name into a POST body for this reason, and the cursor was missed. **Closed by [#4011](https://github.com/markgoho/doula-cloud/issues/4011).** That issue read every cursor-paged list and found four more: the Visits waiting for a new Doula (the Client's name), and the Schedule, an Engagement's Visits and the Client's own Visits (the day of a Visit). All six now take a cursor only in the body of a POST to the same path under `/list`, and the GET refuses one with `CURSOR_IN_URL`. `api/cursor_guardrail_test.go` names every list whose cursor may stay in a URL and what it holds, and fails on a list that is not named. **[#4122](https://github.com/markgoho/doula-cloud/issues/4122) found a seventh**, the Practice's Invoices: in a payment due order its cursor holds the day payment is due, and an Invoice raised for a week of pregnancy is due a fixed number of weeks from the Client's due date (week 40 is that date). It now does as the six do. A request logged before that change keeps its cursor until the log's 30 days pass.
2. **Links that sign a person in or show an Offer.** Emailed links carried `?token=`, and since #3716 `doula-api` serves those pages, so the token was in its log. The Offer read carried the token and the six-digit code together, which show the Client's first initial, area and due date while the Offer is open. The other tokens are single use. Turning push alerts off sent the device's push endpoint. The log also held each of these a second time, as the referring page of the next request. **Closed by [#4012](https://github.com/markgoho/doula-cloud/issues/4012)**, which lists every such URL. An emailed link now carries its token after the `#`, which a browser sends to no server; the Offer read and turning push alerts off send theirs in a POST body; and the app and ops send `Referrer-Policy: no-referrer`, so no request names the page it came from (a font still names its stylesheet). `api/credential_url_guardrail_test.go` and `app/src/lib/emailedLink.usage.spec.ts` fail on a new one. One credential stays in a URL: Stripe adds a payment's client secret to the address a Client returns to, and the page takes it off as it opens. A request logged before these changes keeps its URL until the log's 30 days pass.
3. **A Client's IP address beside her Engagement's id**, on every portal request. It cannot be avoided in a request log. Cloud Logging is on Google's covered-products list, so it may be there; it is the reason the log is treated as ePHI.

The Staff email address in the ops staff lookup is also in a URL. It is not PHI.

## How long it stays, and who can read it

Read from the live project on 2026-12-22.

| Bucket | Retention | Holds |
| --- | --- | --- |
| `_Default` (global) | **30 days**, not locked | Everything in the table above except admin activity |
| `_Required` (global) | **400 days**, locked by Google | Admin activity and system event audit logs. No request, application or database log |

There is no other bucket, and no sink but the two Google makes, so no log is copied anywhere else.

| Reader | How |
| --- | --- |
| `markgoho@gmail.com` | `roles/owner`. The only person |
| `terraform-plan@` | `roles/viewer`, and `roles/iam.securityReviewer`, which adds the private audit logs. The founder can act as it, and so can **any GitHub Actions workflow in this repository**, on any branch: its workload identity grant names the repository and nothing narrower. The daily hosting edge check reads the request log this way |
| `850855848778@cloudservices` | `roles/editor`; Google's own agent |
| Cloud Build's two service accounts | Their Google-defined roles. Nothing in this repository starts a Cloud Build job |

`roles/firebase.managementServiceAgent`, held by two Google service agents, can change the project's IAM policy, so it could grant itself a read. No account holds a role whose purpose is logging, the `_AllLogs` view has no policy of its own, the project has no parent organization or folder, and neither `terraform-plan@` nor `firebase-adminsdk-rq3g0@` has a downloaded key.

**Data Access audit logs are not configured**: the project's policy has no `auditConfigs`. Google still writes some by itself, for IAM credentials and BigQuery. Nothing records who read a log. [#4013](https://github.com/markgoho/doula-cloud/issues/4013) changes this, the retention and Postgres's log detail after this review: see [Log settings](../infrastructure.md#log-settings-4013).

### What the retention should be

Recommended, for the founder to decide: **keep `_Default` at 30 days, and set it in Terraform.** The six years in 45 CFR 164.316(b)(2)(i) is for policies and for records of required actions. It does not reach a request log, and DoulaCloud's record of who did what is in the database (ADR-0022, ADR-0062). A longer period keeps more ePHI for no rule that asks for it. A shorter one leaves too little to look back on when a problem is found late. Today 30 is Google's default and no file states it, so nothing would notice a change.
