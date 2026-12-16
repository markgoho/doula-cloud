# Every vendor DoulaCloud pays, and how each one bills

**Checked 2026-12-15**, for [#3527](https://github.com/markgoho/doula-cloud/issues/3527), part of map [#3526](https://github.com/markgoho/doula-cloud/issues/3526) (the Unit cost screen). This repository is public: the file records vendor names, billing models and public list prices only. No invoice amount, account id or personal detail appears here.

Two conventions, the same as the other research notes. **Confirmed** means a first-party source says it and the source is cited. **Inference** means it was reasoned from a cited source. A list price marked "not re-read" is from the vendor's public pricing model as the repo records it or as generally published, and was not fetched in this pass; re-read the page before it feeds a number.

**Platform** runs the product (the headline fully loaded figure). **Overhead** runs the company (shown beside it, never mixed in). Both follow the map's split.

## The short version

- Almost all Platform cost is **fixed or capacity**, not per use: one Cloud SQL instance (always on), `doula-api` with one minimum instance, Cloud Scheduler jobs, uptime checks, buckets, Artifact Registry, Secret Manager. At low volume, fully loaded cost per Engagement is mostly volume, as the map expects.
- The **per-use** lines (the marginal figure) are four: Stripe fees on a Credit purchase, Stedi per claim/ERA/eligibility check, Mailgun per send, Identity Platform per monthly active user past 50,000 (so zero for a long time; SMS second factor is the only per-use line before then, and the code uses TOTP).
- **Mailgun is a flat monthly plan with included volume**, not pure per-send. For the marginal figure that matters: the plan fee is fixed and overage is the only per-send cost.
- **Stripe's Connect fees on a Practice's client payments are not DoulaCloud cost** under the platform-not-merchant posture; whether DoulaCloud pays any Connect account fee is for the founder to confirm (see below).
- Vendors with no repo trace and a mailbox trace: Squarespace (DNS and domains), Namecheap (a domain), Google Workspace, Relay (banking), Buttondown (newsletter), New York Department of State (LLC publication). See the Overhead table and "founder to confirm".

## Platform vendors

| Vendor | What it is for | Billing model | Public list price | Confidence and source |
| --- | --- | --- | --- | --- |
| Google Cloud: Cloud SQL (`doula-cloud-pg`) | The one Postgres database for all Practices | **Capacity**: instance-hours for the tier, plus provisioned disk GB, plus backup storage. Flat per tier-hour whatever the load. Public IP, no HA | `db-f1-micro`, ZONAL, ENTERPRISE edition, 10 GB `PD_HDD`, 7 backups, PITR on. Per-hour and per-GB rates not re-read: <https://cloud.google.com/sql/pricing> | High on model. `terraform/cloud_sql.tf`; `gcp-dashboard/README.md` ("compute bills flat per instance-tier-hour"); `docs/infrastructure.md` inventory |
| Google Cloud: Cloud Run `doula-api` | The Go BFF | **Capacity plus per-use**: vCPU-seconds and GiB-seconds while an instance is billable, plus requests. `min_instance_count = 1` makes one instance a standing cost; `cpu_idle = true` (CPU throttled outside requests) lowers it | 1 vCPU, 512 Mi, startup CPU boost. Per-second rates and free tier not re-read: <https://cloud.google.com/run/pricing> | High on model. `terraform/cloud_run.tf` lines 350-374; `gcp-dashboard/README.md` (billable instance time, CPU, memory, request count) |
| Google Cloud: Cloud Run `doula-ops` | The operator app at ops.doula.cloud | Same model; `min_instance_count = 0`, so it bills only while serving | 1 vCPU, 512 Mi. Same pricing page | High. `terraform/cloud_run.tf` lines 478-550 |
| Google Cloud: Cloud Scheduler | `process-outbox-drain` every 5 min, `verify-practice-pages` every 15 min, plus the nightly alert on/off pair | **Per job per month**, a few free jobs per billing account, flat regardless of runs | Not re-read: <https://cloud.google.com/scheduler/pricing> | Medium. `terraform/scheduler.tf`. Inference that four jobs sit at or just past the free allowance |
| Google Cloud: Cloud Tasks | The notification nudge queue | **Per use**: per million operations, first million free | Not re-read: <https://cloud.google.com/tasks/pricing> | Medium. `terraform/scheduler.tf` |
| Google Cloud: Cloud Storage | Attachments (`doula-cloud-attachments`), `doula-cloud-site-data`, tfstate, Firebase default bucket | **Capacity plus per-use**: GB-month stored, operations, egress | Not re-read: <https://cloud.google.com/storage/pricing> | High on model. `terraform/storage.tf`; `gcp-dashboard/README.md` (stored bytes and egress) |
| Google Cloud: Secret Manager | 15 secret shells and their versions | **Per use and capacity**: per active secret version per month, plus access operations | Not re-read: <https://cloud.google.com/secret-manager/pricing> | Medium. `terraform/secrets.tf`; `gcp-dashboard/README.md` lists it as a billed service with no usage metric |
| Google Cloud: Artifact Registry | Container images for `doula-api` and `doula-ops`, plus two Google-created repos | **Capacity**: GB-month stored | Not re-read: <https://cloud.google.com/artifact-registry/pricing> | Medium. `terraform/iam.tf` line 540; `docs/infrastructure.md` |
| Google Cloud: Identity Platform | Staff sign-in, the operator tenant, TOTP second factor | **Per use**: per monthly active user | **0 to 50,000 MAU: free**; 50,001 to 100,000: $0.0055; 100,001 to 1,000,000: $0.0046. SMS second factor $0.01 each in the US and Canada, first 10 a day free. SAML/OIDC $0.015 a MAU past 50 | High. Fetched 2026-12-15 from <https://cloud.google.com/identity-platform/pricing>. Tier confirmed `IDENTITY_PLATFORM` in `docs/research/identity-platform-tier-and-baa.md` |
| Google Cloud: Cloud Monitoring and Logging | Two uptime checks, two alert policies, logs | **Per use**: uptime check executions and log/metric volume above free allowances | Not re-read: <https://cloud.google.com/stackdriver/pricing> | Low to medium. `terraform/monitoring.tf`. Probably inside free allowances; the billing export will say |
| Firebase Hosting | The static app (`doula-cloud-app.web.app`), marketing site, Practice pages | **Capacity**: GB stored and GB transferred past the free allowance on the Blaze plan | Not re-read: <https://firebase.google.com/pricing> | Medium. `gcp-dashboard/README.md` ("Firebase Hosting is `network/sent_bytes_count`"); `.github/workflows/firebase-hosting-merge.yml` |
| Firestore | One `(default)` database created by Firebase; the project's data is in Postgres | **Per use**: document reads, writes, deletes, plus storage | Not re-read: <https://cloud.google.com/firestore/pricing> | Medium. `docs/infrastructure.md` ("one `(default)` database, created by Firebase"); `gcp-dashboard/README.md` ("usually report no series at all") |
| Stripe | Credit purchases (Checkout) on the platform account; Connect for Practice payments | **Per use**: percentage plus fixed fee per successful charge. Connect adds per-account and per-payout fees to a platform that owns the account's fees | Card: 2.9% + $0.30 per successful charge. Express account to the platform: $2 per monthly active connected account, plus 0.25% + $0.25 per payout. <https://stripe.com/connect/pricing> | High on card rate and Connect rates as `docs/research/stripe-connect-platform-fee-norms.md` records them (read at that ticket's date; re-read before use). `docs/environment.md` "Stripe: two surfaces, one key" |
| Stedi (clearinghouse) | Eligibility checks, claim submission, ERAs, Payer enrollment | **Per use**, tiered by volume, no monthly minimum, no per-provider or per-payer fee. Test mode free. Not yet in production: `STEDI_MODE=test` | Claims $0.30 falling to $0.10; ERAs $0.20 to $0.08; eligibility $0.30 to $0.08; 277CA and enrollment API free. <https://www.stedi.com/pricing> | High, read 2026-12-13 per `docs/research/claims-clearinghouses.md` line 142. Production agreement not signed, so this is a future cost. `docs/environment.md` "The clearinghouse (Stedi)" |
| Mailgun | Transactional email from `mg.doula.cloud`: invites, notices, bounce and complaint webhooks | **Flat monthly plan with included volume**, then per-1,000 overage. Plan in use is not recorded in the repo | Free: $0, 3,000 emails. Basic: $15, 10,000, overage from $1.80 per 1,000. Foundation: $35, 50,000, from $1.30. Scale: $90, 100,000, from $1.10. <https://www.mailgun.com/pricing/> (fetched 2026-12-15) | High on list prices. Which plan DoulaCloud is on is **unknown**: `docs/environment.md` "Mailgun" names the domain and keys, not the plan. Founder to confirm |
| GitHub (repo, Actions, Issues, Projects) | Source, CI, the triage Project, private feedback repo | **Flat per seat plus per-use minutes**: public repo Actions minutes are free; a private repo bills seat plan plus minutes above an allowance | Not re-read: <https://github.com/pricing>. All 9 workflows run on `ubuntu-26.04` GitHub-hosted runners, no self-hosted runner found | Medium. `.github/workflows/*.yml`. The repo is public, so Actions minutes on it are likely free. `markgoho/doula-cloud-feedback` is private. Plan tier is not in the repo. Founder to confirm |
| Bun, Vite, Svelte and other open-source tooling | Build and test | No charge | n/a | High |
| LegiScan | Weekly legislation snapshot for the site | **Flat, free tier**: free public key allows 10,000 queries a month | Free; paid tiers exist, not re-read: <https://legiscan.com/legiscan> | High on the free key. `docs/environment.md` lines 93-96 |
| OpenRouter | Bill summaries for the legislation snapshot (`deepseek/deepseek-v4.1-flash-1017`) | **Per use**: per-token for the chosen model, prepaid credit balance | Model rate not re-read: <https://openrouter.ai/models> | Medium. `docs/environment.md` line 94. Tiny volume (weekly run). A mailbox notice from OpenRouter exists, so the account is live; the balance model is prepaid credit |
| Web Push (VAPID) | Browser push notifications | No vendor: browser vendors' push services are free to the sender | n/a | High. `docs/environment.md` "Attachments bucket and VAPID push" |

### Not found, so not listed as costs

- **Sentry or any error tracker**: no reference in `terraform/`, `docs/environment.md`, `api/` or workflows. Error visibility is Cloud Logging and the uptime alerts.
- **Self-hosted CI runners**: none. Every job is `runs-on: ubuntu-26.04`.
- **A second email provider (Resend, Postmark, SendGrid)**: none. Mailgun only.
- **Twilio or any SMS vendor**: none. Second factor is TOTP.
- **Cloud Build**: appears only as a Google service-agent exclusion in `docs/infrastructure.md`, not as a deploy path (deploys go through GitHub Actions to Cloud Run).
- **`gcp-dashboard/`**: local only, never deployed, no cost of its own; it reads the BigQuery billing export (`doula-cloud:billing_export`, `us-central1`), which has a small storage and query cost. Its README says the export lags about 24 hours, matching the map's freshness note.

## Overhead vendors (runs the company)

| Vendor | What it is for | Billing model | Public list price | Confidence and source |
| --- | --- | --- | --- | --- |
| Squarespace Domains | Registrar and DNS host for `doula.cloud` (SPF, DKIM, DMARC, the `ops` CNAME) and at least `doula.tools` | **Flat annual** per domain, auto-renewing | Per-TLD annual price, not re-read: <https://domains.squarespace.com> | High on vendor and model. `docs/environment.md` line 150 and `docs/infrastructure.md` line 115 name Squarespace DNS; mailbox shows renewal notices. Ambiguity: which domains are DoulaCloud's |
| Google Workspace | Mailboxes on the company domain (`mark@`, `hello@` appear in the mailbox) | **Flat per user per month** | Plan tiers not re-read: <https://workspace.google.com/pricing> | Medium. Mailbox shows Workspace Team notices; whether it is a paid DoulaCloud subscription or a free or legacy account is unclear |
| Relay (business bank account) | Elephantine LLC banking | Typically **free tier with per-feature fees**; no recurring fee confirmed | Not re-read: <https://relayfi.com/pricing> | Low. Mailbox shows Relay account notices and ACH notices |
| New York Department of State | LLC filing and the Certificate of Publication | **One-off fees**, plus newspaper publication charges | Filing fees at <https://dos.ny.gov/fees-business-corporations>; publication is set by the newspapers | High that it exists (mailbox, 2026-12-10, Elephantine LLC certificate of publication; `docs/research/ny-llc-tax-obligations.md`). One-off, so excluded from unit cost by the map |
| Buttondown | Waitlist and newsletter (`doulacloud@buttondown.email`); ADR-0014 says the waitlist lives outside the stack | **Flat monthly by subscriber count**, with a free tier | Not re-read: <https://buttondown.com/pricing> | Medium. Mailbox shows DoulaCloud newsletter mail from Buttondown; `docs/adr/0014-the-waitlist-lives-outside-our-stack.md`. Paid or free plan unknown |
| AI tools used to build (Claude, Copilot-style, OpenRouter test spend) | Building the product | **Flat monthly subscription** or **per-token** | Not re-read | Low. Only automated sign-in mail from Anthropic is visible, which the mailbox tool withholds. Whether this is a business expense and whether it is Overhead is the founder's call |
| Accounting, registered agent, insurance, legal | Running Elephantine LLC | Unknown | n/a | None found in mailbox or repo. `docs/research/small-saas-insurance-facts.md` is research, not a purchase |

## Unsure: founder to confirm

These came from the mailbox or are ambiguous. Each is listed by vendor only, with no amounts.

1. **Mailgun plan**: which tier is DoulaCloud on (Free, Basic, Foundation, Scale)? It sets the fixed floor and whether marginal email cost is zero until the included volume is used.
2. **GitHub plan**: is `markgoho/doula-cloud` the only repo billed, and is any private-repo seat or Actions overage paid?
3. **Google Workspace**: is it a paid subscription for the doula.cloud domain, and is it DoulaCloud (Overhead) or personal?
4. **Namecheap**: auto-renewal notices exist for one or more domains. Is any of them a DoulaCloud domain, or are they personal?
5. **Squarespace Domains**: `doula.cloud` is clearly DoulaCloud. Is `doula.tools` also DoulaCloud?
6. **Buttondown**: is the DoulaCloud newsletter on a free or paid plan, and is it still used given ADR-0014?
7. **AI building tools** (Claude, others): business expense, and Overhead, or excluded as founder tooling?
8. **Relay**: any recurring bank fee, or free tier only?
9. **Stripe Connect fees**: does DoulaCloud pay Stripe's monthly-active-account or payout fees on Practice accounts, or does each Practice carry them? The platform-not-merchant posture in `docs/environment.md` "Account posture" bears on this.
Excluded as unrelated to DoulaCloud: other businesses' Stripe notices, food delivery, retail, travel, media subscriptions, household lenders, and similar mail.

## Billing models, in the words the cost screen needs

| Model | Vendors | What it means for the screen |
| --- | --- | --- |
| **Per use** (move with Engagements) | Stripe card fee on a Credit purchase, Stedi per transaction, Mailgun overage, Cloud Tasks operations, OpenRouter tokens, Identity Platform past 50,000 MAU | The marginal figure, measurable per Practice where the API records the event |
| **Capacity** (flat per unit of time) | Cloud SQL tier-hours and disk, Cloud Run minimum instance, Artifact Registry and Cloud Storage GB, Firebase Hosting | Allocated, never presented as per Practice |
| **Flat recurring** | Mailgun plan fee, GitHub seat, Scheduler jobs, Squarespace domains, Workspace | Fixed; the fully loaded figure divided by Credits spent |

## Where each cost can be read

- **GCP services above** all arrive in the billing export (`doula-cloud:billing_export`), one row per service and SKU, about 24 hours behind (`gcp-dashboard/README.md`). No code change is needed when a service is added.
- **Stripe, Stedi, Mailgun, OpenRouter, GitHub, Squarespace, Workspace** are outside the GCP export. Each needs its own source: a vendor API or dashboard export, or a monthly manual entry. This is the next question for the map (how each cost line reaches the screen).
- **Per-use counts DoulaCloud already holds**: Mailgun sends (outbox tables), claim submissions (`claim_submissions`), Credit purchases (Stripe webhooks). Rate times count is an estimate until the vendor's invoice confirms it.

## Sources

- `terraform/*.tf` (`cloud_run.tf`, `cloud_sql.tf`, `scheduler.tf`, `storage.tf`, `secrets.tf`, `monitoring.tf`, `identity_platform.tf`, `iam.tf`)
- `docs/environment.md`, `docs/infrastructure.md`, `gcp-dashboard/README.md`
- `docs/research/claims-clearinghouses.md`, `docs/research/stripe-connect-platform-fee-norms.md`, `docs/research/identity-platform-tier-and-baa.md`
- `.github/workflows/*.yml` (all `runs-on: ubuntu-26.04`)
- Vendor pages fetched 2026-12-15: <https://www.mailgun.com/pricing/>, <https://cloud.google.com/identity-platform/pricing>
- The founder's mailbox, searched 2026-12-15 for vendor names and billing models only
