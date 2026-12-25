# The Platform operator works in a separate app at ops.doula.cloud, with its own service and database role

Status: accepted, 2026-10-31. Charted on [Wayfinder: the Platform operator app at ops.doula.cloud (#2409)](https://github.com/markgoho/doula-cloud/issues/2409) and decided on its six grilling tickets, each cited below. Written on [#2419](https://github.com/markgoho/doula-cloud/issues/2419).

> **Amended 2026-12-19 ([#3716](https://github.com/markgoho/doula-cloud/issues/3716)):** `ops.doula.cloud` is served by `doula-ops` behind the external Application Load Balancer, not by the `dc-ops` Hosting site. The image bundles `ops/build` and serves it through `api/internal/staticweb` beside `/api/*`, so the load balancer needs no path rule for ops. `doula-ops`'s ingress stays `all` with an `allUsers` invoker, and the load balancer does not change that (ADR-0056 as amended). `doula-ops` does not read `clientip`, so it carries no `LOAD_BALANCER_IP`.

The founder decided on 2026-10-25 ([#1996](https://github.com/markgoho/doula-cloud/issues/1996)) that DoulaCloud gets an operations-only view across every Practice that never shows a Client record. Today the Platform operator (`GLOSSARY.md`) has two ways in: eight by-hand endpoints on `doula-api`'s `/api/internal`, called with a minted OIDC token, and `app/`'s `/feedback` pages, gated by `FOUNDER_STAFF_ID`. The second needs the founder signed up into a Practice, which the GLOSSARY rules out: a Platform operator is Staff, Owner, Admin or Doula at no Practice. Once the view also takes acts and raises alerts, the boundary worth having is one the Practice BFF cannot cross at all. This records that boundary and everything the operator's app reads, does, alerts on and records.

## The app and the service

- **The app is `ops/`, its own SvelteKit app, served at `ops.doula.cloud`.** It is not a route group in `app/`. It takes the design tokens from `app/src/lib/styles/app.css` by relative import, as `site/` does.
- **Hosting:** a third Firebase Hosting site, `doula-cloud-ops`, with `ops.doula.cloud` connected and `/api/**` rewritten to `doula-ops` in `us-central1`. The site and the domain are made by hand and listed in `docs/infrastructure.md` under "What stays by hand". There is no PR preview for `ops/`, because a preview would sign in against the live operator tenant.
- **The service is `api/cmd/ops`, a second binary in the same Go module, deployed as Cloud Run `doula-ops`.** Being in the same module puts it under `go test ./...` and `covcheck` with no gate change. It has its own wiring and does not import `doula-api`'s `package main`. Anything both need moves into `api/internal/`. Runtime service account `doula-ops-runtime@`, `min-instances=0`, ADR-0034's `ignore_changes` split, and its own `*sql.DB` pool capped low, since it shares `db-f1-micro`'s `max_connections` with `doula-api`. Ingress is `all` with an `allUsers` invoker, because the Hosting rewrite needs both ([ADR-0056](0056-the-hosting-rewrite-stays-and-a-google-run-caller-on-the-direct-path-is-an-accepted-residual.md)'s residual, accepted again).

Decided on [What is the ops backend service, and where is its database boundary? (#2415)](https://github.com/markgoho/doula-cloud/issues/2415).

## Signing in

Decided on [How does a Platform operator sign in to ops.doula.cloud? (#2414)](https://github.com/markgoho/doula-cloud/issues/2414).

- **An operator tenant in the `doula-cloud` Identity Platform project.** Operator logins live apart from Staff. The ops service verifies tokens with a tenant-scoped client, so it refuses every Staff token. Login accounts are made by hand in the tenant; there is no signup route ([ADR-0049](0049-doula-cloud-is-one-person-by-design-and-no-night-needs-him.md)).
- **`doula-api` refuses any token whose `firebase.tenant` is set**, at session create and at reauth. Without that, it would mint a Staff session from an operator's token.
- **TOTP is required, never SMS**, as for Staff ([ADR-0026](0026-two-populations-two-sign-in-methods-and-one-token-table.md)). It is enforced twice: the tenant's `mfaConfig` is `MANDATORY` with TOTP, and the ops service refuses any session without a TOTP second factor.
- **No `staff` row and no Practice.** An `operators` row, keyed by the tenant uid and holding name and email, is on the list before the first sign-in: the founder adds it, and a sign-in whose uid has no row is refused with 403 (#2610; `docs/infrastructure.md`, "Adding an operator"). It was made at first sign-in until then, which let anyone who could sign up to the tenant become an operator.
- **Session:** 1 hour idle, 8 hours absolute, in its own `operator_sessions` table. It is not `sessions`, because `app_runtime` can insert there and could mint an operator session.

## The database boundary

- **A Postgres role `ops_runtime`, which `doula-api` never holds.** Its login is a password user made by hand, with the DSN in a Secret Manager secret only `doula-ops-runtime@` can read.
- **`ops_runtime` has no table grants and no policies.** Every read and act is a `SECURITY DEFINER` function called from a handler, with `search_path` set and `pg_temp` last, `EXECUTE` revoked from `PUBLIC` and granted to `ops_runtime` alone, in the same migration transaction. Each returns only the columns a screen prints.
- **No function body reads `clients`.** That makes "never a Client record" something a reviewer can check. The one exception is below, under Feedback.
- **Direct grants**, on tables with no Practice in them: `operator_sessions`, and `operator_acts` with `operators` (SELECT only on `operators` since #2610) (see "The record").
- **No existing policy changes.** RLS stays whole for every other reader. A `TO ops_runtime USING (true)` policy is not used anywhere.
- **Two guards fail the build.** A Go test asserts `app_runtime` and `app_runtime_login` are not members of `ops_runtime`. A Go test over `pg_proc` lists every `SECURITY DEFINER` function each of `app_runtime` and `ops_runtime` may execute, and fails on any function that is not on its list. That catches a forgotten `REVOKE ... FROM PUBLIC`.
- **What it does not fence.** `practices` has no RLS, and `doula-api` already reads any Practice's ledger by setting `app.current_practice_id` itself. So `ops_runtime` fences the operator's own functions and acts: Feedback, every outbox, the cross-Practice reads, and the eight acts below. It does not fence Practice data in general, and this ADR does not claim it does.

**On [ADR-0037](0037-the-internal-boundary-is-a-caller-identity-not-a-shared-secret.md).** That ADR rejected a second Cloud Run service because it bought only "what one token check buys". Here the second service buys what no token check can: a database role the Practice BFF does not hold, and operator tokens verified in a process that serves no Practice route. ADR-0037 is not amended. Its reasoning still holds for the Scheduler and Tasks callers that stay on `doula-api`.

## What ops shows

Decided on [What does the ops app show? (#2413)](https://github.com/markgoho/doula-cloud/issues/2413), which holds the full field list and the source of each field.

- **The Practice list:** name and signup date, the Owner's name and email, Staff count, Stripe Connect status, Credits held, Engagements started (lifetime, from the ledger's `consumption` rows, in place of a Client count), the founding grant and who gave it, Deletion state, source once [#1393](https://github.com/markgoho/doula-cloud/issues/1393) lands, and open Feedback count. A finalized Deletion moves the Practice to a separate Deleted list.
- **The monthly read:** [#1394](https://github.com/markgoho/doula-cloud/issues/1394)'s Credits bought and Credits spent, per Practice with totals, chosen by month and defaulting to the last closed month. There is no running total for the current month anywhere, because a closed month never changes and a figure that moves daily becomes a goal ([ADR-0046](0046-the-product-counts-what-a-practice-did-and-never-who-she-is.md)). This supersedes ADR-0046's one sentence calling the read an internal endpoint "called by hand", and that ADR carries a note saying so.
- **Feedback**, as [#1526](https://github.com/markgoho/doula-cloud/issues/1526) shows it today: the list and each piece, with the sender's name and email.
- **Questions** ([ADR-0085](0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md)): what the Q&A was asked, the answer shown, and what is spent of its limit. A question is asked with no account and kept with no name, so opening one is not recorded. Marking one Fix this or Write about this, and deleting one, are operator acts.
- **The System section:** Stripe mode and platform account id; per webhook route (Stripe platform, connect and account, Mailgun), the last arrival and the last 7 days' refusals; the last arrival of each handled Stripe event type, with a type never seen marked as such; the Stripe events Stripe reports undelivered in the last 7 days; per outbox, pending and dead-lettered counts and the oldest pending age; and the pilot gate and allowlist, read only.
- **The two billing reads** that are endpoints today: dormant Practices (the yearly escheatment list) and the monthly read above.
- **The Operator log:** every row of `operator_acts`, newest first.

**What no screen shows:** no Client name, count, due date, note, Visit, Message, Contract, Invoice or payment; no named Staff use, so no last sign-in and nothing per Staff member, and the Owner appears only as a contact; no subscription state or billing mode, since nothing renews; no money moved through a Practice's Connect account.

**The Feedback exception.** The only data in ops that can name a Client is what that person sent to DoulaCloud herself, through Feedback. It is a message to DoulaCloud, not a record a Practice holds. It is the one `ops_runtime` function allowed to return a person's words, and reading one piece is recorded.

## What ops does

Decided on [Which actions can the ops app take? (#2416)](https://github.com/markgoho/doula-cloud/issues/2416).

**Ops takes the eight acts that move off `doula-api`, and no others.** Their SQL becomes `ops_runtime`-only functions and the grants they used are revoked from `app_runtime`. `doula-api`'s `/api/internal/**` keeps only what Cloud Scheduler and Cloud Tasks call. No act has two ways in.

| Act | Gate | Check page states |
|---|---|---|
| Refund | session + fresh TOTP | Practice, Credits, amount back; the requesting Owner and the date her request arrived, both required |
| Dormant Practices | session | (read only) |
| Monthly Credits | session | (read only) |
| Founding grant | session | Practice, and the amount sized from its roster, never typed in |
| MFA support-clear | session + fresh TOTP | the runbook's conditions: a live video call and an ID match |
| Pilot allowlist add | session | the address; add only |
| Pilot gate open | session + fresh TOTP | the gate opens for everyone, permanently ([ADR-0043](0043-a-date-is-a-trigger-only-when-someone-set-it.md)) |
| Legal publish | session + fresh TOTP | document, version, material or not, how many Owners are emailed, effective date |

- **Send a failed outbox row again** (added 2026-12-24, [#4197](https://github.com/markgoho/doula-cloud/issues/4197)). This was one of the rejected acts, because ADR-0010 marked such a row failed for good. The founder allowed it: SQL by hand "can never, ever be the case" as the only way back from a failure. It takes a session and no fresh code, for a row that ran out of retries and no other. Two kinds say why they can't be sent: mail whose token was erased when it failed, and Claims, which the Practice sends again and for which Stedi keeps an Idempotency-Key only 24 hours. The page shows the outbox, the attempts and the time, never a Practice, a recipient or the error, whose words could hold either. The log keeps the row's id, its attempts and when it failed.
- **Every act is confirmed on a check-your-answers page** ([ADR-0021](0021-govuk-is-the-reference-for-service-patterns.md)) that states its exact effect.
- **A fresh TOTP code** is asked for on that page for the four acts that move money, change a person's sign-in, or cannot be undone for everyone. A session cookie alone cannot take them.
- **The actor comes from the session**, never from the request body. Today's `grantedBy`, `addedBy`, `operator` and `publishedBy` body fields go away.
- **Every operator account may take every act.** Adding a person to the tenant is the deliberate, scoped act.
- **No act reads or changes a Client record.**
- `doula-ops-runtime@` becomes the most privileged identity in the project. It reads the Stripe platform secret and holds Identity Platform admin on the Staff pool. That fits it being the operator's service.

**Rejected acts:** resending an invitation (a Practice's own act); replaying a refused webhook (Stripe's Dashboard resends, and replay would mean storing payloads); starting or canceling a Practice's Deletion (the Owner's act, [ADR-0031](0031-practice-deletion-is-a-thirty-day-window-then-the-erasure-cascade.md)); and support access to a Practice, which would be a new way into Client records and is out of scope ([#2435](https://github.com/markgoho/doula-cloud/issues/2435)). Ops gains more acts as a real need for each one shows up, each by its own decision.

## What ops alerts on

Decided on [What does ops alert on, and how does an alert reach the founder? (#2417)](https://github.com/markgoho/doula-cloud/issues/2417).

Every alert goes to the founder's phone and keeps the waking-hours window of [#1403](https://github.com/markgoho/doula-cloud/issues/1403), which lands first and whose channel and `terraform/` files these reuse. A failure found at night stays open and reaches the phone when the window opens. Each alert closes itself when its condition clears.

| Signal | Threshold | Read by |
|---|---|---|
| Stripe events Stripe still reports undelivered | 1 or more, older than 15 minutes | the `doula-ops` check |
| Livemode refusal on a Stripe webhook route | any 1 | the check |
| A consent notice owed to Stedi and not recorded as sent (added 2026-12-25, [#3906](https://github.com/markgoho/doula-cloud/issues/3906)) | 1 or more, for a Practice that is not for testing | the check |
| An outbox row due and not claimed | due more than 30 minutes ago | the check |
| An outbox row dead-lettered after its retries ran out | any new one, until it is sent again from ops or 12 hours pass | the check |
| `doula-api` 5xx | 5 or more in 15 minutes | Cloud Monitoring |
| The outbox drain not answering `200` (added 2026-12-23, [#4396](https://github.com/markgoho/doula-cloud/issues/4396)) | none for about 20 minutes, which is three runs | Cloud Monitoring |
| The check's heartbeat missing | 1 hour | Cloud Monitoring |

- **`doula-ops` gets its own Cloud Scheduler caller.** Every 15 minutes Scheduler calls a check on `doula-ops` with OIDC. The check reads the same `ops_runtime` functions as the System section, so the screen and the alert cannot disagree. It writes one structured log line per failing signal, and a Cloud Monitoring log alert on that line goes to the phone. Each run also writes a heartbeat line.
- **On screen only:** silence per route or event type, signature refusals, Mailgun refusals, handler drops, and rows dead-lettered at once because of their own data.
- **Thresholds start low on purpose**, to see every failure and trace its cause, and are loosened by an ordinary PR as causes are found. There is no digest and no other channel.
- **To make the outbox alert possible,** a dead-lettered row records why: retries ran out, or its own data could not be sent. Today only `attempt_count` tells them apart.

## The record

Decided on [How is each Platform operator read and act recorded? (#2418)](https://github.com/markgoho/doula-cloud/issues/2418).

- **`operator_acts` is the operator's one record.** It is append-only: `ops_runtime` alone holds `SELECT` and `INSERT`, and no role holds `UPDATE` or `DELETE`. Each row holds the operator, what was done, the subject (a Practice, a Staff member, a Feedback piece, a question asked of the Q&A, or none), when, and the act's details. `step_up_at` is set for the four acts that need a fresh TOTP code. A refund also holds the requesting Owner's `staff_id` and the date her request arrived.
- **Sign-in, sign-out and a refused step-up are rows too.** `operator_sessions` rows disappear when they expire, so they cannot be the record.
- **A read is recorded only when the page shows a person:** an Owner's contact, or a Feedback piece. The row holds ids and a time, never content. Aggregate screens record nothing.
- **Today's free-text actor columns become a key to the act row:** `credit_ledger.granted_by`, `pilot_allowlist.added_by`, `pilot_gate.opened_by`, `legal_version_publications.published_by` and `staff_auth_events.actor_operator`. A refund's ledger row gets the same key, so a refund records who took it for the first time.
- **A refund, a founding grant and a support-clear also write the Practice's own Activity**, under the fourth actor kind `operator`, shown as the person's name with DoulaCloud. That is ADR-0022's amendment of 2026-10-31.
- **Kept forever**, through Practice Deletion, like `credit_ledger` and `activity`.
- **Webhook arrivals and refusals are a separate table**, written by `doula-api` as `app_runtime`: route, event id and type where it parses, outcome, and time, with no payload. They are facts about the service, not acts by a person. A daily sweep deletes rows older than 90 days.

## Retired

`FOUNDER_STAFF_ID`, `staffauth.FounderOnly` and `app/`'s `/feedback` routes go once Feedback works in ops. Until then each Feedback piece is read on its private GitHub issue. [#1607](https://github.com/markgoho/doula-cloud/issues/1607) was closed as not planned. The runbooks that give the `gcloud auth print-identity-token` form change in the build that moves each endpoint.

## Considered and rejected

- **A route group in `app/`, gated by `FOUNDER_STAFF_ID`.** It puts the founder inside a Practice, and the process holds every Practice grant.
- **Routes on `doula-api`, served only on the ops host.** The `run.app` URL answers any path and a caller sets its own headers (ADR-0056), so a host check is routing, not a boundary.
- **A separate Go module in `ops/`.** It cannot import `api/internal/*`, needs a second coverage gate and CI job, and buys no boundary the second binary lacks.
- **One image deployed as two services with a mode flag** (ADR-0037's rejected design). Most of the cost, and the ops service would carry every Practice route.
- **Sign-in: the Staff pool with an allowlisted uid** (`doula-api` would still mint a Staff session for the operator); **a separate GCP project** (a second BAA, a second stack, for isolation the tenant already gives); **IAP with a Google account** (cannot sit behind a Hosting rewrite, has no local emulator, and needs a custom OAuth client). The accepted cost of the tenant is that TOTP can be phished. A passkey for the operator is an experiment for later ([#2426](https://github.com/markgoho/doula-cloud/issues/2426)).
- **`TO ops_runtime USING (true)` policies.** A door onto every row of every table they cover.
- **Showing a last Staff sign-in, a billing mode or a subscription state.** ADR-0046 keeps `staff.last_active_at` for the dormancy sweep and export only, and nothing renews.

## Consequences

- The build is filed as tickets under #2409. The skeleton (role, guards, service, app, sign-in) comes first. The System section can ship ahead of the rest for go-live. Each of the eight endpoints moves in its own ticket, with its screen, its actor key and its Activity row.
- Two services now share one small Postgres instance's connections, so both pools are capped ([#2432](https://github.com/markgoho/doula-cloud/issues/2432) for `doula-api`).
- The founder's monthly spreadsheet stays the monthly page. Ops is where its counts are read.

## Amendment, 2026-11-01: ops imports the shared atoms and molecules

Decided by the founder on 2026-11-01, in the review of [#2464](https://github.com/markgoho/doula-cloud/issues/2464)'s integration branch. The build copied six of `app/`'s components into `ops/src/lib/components/` (`ErrorSummary`, `SummaryList`, `RadioGroup`, `DateFields`, a `TextField` standing in for `LabeledField` and `TextInput`, and a global `.ops-button` class standing in for `Button`), so that ops took nothing from `app/` but the stylesheet. Two copies of one pattern drift, and the review found they already had: a different error shape (`field` in place of `targetId` and `href`), different ids, a different Change. So:

- **`ops/` imports `app/`'s atoms and molecules through the `$ui` alias** (`app/src/lib/components`), set in `ops/vite.config.ts`'s `sveltekit()` options, beside the stylesheet it already took by relative import. The copies are deleted, and every ops call site uses `app/`'s props.
- **What lives there is [ADR-0018](0018-templates-are-a-design-system-layer-with-two-named-exits.md)'s, as amended today**: a component both apps need is an atom or molecule under `app/src/lib/components/`, tested under `app/`'s coverage gate.
- **`ops/` resolves `svelte` once**: `resolve.dedupe: ['svelte']`, since a shared component would otherwise load `app/node_modules`' runtime beside `ops/`' own. `server.fs.allow` widens from `app/src/lib/styles` to `app/src/lib`.
- **The boundary this ADR draws is unchanged.** It is a database role and a second service, not a separate set of buttons. Ops still imports nothing from `app/`'s routes, its `#lib/api` client, or its session.
- **The Hosting site is `dc-ops`** (`https://dc-ops.web.app`), not `doula-cloud-ops` as *The app and the service* names it. Decided by the founder on 2026-11-01: `ops.doula.cloud` is connected to `dc-ops`, and the empty `doula-cloud-ops` site was deleted.

## Amendment, 2026-12-16: the Unit cost read and a ninth act

Decided on [#3530](https://github.com/markgoho/doula-cloud/issues/3530) and [#3531](https://github.com/markgoho/doula-cloud/issues/3531), built on [#3533](https://github.com/markgoho/doula-cloud/issues/3533). The founder asked what one Engagement costs, and the answer is a read in ops with one new act.

- **A new read, `GET /api/costs/unit?month=YYYY-MM`,** for a month that has ended in New York time, refusing the current and any later month as the monthly Credits read does. It shows the Engagements (Credits spent by Practices not for testing, and how many of them drew a granted Credit), what the drawn lots were bought for, the month's **Platform** and **Overhead** cost lines, and fully loaded and Overhead cost per Engagement, each beside the number it was divided by. It is an aggregate screen, so it records no read row.
- **Its Credits figures come from one `ops_runtime` `SECURITY DEFINER` function** that joins each spend to its drawn lot. It reads no `clients`, and it is on the `pg_proc` allowlist.
- **GCP's cost is a live query at read time, not an import.** `doula-ops` asks the BigQuery billing export for the month's cost plus its credits, through `google.golang.org/api/bigquery/v2`, and `doula-ops-runtime@` holds `roles/bigquery.jobUser` on the project and `roles/bigquery.dataViewer` on the `billing_export` dataset, written in terraform and applied by hand ([ADR-0034](0034-terraform-owns-the-shape-not-the-image-and-apply-stays-off-ci.md)). Its table and location are environment variables. With the table unset, or the query failing, the line reads "not connected" and the rest of the read stands: one source failing never takes the screen down.
- **Marginal cost is counted per Practice by a second function** (#3534, #3543, #3544). It counts each Practice's eligibility checks Stedi bills, claim submissions sent, ERAs received (#3583), and emails sent. Emails come from the outboxes that carry `practice_id`, and from those that reach a Practice through an Engagement or a membership. It also takes the Stripe fee on each Credit spent, shared across the drawn lot's Credits, with nothing for a granted lot. That fee is **measured** where the purchase webhook stored the charge's fee on the lot, and estimated at 2.9% + 30 cents only where it did not. The function reads no `clients` and is on the allowlist. Email rates are code constants citing the vendor's pricing page, at the highest public tier. Stedi's rates are a versioned tier table in code with its pricing URL and the date read, one for each of checks, claims and ERAs: the rate of each product is the tier the month's account-wide count reaches, test Practices included, applied to each Practice's own count. A check Stedi does not bill is left out: one that never called it, one it answered with an error, and one whose only answer was AAA 42, 79 or 80; the stored row cannot tell a test-mode call, and a timeout stays counted. Stedi has no billing source to read, so the founder can enter what it charged for a closed month as a cost line (the account is prepaid, and a prepayment is not a cost); when entered, it replaces the estimate in the Platform total, the estimate is shown beside it, and Practice figures stay estimates. Email is still counted low:
  - A portal invite reaches a Practice only through `clients`, so it is not counted.
  - The notices sent to every Owner or Admin record no recipient count, so each counts once.
  - Mail tied to no Practice, such as sign-in mail, is a Platform line of its own and is left out of the marginal figure.

  A Practice for testing is listed and marked and left out of totals. Stripe's own fees are measured, read live from `balance_transactions` of type `stripe_fee` with a restricted key in a Secret Manager secret only `doula-ops-runtime@` can read; with no key the line reads "not connected".
- **A cost per Engagement is printed beside its count, never in place of it.** ADR-0046 writes every figure on the founder's monthly page as a count beside its denominator below fifty, never as a rate, and that rule governs that page. This screen answers the founder's own question, what one Engagement costs, so it divides. Each per-Engagement figure sits beside the number of Engagements it was divided by, and reads as a dash when that number is zero.
- **Cost lines the operator enters live in `operator_cost_lines`,** one row per entering: month, vendor, kind, amount, a note, and the operator act that recorded it. It holds no Practice, so `ops_runtime` holds the grant directly, as it does on `operator_acts`, and it is append-only for every role. A correction is a new row, and the latest row for a month and vendor is the figure, so who entered a figure, and what it said before, always has an answer.
- **"Record a cost line" is the ninth act, behind a fresh code.** *Ops takes the eight acts that move off `doula-api`, and no others* stays true of the eight that moved; this is the first act that never lived there, because the figures it holds are the operator's own and no other service has them. It writes an `operator_acts` row with no subject and `step_up_at` set, so the Operator log shows it under the operator's name. Amounts are never written to this repository: they live only in the ops database.

## Amendment, 2026-12-23: Flags, Segments and their seven acts

Decided and built on [#2732](https://github.com/markgoho/doula-cloud/issues/2732). The founder asked to turn work on or off in production for everyone, one Practice, or a Segment, without a deploy. [`docs/flags.md`](../flags.md) says how to use one.

- **Seven new acts, each behind a fresh code**: a Flag changed for everyone, for a Practice, or for a Segment; a Segment created, renamed or deleted; and a Practice added to or taken out of a Segment. Each writes an `operator_acts` row with what it was and what it became. The two that name a Practice carry it as their subject.
- **None of them is in the Practice's own Activity.** A Flag decides what DoulaCloud offers, not anything the Practice holds, so this is an exception to the rule that an act on one Practice shows there.
- **Neither service holds a grant on the five tables.** `doula-api` calls one `SECURITY DEFINER` function, `flags_on_for_practice`, which answers for one Practice, and ops calls its own functions. All are on the `pg_proc` allowlist.
- **The Flags themselves are in code**, in `api/internal/flag`, which both binaries import. The tables hold only which are on, so a key with no Flag behind it does nothing.

## Amendment, 2026-12-24: the Q&A's questions, and three acts

Decided on [#4429](https://github.com/markgoho/doula-cloud/issues/4429) and recorded in [ADR-0085](0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md). Not built yet.

- **Feedback is no longer the only exception.** *The Feedback exception* calls it the one `ops_runtime` function allowed to return a person's words. The Q&A's functions are the second: they return the questions visitors asked at `/ask` and the answers they were shown. Those are words a person sent to DoulaCloud, not a record a Practice holds. They may name a Client, because a visitor can type anything, though the page asks for no names.
- **Reading a question records nothing.** A read is recorded when a page shows a person, and a question is kept with no name, contact or address.
- **Three new acts, on a session with no fresh code:** marking a question ("Fix this" or "Write about this"), taking a mark off, and deleting a question. None moves money, changes anyone's sign-in, or acts on everyone. Each writes an `operator_acts` row with the question's id, and never its words or the note, because that table is kept forever.
- **Deleting has a check page; marking does not.** This is an exception to *Every act is confirmed on a check-your-answers page*: a mark changes nothing a visitor sees, and it can be taken off.
- **Opening the Q&A is not a new act.** It is a Flag, changed as every Flag is.

## Amendment, 2026-12-24: Claude reads ops, and changes a Flag for one Practice, through a connector

Decided by the founder on 2026-12-24 and built on [#4632](https://github.com/markgoho/doula-cloud/issues/4632). The founder asked for Claude to do the work of ops itself, authorized as the founder, and picked "Build it, one-Practice Flags included" over a connector that asks for a code each time.

- **`doula-ops` serves a connector at `POST /api/connector`**, in the Model Context Protocol, beside the routes the screens call. It asks the same endpoints the screens ask, so the two cannot answer differently. A list in code names each thing it offers, and a test holds that list.
- **It opens with a key, not a session.** An operator makes the key in ops with a fresh code, sees it once, and pastes it into Claude. The database holds only its hash. An operator has one key at a time, it stops after 90 days, and turning it off takes effect on the next request and asks for no code. A key opens no screen, and a session does not open the connector.
- **It never answers with a person's name, contact or words**: no Owner, Staff member, Client, allowlist address or piece of Feedback. The one address it repeats is the one Claude has just sent it to add. Practice names and an operator's name are the two names it gives. So a lookup records nothing, as an aggregate screen records nothing. A test seeds each of those and fails if any comes back.
- **Three acts have two ways in: a Flag for one Practice, the for-testing mark, and a signup allowlist address.** This is an exception to *No act has two ways in*, and to the check-your-answers page: the operator approves the change in Claude, which shows what will change. A change to a Practice is refused when its name and its ID do not match. The Flag is also an exception to the fresh code that act has on its screen. The other two ask for no code on theirs.
- **Ops cannot see whether Claude asked.** The tool is marked so that Claude asks a person on every call, and that mark is Claude's to honor. What bounds a call nobody approved is what the key can do: a Flag or a mark on one Practice, undone the same way, or one address allowed to sign up, which cannot be undone in ops. The key changed only the `example` Flag, which gates nothing, until the question had been seen in a project thread.
- **Every other act stays in ops, behind what it asks for today.** The server refuses a fresh-code act to a key even if a tool for it were added by mistake. For those Claude gives the operator a link to the page.
- **`operator_acts` says which key an act was made with**, and the Operator log shows it as the operator's name, "through Claude". Making a key and turning one off are acts of their own.
- **What Claude reads goes to Anthropic.** The Privacy Policy says so before the connector reads a real Practice. It says it of business tools, such as email and AI assistants, and does not name Anthropic (founder, 2026-12-25).

**Rejected:** signing in through OAuth, which would make `doula-ops` an authorization server for one person; a connector inside `doula-api`, which cannot read across Practices; and the staff lookup and the Stedi notices, whose whole answer is a person.

## Amendment, 2026-12-25: Claude also changes a Flag for everyone

The founder asked for it when the Q&A was to open ([#4585](https://github.com/markgoho/doula-cloud/issues/4585)): its Flag works only for everyone, and Claude could not switch it.

- **A Flag for everyone joins the acts with two ways in**, as a Flag for one Practice did. The operator approves it in Claude, and gives no code. On its screen the act still asks for one.
- **What this gives up.** Ops cannot see whether anyone was asked, so whoever holds the connector's key can switch any Flag for everyone, and that reaches every Practice. It can be switched back the same way, the Operator log shows it as "through Claude", and turning the key off stops it at once.
- **A Flag for a Segment, and every other act behind a code, stay in ops.**

## Amendment, 2026-12-25: a passkey signs an operator in and confirms an act

Decided by the founder on 2026-12-25 and built on [#2426](https://github.com/markgoho/doula-cloud/issues/2426). The founder was tired of the authenticator app, and picked "Yes, replace both" over a passkey that replaces only the code, or only the sign-in.

- **A passkey replaces the password and the code, at sign-in and at every act behind a fresh code.** One touch confirms one act: it stamps the session as a code does, and the act spends the stamp. Where this ADR says "a fresh code", read "a passkey, or the password and a fresh code".
- **It is enough on its own.** Doula-ops asks for user verification each time and refuses an answer without it, so a passkey proves something the operator has and something the operator is or knows. NIST SP 800-63B-4 allows a synced one at AAL2 on those terms. It is phishing-resistant, which a code is not: the browser gives it only to `ops.doula.cloud`.
- **The password and code stay, as the way back in** after a lost passkey, and as the way to add the first one. What this gives up: a lookalike site can still ask for them. The operator who no longer types them has reason to stop when a page does.
- **An operator can hold several.** The founder changes computers often, so a passkey may sync through a password manager, and one may be added for each device that has none.
- **The relying party is the host of the first `EXPECTED_ORIGINS`**, `ops.doula.cloud` in production. Moving ops to another host would strand every passkey.
- **`operator_passkeys` holds a name, a public key, a use count and two dates**, none of which signs anyone in. A challenge lives in `operator_passkey_challenges` for five minutes and works once, in a table because Hosting strips every cookie but `__session`.
- **Nobody is asked to name a passkey.** Its name is where it is kept, such as "Google Password Manager", which ops reads from the passkey itself, or "Passkey" when it cannot tell. Asking for one came first and lasted an hour: the founder, who uses passkeys on a dozen sites, found it an extra step (2026-12-25).
- **Adding and removing are acts of their own, each confirmed first.** A removed passkey's row is deleted, and the Operator log keeps its name. A sign-in says which passkey it used, and a passkey refused at an act is recorded as a refused code is. A refused sign-in is not, as before: it names no operator.
- **The connector is unchanged.** Its key opens no act behind a confirmation.

**Rejected:** a passkey beside the password, which adds a step to what it was meant to shorten; and waiting for Identity Platform, which has none (Firebase's public preview is planned for the first half of 2027).
