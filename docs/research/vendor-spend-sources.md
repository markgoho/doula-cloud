# Where each vendor's actual spend can be read, and at what grain and lag

Research for #3528, child of map #3526. Public repo: this note holds API shapes and public list prices only, never DoulaCloud's own amounts. Researched 2026-12-15 from vendor documentation and pricing pages; where a page was silent, the cell says "not documented" rather than guessing.

Classification:

- **measured**: the vendor reports the exact dollar amount, readable by machine.
- **derived**: the vendor reports a count; dollars = count x a public list price (or a plan's included quantity and overage).
- **manual**: invoice or dashboard only; a person types it in.

## Table

| Vendor | Source | Grain | Lag | Can carry a Practice id? | Class | Auth |
|---|---|---|---|---|---|---|
| GCP (all services, including Cloud Run, Cloud SQL, Identity Platform, Secret Manager, Storage) | Cloud Billing export to BigQuery: standard `gcp_billing_export_v1_<BILLING_ACCOUNT_ID>`; detailed `gcp_billing_export_resource_v1_<BILLING_ACCOUNT_ID>` adds `resource.name` / `resource.global_name` | Standard: day x service x SKU x project x location, with `labels`, `project.labels`, `system_labels`. Detailed: adds the resource | Usually within a day, can exceed 24 h; late usage can move between invoices | Only through a label on a resource or a project. Label data applies only from the date the label was added. Per-Practice labels are unrealistic: Cloud Run, Cloud SQL and Postgres are shared by every Practice, so cost is not per-Practice at the source; apportion by a usage driver instead | measured | BigQuery read on the dataset plus `bigquery.jobs.create`; `gcp-dashboard` today uses Application Default Credentials |
| GCP usage (companion, not spend) | Cloud Monitoring `listTimeSeries` | Metric time series, per service | Seconds | No (per resource) | derived input | `roles/monitoring.viewer` |
| Stripe (processing fees on Credit purchases) | Balance transactions: `GET /v1/balance_transactions` (or `fee` / `fee_details` expanded from `charge.balance_transaction`) | One row per charge, refund, payout, fee; `fee` (integer cents), `fee_details[]`, `net`, `reporting_category`, `source` | Created with the charge; real time | Indirectly. DoulaCloud's Checkout Session carries `metadata.practice_id` (`api/internal/billing/stripe_api_client.go`), on the Session only, not the PaymentIntent. Join: Session -> `payment_intent` -> `latest_charge` -> `balance_transaction`. Resolved by joining against the local Credit lot, which already keys the Session | measured | Restricted key: read on Balance, Charges, Checkout Sessions |
| Stripe (its own fees: Radar, Connect, Billing, Identity) | Same endpoint; type `stripe_fee` ("Fees for Stripe software and services (for example, for Radar, Connect, Billing, and Identity)"); `tax_fee` is tax on Stripe fees. Historically these were `adjustment`; the `description` says what for | One row per fee debit | Real time to periodic (assessed by Stripe, not per call) | No. Account-level | measured | Same key |
| Mailgun (volume) | Metrics API `POST /v1/analytics/metrics` (the older `/v3/{domain}/stats/total` is deprecated); `POST /v1/analytics/usage/metrics` is email validation usage | Hour or day; filterable by domain and subaccount; accepted, delivered, failed, queued, engagement | Not documented. Retention: hourly 60 days, daily 1 year, monthly indefinite | Not documented for a custom field. Mailgun sends tags, but the docs read did not confirm grouping by tag; per-Practice would need a tag or a count from our own outbox | derived | Account API key (account-wide, per `docs/environment.md`). Rate limit 500 requests / 10 s |
| Mailgun (dollars) | No billing or invoice API found in the documentation read. Public plans: Free $0 (3,000/mo), Basic from $15 (10,000), Foundation $35 (50,000), Scale $90 (100,000), with per-1,000 overage | Monthly invoice | Monthly | No | manual (or derived from plan + volume) | Dashboard login |
| Stedi | No usage, billing or invoice API in the API reference (specs listed: enrollment, eligibility, claims, payers, event destinations, transaction data). Public pay-as-you-go: eligibility $0.30 falling to $0.08 by volume; claim submission $0.30 to $0.10; 835 ERA per adjudicated claim $0.20 to $0.08; enrollment API free; no monthly minimum | Per transaction, tiered by monthly volume | Not applicable | Yes, derived from our own data: each call is made on behalf of a Practice, so DoulaCloud's own claim and eligibility ledger carries the Practice id; price from the tier the month's volume falls in | derived (count x tiered list price); invoice is the check | None for the count (own database). Portal login for the invoice |
| Sentry | `GET /api/0/organizations/{org}/stats_v2/`: counts by `category` (error, transaction, attachment, replay, profile, monitor) and `outcome`, `interval` from 1 h; returns counts, not dollars. No billing API found | Hourly counts | Not documented | No in the stats; a project per Practice is not realistic | derived (plan fee + overage per event; public: Developer free 5,000 errors, Team $29/mo, Business $89/mo, overage from $0.000363 per error). The repo shows no Sentry integration; whether DoulaCloud has an account is for #3527 | Token with `org:read` |
| Identity Platform | Inside the GCP export. Public pricing: Tier 1 sign-in (email, phone, social) free to 50,000 MAU, then $0.0055 per MAU; OIDC/SAML free to 50 MAU then $0.015; SMS $0.01 US after 10 free a day | SKU line in the GCP export | Same as GCP | No label; MAU are not per-Practice at the source. Staff identity is per person, so a Practice's share is a count of its active Staff | measured (dollars) + derived (apportioning) | Same as GCP |
| GitHub | Enhanced billing platform: `GET /users/{username}/settings/billing/usage` and `GET /organizations/{org}/settings/billing/usage` (and `/summary`, public preview). Fields: `date`, `product`, `sku`, `quantity`, `unitType`, `pricePerUnit`, `grossAmount`, `discountAmount`, `netAmount`, `repositoryName` | Day x product x sku x repository | Not documented | By repository only, not by Practice | measured | Token for an account administrator. The page lists no specific scope. The user endpoint covers only Copilot billed to a personal plan; Actions minutes on a user-owned repo may sit outside it, so verify |
| Google Workspace | No spend API. Admin SDK Reports gives usage, not dollars | Monthly invoice | Monthly | No | manual | Admin console |
| Domain registrar and DNS | Squarespace holds DNS for `doula.cloud` and `mg.doula.cloud` (`docs/compliance/vendor-check.md`). No cost API found. Whether Squarespace is also the registrar was not confirmed | Annual renewal | Annual | No | manual | Account login |

## What credentials the ops service would need

ops.doula.cloud runs on Cloud Run with its own database role (ADR-0062). A read-only spend panel there needs one credential per vendor, each narrower than the key `doula-api` already holds.

- **GCP.** A dedicated service account for ops with `roles/bigquery.dataViewer` on the `billing_export` dataset and `roles/bigquery.jobUser` on the project; nothing on the billing account itself. `roles/monitoring.viewer` only if usage pairing is wanted. No key file: the Cloud Run identity itself. The local dashboard keeps using Application Default Credentials.
- **Stripe.** A restricted key (not `STRIPE_API_KEY`) with read on Balance transactions, Charges, PaymentIntents and Checkout Sessions. Sandbox and live are separate keys (ADR and `STRIPE_MODE` already enforce the split). Stripe fees need nothing more.
- **Mailgun.** The account key is all-or-nothing per `docs/environment.md`, so a read-only use means storing a second secret the same way or reusing the existing one. Mailgun offers no narrower scope in the documentation read. Because the dollar figure is manual, the key buys only volume.
- **Stedi.** None for volume (own claim ledger). A tiered price table in code, versioned, with the invoice as the cross-check. If Stedi later ships a usage API, a read key joins the list.
- **Sentry.** A token with `org:read`, only if an account exists.
- **GitHub.** A fine-grained or classic token for an administrator of the owning account. Longest-lived and highest privilege of the set; the repo's existing tokens already expire yearly (`docs/environment.md`), so this one would too. Reasonable to leave manual.
- **Identity Platform.** Nothing extra; it is a SKU in the GCP export.
- **Google Workspace and registrar.** None. A person enters the monthly or annual figure in ops.

## Findings that shape the map

1. Only GCP, Stripe and GitHub give exact dollars by machine. Everything else is a count times a published price, or a person typing an invoice.
2. No vendor can carry a Practice id on its own bill, except Stripe through Checkout Session metadata (already written). Per-Practice cost is apportionment from our own ledgers (Stedi calls, emails sent, active Staff), never an attribution a vendor performs.
3. GCP billing export lags about a day, so "this month so far" is always yesterday's figure. The existing `gcp-dashboard` already says so.
4. Stripe's `fee` on a Credit purchase is exact, but the Session metadata is not copied to the PaymentIntent. Adding `payment_intent_data.metadata` would let a charge name its Practice without a join.
5. The detailed (resource-level) GCP export adds `resource.name` for Cloud Run and `resource.global_name` for Cloud SQL, Storage and Secret Manager. It changes nothing per Practice, because the resources are shared; it only splits one service by resource. The standard export is enough. Detailed would also add row volume and query cost.

## Sources

- GCP detailed export, schema, backfill, latency: https://docs.cloud.google.com/billing/docs/how-to/export-data-bigquery-tables/detailed-usage
- GCP export query examples and labels: https://docs.cloud.google.com/billing/docs/how-to/bq-examples
- Identity Platform pricing: https://cloud.google.com/identity-platform/pricing
- Stripe balance transaction object: https://docs.stripe.com/api/balance_transactions/object
- Stripe balance transaction types: https://docs.stripe.com/reports/balance-transaction-types
- Stripe pricing: https://stripe.com/pricing
- Mailgun Metrics API: https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/metrics
- Mailgun stats (deprecated): https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/stats
- Mailgun pricing: https://www.mailgun.com/pricing/
- Stedi API reference and pricing: https://www.stedi.com/docs/api-reference, https://www.stedi.com/pricing
- Sentry stats_v2: https://docs.sentry.io/api/organizations/retrieve-event-counts-for-an-organization-v2/
- Sentry pricing: https://sentry.io/pricing/
- GitHub billing usage REST: https://docs.github.com/en/rest/billing/usage
- In-repo: `gcp-dashboard/README.md`, `gcp-dashboard/src/lib/server/costQuery.ts`, `api/internal/billing/stripe_api_client.go`, `api/internal/mail/mailgun.go`, `api/internal/clearinghouse/stedi.go`, `docs/environment.md`, `docs/compliance/vendor-check.md`

## Not established

- Mailgun billing API, tag grouping, and data lag.
- Whether Sentry is in use at all.
- Whether Squarespace is the registrar.
- GitHub billing lag and exact token scopes.
- Whether the Stripe Tax fee appears as `stripe_fee` or a distinct `fee_details` type on a Credit purchase. Read one live balance transaction in the Sandbox to settle it.
