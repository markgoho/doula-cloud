# Risk analysis

**Drafted 2026-12-15. Decisions recorded 2026-12-17.**

**Adopted by:** Mark Goho (Elephantine LLC, founder) **on:** 2026-12-17

Required by 45 CFR 164.308(a)(1)(ii)(A): "an accurate and thorough assessment of the potential risks and vulnerabilities to the confidentiality, integrity, and availability of electronic protected health information" held by the business associate. The risk management it feeds is 164.308(a)(1)(ii)(B). Read from the repo on 2026-12-15: `terraform/`, `firebase.json`, `docs/infrastructure.md`, `docs/environment.md`, `api/internal/`, and the ADRs cited. Live project facts were checked on 2026-12-17 where a row says so; the rest is from the repo.

## Scope and role

- **Who:** Elephantine LLC, operating DoulaCloud, a business associate of each Practice that is a covered entity, with Google Cloud and Stedi as subcontractors (`docs/research/hipaa-role-on-the-claims-route.md`).
- **What counts as ePHI:** once a Practice is a covered entity (its first eligibility check or claim), everything DoulaCloud holds for it, not only claim fields: Clients, Engagements, Visits, Messages, birth plans, Contracts, Invoices, attachments, Activity entries, and the Payer, member ID, Claim and remittance data (the research's "Everything becomes PHI at once"). DoulaCloud does not branch its safeguards on whether a given Practice is covered, so this analysis treats every Practice's data alike.
- **Workforce:** one person, the founder, plus the agents he runs (ADR-0049). Agents act only through the founder's tools and credentials, so each is a way the founder's access is used, not a separate person with access.
- **Pre-launch:** no Practice and no production data exists (CLAUDE.md). Every finding below is fixed or recorded as accepted before the first real eligibility check, not triaged against a live system. The likelihood and impact ratings below are the method 164.306(a) and the HHS guidance on risk analysis ask for. They do not order the work.

## Method

For each system: what ePHI it holds, how it gets there, how it is protected today (with the file that says so), the threats that apply, and what remains. Likelihood and impact are Low, Medium or High, judged by the drafter from the repo and not tested. A control is "in place" only where a file in this repository shows it.

## Systems that hold or carry Client data

### Held at rest

| # | System | What it holds | Where this is recorded |
| --- | --- | --- | --- |
| S1 | Cloud SQL `doula-cloud-pg`, database `doula_cloud` (POSTGRES_16, us-central1, public IP, `sslMode: TRUSTED_CLIENT_CERTIFICATE_REQUIRED`, deletion protection, 7 daily backups, point-in-time recovery 7 days) | Everything: Clients, Engagements, Visits, Messages, Contracts, Invoices, Payers, member IDs, Claims, remittances, Activity, sessions, login tokens, the outboxes | `terraform/cloud_sql.tf`; `docs/infrastructure.md` (inventory, Recovery point) |
| S2 | Cloud Storage `doula-cloud-attachments` | Signed Contract PDFs, Message attachments, claim and remittance files when #3461 ships | `terraform/storage.tf`; `docs/environment.md` "Attachments bucket" (uniform access, public-access prevention enforced, no versioning, 7-day soft delete) |
| S3 | Cloud SQL backups and transaction logs of S1 | A copy of S1, up to 7 days of every change | `docs/infrastructure.md` "Recovery point"; `retain_backups_on_delete = true` |
| S4 | Identity Platform (tenant per population; operators in tenant `operators-fj5ur`) | Staff and operator email addresses, password hashes, TOTP secrets. A Client has no Identity Platform account (ADR-0026) | `terraform/identity_platform.tf`; ADR-0004, ADR-0026 |
| S5 | Secret Manager | No ePHI. Holds the keys that open S1, S2 and the vendors: 4 Postgres DSNs, the Stripe keys and webhook secrets, the Mailgun key, the VAPID private key, the GitHub tokens, the OpenRouter and LegiScan keys | `terraform/secrets.tf` |
| S6 | Firestore `(default)` | Nothing. `firestore.rules` denies all reads and writes, and no Go code uses it | `firebase.json`, `firestore.rules` |
| S7 | Cloud Storage for Firebase default bucket `doula-cloud.firebasestorage.app` | Nothing by intent; the bucket exists live (2026-12-17). Not owned by Terraform; decided to delete | `docs/infrastructure.md` inventory; see R-2 |
| S8 | Cloud Storage `doula-cloud-site-data` | The public Practice-page bundle: what a Practice chose to publish. Private bucket, no versioning, no soft delete | `terraform/storage.tf` (#3341) |
| S9 | Stedi (from the production upgrade) | Eligibility requests and responses, claims, acknowledgments, remittances, for the transactions it translates. Retention is Stedi's, not read here | `docs/research/hipaa-role-on-the-claims-route.md` |
| S10 | The founder's workstation (WSL on `garoffice-wsl`, a Mac) and any worktree | `.env.local` holds a real account-level Mailgun key (`docs/environment.md`, "Mailgun"); gcloud and Cloud SQL credentials; local Postgres with synthetic data only | `docs/environment.md`; ADR-0034 (apply runs from the laptop) |

### In motion

| # | Path | What crosses it | Protection in the repo |
| --- | --- | --- | --- |
| T1 | Browser to Firebase Hosting to Cloud Run `doula-api` (`/api/**` rewrite) and to `doula-ops` | Every authenticated request and response, so all ePHI the app shows or saves | TLS; HttpOnly `__session` cookie; ADR-0056 keeps the rewrite. See R-1 |
| T2 | `doula-api` to Cloud SQL | All ePHI | Cloud SQL connector (`host=/cloudsql/...`), client certificates required (`terraform/cloud_sql.tf`) |
| T3 | `doula-api` to Stedi | JSON eligibility and claim requests; JSON answers | Owed with the build (#3461): JSON-only, BAA gate before the first 270, sandbox gets synthetic data only |
| T4 | `doula-api` to Mailgun (`api.mailgun.net`, `mg.doula.cloud`) | A recipient email address and a content-free message; no Practice name, no Client name, no detail (ADR-0009, ADR-0012) | Content rule; Mailgun transport is opportunistic TLS (ADR-0012 residual) |
| T5 | `doula-api` to browser push services (Web Push endpoints the browser chose) | A content-free alert; the service worker fetches the content from `doula-api` (ADR-0002) | VAPID-signed; payload content rule |
| T6 | `doula-api` to GitHub (private repo, `GITHUB_FEEDBACK_TOKEN`) | A Feedback issue carrying only the facts #1501 names as safe, never the free text (`docs/environment.md`) | Content rule; erasure closes the issue (#1525) |
| T7 | Stripe Elements in the Client's browser to Stripe; `doula-api` to Stripe | The card payment: amount and currency only; the Client types card data into Stripe's own form (ADR-0076). The platform's own Credit purchases carry a Practice id and a count | Port has no parameter for name, email or description (ADR-0076 section 2) |
| T8 | Cloud Scheduler and Cloud Tasks to `doula-api` | Triggers carrying no ePHI; an OIDC token for `internal-caller@` (ADR-0037) | `terraform/scheduler.tf`; ADR-0013 |
| T9 | GitHub Actions to Cloud Run, Cloud SQL (migrate) and Firebase Hosting | Code and, for migrations, a connection to S1 as `github-action-733741680@`, which holds `roles/cloudsql.client` | `terraform/iam.tf`; ADR-0064 (CI on our own machines) |
| T10 | `doula-api` to OpenRouter and LegiScan | Public bill text only. No Client data (`docs/environment.md`, "The summaries"). The script runs by hand | `scripts/legislationSummaries.ts` |

## Findings

Rating is likelihood / impact. "Owner" is the founder for every finding (ADR-0049).

| ID | Threat and vulnerability | Systems | L / I | Control in place (file) | What remains, before the first real eligibility check |
| --- | --- | --- | --- | --- | --- |
| R-1 | **PHI crosses a product Google's BAA does not list.** `firebase.json` rewrites the app's `/api/**` and ops's `/api/**` through Firebase Hosting. Google's HIPAA covered-products page (re-read 2026-12-17, updated 2026-12-10) does not list Firebase Hosting. Nothing is stored in Hosting; the static bundles hold no ePHI. The rewritten requests and responses do, and Hosting terminates the browser's TLS to proxy them | T1 | Medium / High | TLS; `Cache-Control: no-cache` on the app's HTML | **Decided 2026-12-17: move app and ops off Hosting.** App and ops are served from Cloud Run (or a load balancer) behind `doula.cloud`, with the API same-origin; Hosting keeps only the static marketing site, whose `/api/public/**` rewrite carries no PHI. Amend ADR-0056 and fold into the domain cutover. Ask Google in writing in parallel. No real Practice is a covered entity until the move lands (#3716). See the vendor check, V-3 |
| R-2 | **Default Firebase Storage bucket exists unowned.** `doula-cloud.firebasestorage.app` exists in the live project (2026-12-17); it is not in Terraform, and the covered-products page (re-read 2026-12-17) does not list "Cloud Storage for Firebase" (the repo's own research said it did; corrected in `identity-platform-tier-and-baa.md`). Nothing in the repo uses Firebase Storage, and `storage.rules` denies all reads and writes | S7 | Low / Medium | `storage.rules` denies all | **Decided 2026-12-17: delete the bucket**, after confirming it holds no objects. Done 2026-12-17 |
| R-3 | **Cloud SQL has a public IP.** Access needs a client certificate, but the instance answers on the internet (project memory: Cloud SQL public IP) | S1, S3 | Low / High | `sslMode: TRUSTED_CLIENT_CERTIFICATE_REQUIRED`; no authorized networks (verified live 2026-12-17); DSNs only in Secret Manager; three logins, none a `cloudsqlsuperuser` (`docs/infrastructure.md`, "Verifying the logins"); backups, point-in-time recovery and deletion protection on | Keep the public IP with no authorized networks and client-certificate authentication; re-run the logins check before launch |
| R-4 | **One tenant reads another's data.** A bug in a query exposes one Practice's Clients to another | S1 | Low / High | Row-level security with a guardrail (`api/internal/rlsguardrail`); read follows the role (ADR-0006); Activity read through the same gate (ADR-0022) | Test that each new claims table has RLS and a policy. Add the table to the guardrail when #3461 lands |
| R-5 | **Founder's credentials stolen** (laptop, phishing). The founder is Owner of the project (`markgoho_owner`), can impersonate `terraform-plan@` and `internal-caller@`, and holds the Stripe and Mailgun keys | S1 to S5, S10 | Medium / High | MFA on the operator tenant is mandatory TOTP (`docs/infrastructure.md`, "Bringing up doula-ops"); apply stays off CI (ADR-0034) | Record the Google account's own 2-step verification and recovery setup in the policies. Full-disk encryption on every workstation that holds a gcloud login. Review the `roles/owner` grant (one person, one standing grant) |
| R-6 | **Staff account takeover.** A stolen password reads a Practice's Clients | S1, S4 | Medium / High | TOTP, never SMS; Owners required to enroll after five acts; password policy and common-password list (`docs/environment.md`); 12-hour sessions revocable by row (ADR-0004, ADR-0026); rate limits (`api/internal/ratelimit`) | **Decided 2026-12-17: require TOTP for every Staff member** of a Practice that has sent an eligibility check or claim, enforced on the server as a block with no Owner override, automatic when the Practice becomes covered. Build owed (#3717) |
| R-7 | **Client portal link forwarded or intercepted.** The Client signs in by a magic link and six-digit code, with no password | S1 | Medium / Medium | Single-use tokens in the one token table; short life; session of 12 hours (ADR-0026) | Mailbox compromise is outside DoulaCloud's reach; record it as accepted and say so in the BAA's Practice duties |
| R-8 | **PHI reaches Mailgun, push, GitHub or Stripe through a new field or a log line.** Every notice, push, issue and PaymentIntent is a place to add a name | T4 to T7 | Medium / High | The content rules (ADR-0002, 0009, 0012, 0076) and ports with no free-text parameter | Add a test per outbound port that fails when a Client name, Practice name or member ID reaches it. Treat any Notification that names a Practice as reopening ADR-0012 |
| R-9 | **ePHI in Cloud Logging or Error output.** Request logs, `log.Printf` lines, and panics can carry names, member IDs or message text. Cloud Logging is on the covered list | S1 side channel | Medium / Medium | **Reviewed 2026-12-17:** the `log.Print*` and `log.Fatal` sites in `api/` log IDs (Practice, Client, Claim, Stripe, event), event names, or errors; none logs a request body or a domain record. `pgconn.PgError.Error()` returns only severity, message and SQLSTATE, so a constraint error carries no value. Client-name searches travel in POST bodies and a GET with `q` or `search` is refused (#1829); the Stedi adapter strips transport errors and response bodies. Cloud Logging has the default `_Required` and `_Default` buckets and no custom sink | Confirm the `_Default` retention days and who may read Cloud Logging in IAM, and record both here. A Staff email on the ops staff lookup is in the query string and so in request logs (not ePHI) |
| R-10 | **Backups restore to the wrong place or are lost.** A restore is the recovery path. Instance deletion is blocked, backups survive it | S1, S3 | Low / High | Deletion protection; `retain_backups_on_delete`; PITR 7 days (#2363); point-in-time clone drill 2026-11-01 took 26 min 10 s (#2363); `doula-cloud-attachments` keeps deleted objects in soft delete for 7 days (`terraform/storage.tf`) | Cloud SQL runs in one zone (`ZONAL`): a us-central1 outage means downtime, not loss. A test restore of a deleted attachment from soft delete is owed (#3718) |
| R-11 | **Erasure leaves a copy.** A Client's or Practice's erasure must reach backups, the object store and the outboxes | S1 to S3, S8 | Medium / Medium | Erasure redacts in place and shreds the key (ADR-0027); 30-day Practice deletion window (ADR-0031); site-data bucket has no versioning; #1094's hold for claim-carried fields | Backups keep a deleted Client for up to 7 days. State that in the Practice BAA's return-or-destroy clause (164.504(e)(2)(ii)(J)) and in the Privacy Policy |
| R-12 | **A vendor key leaks.** A Secret Manager value, `.env.local`, or a GitHub Actions secret | S5, S10, T9 | Medium / Medium | Per-secret accessor grants; secrets pinned to versions (`docs/environment.md`); `github-action@` lost project-wide secret access (#1078) | Rotation steps per key in the policies; a leaked key is a security incident under the breach procedure |
| R-13 | **Ops app or operator overreach.** `doula-ops` can read across Practices | S1 | Low / High | Separate service and database role, SELECT-only on `operators`, `operator_acts` audit rows (ADR-0062) | Define in the policies which ops reads of Client data are allowed and that each leaves an `operator_acts` row |
| R-14 | **Outbound email to a Client arrives in the clear or to the wrong person.** Opportunistic TLS; a wrong address from intake | T4 | Medium / Low | No content in any message; address-keyed suppression (ADR-0029); no tracking (ADR-0030) | Accepted, recorded in ADR-0012. Reconsider if any email ever carries content |
| R-15 | **CI or a worktree touches production.** The deploy identity can reach Cloud SQL for migrations | T9 | Low / High | Only `trunk` push runs migrate and deploy (project memory); least roles on `github-action@` (`terraform/iam.tf`); ADR-0064 | Confirm CI jobs for pull requests hold no production credential. Migrations carry schema, never ePHI |
| R-16 | **Availability: a claim deadline lost to an outage.** A Claim has a filing window and two correction tries | S1, T3 | Low / Medium | Uptime checks and alerts (`terraform/monitoring.tf`); outbox with retries (ADR-0010) | The founder's one-person on-call limit (ADR-0049) is a recorded design choice; the Claim view shows the deadline so no outage silently costs a claim |
| R-17 | **A vendor's own breach.** Stedi, Google or Mailgun is breached | S9, T4 | Low / High | Stedi BAA v2.1 reports within 5 business days; Google BAA | The breach procedure budgets for exactly that delay. Stedi's SOC 2 Type II and HITRUST r2 are claimed on its Trust Center and not read here |

## What is not in this analysis

- **Partial live check.** Read on 2026-12-17: `doula-cloud.firebasestorage.app` existed empty and was deleted; `doula-cloud-pg` has no authorized networks, with backups and point-in-time recovery on; Cloud Logging has only `_Required` and `_Default` buckets and no custom sink. Not read: log retention days and readers (R-9) and live IAM.
- **No penetration test and no vulnerability scan** have been run. 164.308(a)(8) asks for periodic evaluation; the policies set one.
- **Physical safeguards** (164.310) belong to Google's data centers under its BAA and to the founder's workstation (R-5).
- **The 2025 Security Rule proposal** (90 FR 898) was still only proposed on 2026-12-13 (research file). If finalized, this analysis is redone against it.

## Risk management plan (164.308(a)(1)(ii)(B))

Every finding above is fixed, or accepted in writing by the founder on this page, before the first real eligibility check. Accepted risks are listed here with the date and a one-line reason.

| ID | Decision (fix, or accept) | Date | Reason |
| --- | --- | --- | --- |
| R-1 | Fix: move app and ops off Firebase Hosting onto Cloud Run or a load balancer behind `doula.cloud`, with the API same-origin; Hosting serves the static marketing site only. Ask Google in writing in parallel; amend ADR-0056 | 2026-12-17 | Hosting is not on Google's covered-products list and terminates TLS to proxy the API traffic |
| R-2 | Fix: delete `doula-cloud.firebasestorage.app` after confirming it holds no objects; correct the research note. Done 2026-12-17 | 2026-12-17 | Nothing uses Firebase Storage and its rules deny all |
| R-3 | Accept: keep the public IP with no authorized networks and client-certificate authentication | 2026-12-17 | No network is authorized; a connection needs a client certificate |
| R-6 | Fix: server-enforced TOTP for every Staff member of a Practice that has sent an eligibility check or claim, no Owner override | 2026-12-17 | MFA on all access to ePHI; an Owner switch can be left off |
| R-4, R-5, R-7 to R-17 | Open: each is fixed or accepted in writing here before the first covered Practice | | |
