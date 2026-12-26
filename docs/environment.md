# Environment variables

Every variable `api/main.go` reads, what it is for, and what it holds in each of the three places the BFF runs. The marketing site's own build reads two of its own — see [The marketing site's build](#the-marketing-sites-build). `app/.env.example` is the local template; the Stripe half of it is filled in by hand, from the Sandbox keys and the `stripe listen` secret (see [Stripe](#stripe)).

**Before you provision anything by hand, read [`docs/infrastructure.md`](infrastructure.md).** It is the boundary [#797](https://github.com/markgoho/doula-cloud/issues/797) drew between what Terraform owns and what stays a console visit, and it names every resource in the `doula-cloud` project on both sides with a reason. This page still describes what each value *is* and how it gets set; that page says whether setting it by hand is the right thing to do at all. The short version: secret values, Cloud SQL logins, Identity Platform and everything outside GCP stay by hand, and nearly everything else — the Scheduler jobs, the Tasks queue, `doula-api`'s configuration, the secret shells, IAM, the bucket and the database instance — becomes a change to a configuration file and a `terraform apply`. [ADR-0034](adr/0034-terraform-owns-the-shape-not-the-image-and-apply-stays-off-ci.md) records the decision.

## Where a value lives

| Place | Mechanism |
| --- | --- |
| Local (`bun run dev:full`) | `app/.env.local`, auto-loaded by bun, spread into the BFF's own environment by `app/e2e/stack.ts` |
| CI (`bun run test:e2e`) | `app/e2e/stack.ts` only. No Stripe values: the e2e run stays on the fakes — see [CI stays on the fakes](#ci-stays-on-the-fakes) |
| Deployed (Cloud Run `doula-api`) | Secret Manager for credentials, plain env vars for the rest |

A **simulation run** ([#763](https://github.com/markgoho/doula-cloud/issues/763)) is the local row with three additions, and it does not add a variable: it keeps the Postgres volume instead of destroying it, installs a `sim.now()` shim before goose runs, and drains the `process-*` endpoints itself. `APP_BASE_URL` keeps its local default and `EXPECTED_ORIGINS` is left alone, because `scripts/stripe-listen.sh` is how Stripe reaches a run and no tunnel is involved. See [Where a run runs](simulation/environment.md).

`app/.gitignore` and the repo root `.gitignore` both exclude `.env*` except `.env.example`. A Sandbox key is still a key.

**Which identity reads the deployed row: `doula-api-runtime@doula-cloud.iam.gserviceaccount.com`.** Every Secret Manager reference on `doula-api` is resolved by this account, not by whoever deployed the revision, so a secret it cannot read is a container that will not start. It was the project's default compute account, `850855848778-compute@developer.gserviceaccount.com`, until [#1051](https://github.com/markgoho/doula-cloud/issues/1051) — an account holding project `roles/editor`. That did **not** make the per-secret bindings on this page redundant: `roles/editor` deliberately excludes `secretmanager.versions.access`, which is why #743 still hit `Permission denied on secret` on a freshly created secret. It made everything *else* redundant — the container could change any Cloud Run service, alter the Cloud SQL instance, and write to any bucket in the project.

The account now holds, and holds nothing beyond: `roles/cloudsql.client` and a three-permission custom role for Identity Platform accounts (`firebaseauth.users.get/update/delete`) at the project level, because neither service has resource-level IAM; a `secretAccessor` grant on each secret it reads; `roles/cloudtasks.enqueuer` on `doula-cloud-notification-nudge`; and `roles/storage.objectUser` on `doula-cloud-attachments`. `terraform/` owns every one of them, each next to the resource it is granted on, and `ci.yml`'s `deploy-api` passes `--service-account` so a deploy cannot put the default account back. **A new secret therefore needs its binding for this account, and the binding belongs in `terraform/secrets.tf`, not only in a `gcloud` command.**

**The other identity that reads a secret payload is `github-action-733741680@doula-cloud.iam.gserviceaccount.com`, and since [#1078](https://github.com/markgoho/doula-cloud/issues/1078) the same rule binds it.** It reads four, each inside a GitHub Actions job rather than at container start: `ci.yml`'s `migrate` job fetches `doula-cloud-pg-migrate-dsn`, `practice-pages.yml`'s `bundle` job fetches `doula-cloud-pg-site-builder-dsn`, and `legislation.yml` fetches `doula-cloud-legiscan-api-key` (#3242) and `doula-cloud-anthropic-api-key` (#3304). Until #1078 it held `roles/secretmanager.secretAccessor` at the *project* level — every secret on this page, the Stripe key included — so a new `get-secretmanager-secrets` step needed no grant and got one for free. It now holds that role on those secrets alone, as `*_deploy_accessor` resources in `terraform/secrets.tf`. So a workflow step that fetches a secret this account has no grant on fails with `Permission denied`, and the fix is a binding beside the secret, the same as for the runtime account above.

## The variables

| Variable | Local | CI | Deployed |
| --- | --- | --- | --- |
| `DATABASE_URL` | `app_e2e` role on the compose Postgres | same | Secret Manager `doula-cloud-pg-app-runtime-dsn`, set in `ci.yml` |
| `EXPECTED_ORIGINS` | `http://localhost:5173` | `http://localhost:4173` | `https://app.doula.cloud`, set in `ci.yml` and `terraform/cloud_run.tf` |
| `PUBLIC_ORIGINS` | unset: `https://doula.cloud`. A local run of the marketing site sets its own dev origin, comma-separated | unset | unset: `https://doula.cloud`, which is the value, so `ci.yml` and `terraform/` set nothing ([#3175](https://github.com/markgoho/doula-cloud/issues/3175)) |
| `APP_BASE_URL` | defaults to `EXPECTED_ORIGINS` | same | `https://app.doula.cloud` |
| `WEB_ROOT` | unset (Vite serves `app/`) | unset | `/web`, baked into the container image by `api/Dockerfile` ([#3716](https://github.com/markgoho/doula-cloud/issues/3716)). `api/internal/staticweb` serves the built SPA on all non-`/api/*` paths, and a service with it set sends `Strict-Transport-Security` and `Referrer-Policy: no-referrer` on every response |
| `LOAD_BALANCER_IP` | unset | unset | `doula-api` only: the external Application Load Balancer's address, from `terraform/cloud_run.tf` (`google_compute_global_address.doula_web`). `clientip.From` skips it on the right of `X-Forwarded-For`; `doula-ops` does not read `clientip` and does not carry it. `cmd/hostingedge` reads the same value from the live service ([#3716](https://github.com/markgoho/doula-cloud/issues/3716)) |
| `STRIPE_API_KEY` | `sk_test_…` or a restricted `rk_test_…` in `.env.local`. The restricted one runs every money flow, and `scripts/stripe-listen.sh` refuses it: the Stripe CLI wants Debugging Tools Write | unset | Secret Manager `doula-cloud-stripe-api-key`. The live one is a restricted key (`rk_live_…`), holding only the permissions listed on [#2407](https://github.com/markgoho/doula-cloud/issues/2407#issuecomment-8056857014): a new Stripe call adds its permission to that list and to the key |
| `STRIPE_PUBLISHABLE_KEY` | `pk_test_…` in `.env.local` (`stripe config --list` shows it as `test_mode_pub_key`). Optional locally: without it the portal pay route answers `409` "Online payment isn't set up yet." | unset | Required: on Cloud Run (`K_SERVICE` is set) with `STRIPE_API_KEY` set, the BFF refuses to start without it ([#2437](https://github.com/markgoho/doula-cloud/issues/2437)). The Sandbox `pk_test_…`, a literal in `terraform/cloud_run.tf`, since the value is public by design ([#1572](https://github.com/markgoho/doula-cloud/issues/1572)). It must come from the account that holds `STRIPE_API_KEY`, and the cutover to the live account swaps it for `pk_live_…` in the same change that swaps the secret key ([#2384](https://github.com/markgoho/doula-cloud/issues/2384)) |
| `STRIPE_MODE` | unset, or `test`. Optional locally, but the BFF refuses to start on a live key whenever `K_SERVICE` is unset, so a laptop never runs on the live account | unset | `test` until the cutover to the live account, then `live` in the same change that swaps the keys. Required: on Cloud Run (`K_SERVICE` is set) the BFF refuses to start without it. Plain env var, set out of band first, `gcloud run services update doula-api --update-env-vars STRIPE_MODE=test`, and declared in `terraform/cloud_run.tf` with the same value ([#2361](https://github.com/markgoho/doula-cloud/issues/2361)). Whenever `STRIPE_API_KEY` is set, the BFF reads its mode from the prefix (`sk_test_`/`rk_test_` or `sk_live_`/`rk_live_`; any other prefix refuses to start), refuses a `STRIPE_PUBLISHABLE_KEY` in the other mode and a `STRIPE_MODE` that disagrees, and every Stripe webhook route answers `400` to an event whose `livemode` is the other mode |
| `STRIPE_CREDIT_PRICE_ID` | `price_…` in `.env.local` | unset | plain env var |
| `STRIPE_WEBHOOK_SECRET` | the `stripe listen` secret | unset | Secret Manager `doula-cloud-stripe-webhook-secret` |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | the same `stripe listen` secret | unset | Secret Manager `doula-cloud-stripe-connect-webhook-secret` |
| `STRIPE_ACCOUNT_WEBHOOK_SECRET` | the same `stripe listen` secret | unset | Secret Manager `doula-cloud-stripe-account-webhook-secret` |
| `STRIPE_SANDBOX_API_KEY`, `STRIPE_SANDBOX_PUBLISHABLE_KEY`, `STRIPE_SANDBOX_CREDIT_PRICE_ID`, `STRIPE_SANDBOX_WEBHOOK_SECRET`, `STRIPE_SANDBOX_CONNECT_WEBHOOK_SECRET`, `STRIPE_SANDBOX_ACCOUNT_WEBHOOK_SECRET` | unset: every Practice is on the one account above | unset | the Sandbox's own values, for a Practice for testing ([below](#a-practice-for-testing-stays-on-the-sandbox)). All six or none, and required once `STRIPE_API_KEY` is live |
| `GCP_PROJECT_ID` | `doula-cloud` | same | ambient |
| `STORAGE_EMULATOR_HOST` | the compose `gcs` service | same | unset (real GCS) |
| `GCS_ATTACHMENTS_BUCKET` | `doula-cloud-e2e-attachments` | same | `doula-cloud-attachments`, a real bucket in `us-central1`, uniform access, public access prevention enforced |
| `VAPID_PUBLIC_KEY` / `VAPID_SUBSCRIBER` | throwaway keypair in `stack.ts` | same | `VAPID_PUBLIC_KEY` plain env var, `VAPID_SUBSCRIBER=mailto:admin@doula.cloud` (not `mg.doula.cloud`: that domain has no inbound MX, see [Mailgun](#mailgun)) |
| `VAPID_PRIVATE_KEY` | throwaway keypair in `stack.ts` | same | Secret Manager `doula-cloud-vapid-private-key` |
| `MAILGUN_API_KEY` | `e2e-mailgun-key`, set by `stack.ts` -- the sandbox mailbox does not check it | same | Secret Manager `doula-cloud-mailgun-api-key` |
| `MAILGUN_DOMAIN` | `sim.doula.cloud`, set by `stack.ts` -- the domain every persona's and every fixture's address sits under | same | `mg.doula.cloud`, plain env var |
| `MAILGUN_API_BASE` | the sandbox mailbox's origin, set by `stack.ts` (#764) | same | unset -- `mail.NewMailgunSender` keeps its `https://api.mailgun.net` default |
| `NOTIFICATION_WORKER_SECRET` | `e2e-worker-secret`, set by `stack.ts`; matched against the `X-Internal-Secret` header on calls to any of the `/api/internal/**/process-*` endpoints and to `/api/internal/outboxes/drain` | same | **unset, deliberately ([#1183](https://github.com/markgoho/doula-cloud/issues/1183))** — the local and end-to-end mechanism only, since ADR-0037 made the deployed boundary a caller identity. Unset refuses the `X-Internal-Secret` header outright, so the deployed service has no shared-string path into `/api/internal/**` at all. The Secret Manager secret `doula-cloud-notification-worker-secret` is being removed from the project ([#1192](https://github.com/markgoho/doula-cloud/issues/1192)): nothing has read it since #1183, Terraform's configuration no longer declares it, and a human `apply` — outstanding — deletes the shell |
| `INTERNAL_OIDC_AUDIENCE` | unset (the end-to-end stack mints no tokens) | unset | `https://doula-api-850855848778.us-central1.run.app` — the raw Cloud Run **base** URL, the `aud` every internal caller's OIDC token must carry (ADR-0037), plain env var. Both Scheduler jobs and every Cloud Tasks nudge set their `audience` to exactly this string; leaving it to either service's default gives the full target URI, path included, and a 401 (#1183) |
| `INTERNAL_OIDC_CALLERS` | unset | unset | `internal-caller@`, `doula-api-runtime@` and `github-action-733741680@` — comma-separated service account emails whose ID tokens `/api/internal/**` accepts (#1183): the Scheduler jobs' caller, `doula-api`'s own runtime account, which is what its Cloud Tasks nudges arrive as, and the deploy identity, which `firebase-hosting-merge.yml` presents a token for at `verify-pages`. Plain env var; an empty list accepts nobody |
| `INTERNAL_OIDC_SERVICE_ACCOUNT` | unset (nothing local enqueues a real task) | unset | `doula-api-runtime@doula-cloud.iam.gserviceaccount.com` (#1183) — the account Cloud Tasks mints each nudge's OIDC token for, which is the account the service itself runs as. Unset falls back to sending `X-Internal-Secret`, which is what the local stack does |
| `MAILGUN_WEBHOOK_SIGNING_KEY` | `e2e-mailgun-signing-key`, set by `stack.ts` on both the BFF and the mailbox, which signs its bounce and complaint webhooks with it | same | Secret Manager `doula-cloud-mailgun-webhook-signing-key`, set (#743) -- Mailgun's `permanent_fail` and `complained` webhooks point at the deployed endpoint |
| `STEDI_API_KEY` | unset: the BFF wires `clearinghouse.Fake`, which answers every call from what a test scripted or a plain default and calls nothing real | unset (same fake) | Secret Manager `doula-cloud-stedi-api-key`, bound to `doula-api` in `terraform/cloud_run.tf` ([#3482](https://github.com/markgoho/doula-cloud/issues/3482)); today a Stedi test key. While unset on Cloud Run (`K_SERVICE` is set) every clearinghouse call fails as `not_configured` and the webhook refuses every delivery: the service boots, and never wires a fake that accepts anything. See [The clearinghouse](#the-clearinghouse-stedi) |
| `STEDI_MODE` | unset, or `test`. Required whenever `STEDI_API_KEY` is set; the BFF refuses to start without it, on any other value, and on `production` anywhere but Cloud Run | unset | `production` in `terraform/cloud_run.tf` since the production key (#3482). Plain env var. A webhook event stamped for the other account is answered `400` |
| `STEDI_WEBHOOK_SECRET` | unset locally; a test posts a delivery signed with its own secret | unset | Secret Manager `doula-cloud-stedi-webhook-secret`, the `whsec_…` signing secret of the event destination, bound in `terraform/cloud_run.tf` (#3482). Empty refuses every delivery, never accepts one |
| `NOTIFICATION_TASKS_QUEUE` | unset (no real `tasknudge.CloudTasksEnqueuer` is constructed in `routes()` tests, which inject `tasknudge.FakeEnqueuer` instead) | unset | the Cloud Tasks queue's full resource name, `projects/doula-cloud/locations/us-central1/queues/doula-cloud-notification-nudge`, plain env var |
| `NOTIFICATION_TASKS_TARGET_BASE_URL` | unset | unset | the same raw Cloud Run URL `gcloud run services describe` reports (see [Deployed webhook endpoints](#deployed-webhook-endpoints)), plain env var |
| `GITHUB_DISPATCH_TOKEN` | unset (nothing local fires a real deploy) | unset | Secret Manager `doula-cloud-github-dispatch-token`, a fine-grained personal access token scoped to `markgoho/doula-cloud` with **Contents: write** |
| `GITHUB_FEEDBACK_TOKEN` | unset -- `main.go` wires `feedback.NewFakeIssueCreator()` instead (#1524, #1500's resolution) | unset, same fake as local | Secret Manager `doula-cloud-github-feedback-token`, a second fine-grained personal access token scoped to `markgoho/doula-cloud-feedback` alone with **Issues: write**. Created 2026-10-01, **expires 2027-10-01** ([#1529](https://github.com/markgoho/doula-cloud/issues/1529)): before then, regenerate it at <https://github.com/settings/personal-access-tokens>, add the new value as a new version of the secret, and deploy a new revision so `latest` resolves again. Unset falls back to the same fake -- a lapsed or missing token dead-letters the row rather than failing a deploy |
| `STRIPE_API_KEY` | the refund, and the check of a Terms version's Price; with the emulator and no key, an in-memory fake | unset |
| `STRIPE_SANDBOX_API_KEY` | the refund for a Practice for testing. Required once `STRIPE_API_KEY` is live | unset: that refund uses `STRIPE_API_KEY` |
| `STRIPE_CREDIT_PRICE_ID` | a Price on the credit Product, which legal publish finds a version's Price beside | unset |
| `E2E_LEGAL_VERSIONS` | versions appended to the shipped history, refused outside the stack (`stackswitch.Legal`) | one material Privacy Policy version, `OPS_LEGAL_VERSION` in `app/e2e/stack.ts`, which ops's walk publishes |
| `GITHUB_FEEDBACK_REPO` | unset | unset | `markgoho/doula-cloud-feedback`, plain env var |
| `QA_OPENROUTER_API_KEY` | unset: the BFF wires `question.FakeModel`, which gives stand-in answers and calls nothing | unset, same fake as local | Secret Manager `doula-cloud-qa-openrouter-api-key`, bound to `doula-api` alone in `terraform/cloud_run.tf` ([#4583](https://github.com/markgoho/doula-cloud/issues/4583)): the OpenRouter key that pays for the Q&A alone, with its own $50 limit. While unset on Cloud Run (`K_SERVICE` is set) every question fails with one line and is kept as a failure |
| `QA_SOURCE_URL` | unset: the BFF answers from the sample built into `api/internal/question` | unset | unset: `https://doula.cloud/ask-source.json`, which is the value. The site's build writes that file and the BFF reads it again every ten minutes ([#4573](https://github.com/markgoho/doula-cloud/issues/4573)) |
| `OPS_BASE_URL` | ops/'s dev origin, set by `stack.ts` | same | `https://ops.doula.cloud`, plain env var. A Feedback issue's body links to `<OPS_BASE_URL>/feedback/<id>`, where the piece is read in ops (#2478). Declared in `terraform/cloud_run.tf` by #2472; live once the founder applies it (docs/infrastructure.md, "Bringing up `doula-ops`") |
| `E2E_CLOCK_FOLLOWS_SIM_OFFSET` | `1`, set by `stack.ts` (#1833): the BFF's clock is real time plus `sim.offset_row`'s delta, read again on each call, so a simulation jump moves `clock.Now(ctx)` as it moves the database's `now()` | same | **never set.** `api/internal/stackswitch` refuses to start the process when it is set unless `FIREBASE_AUTH_EMULATOR_HOST` is set and the database carries the `sim` schema. Cloud Run has neither: the emulator does not exist there, and `simclock` installs the schema only into a database that has never seen a migration |
| `E2E_LEGAL_VERSIONS` | unset at start. `terms-agreement.e2e.ts` restarts the BFF with it (`restartAPI`), a JSON list of versions to append to the shipped Terms and Privacy Policy history (`document`, `effective`, `material`, `change`), so a spec can publish a material version without a change to `api/internal/legal/legal.go` | same | **never set**, behind the same gate as the row above |
| `E2E_CLEARINGHOUSE_SEAM` | `1`, set by `stack.ts` with `STEDI_WEBHOOK_SECRET` (#3477): mounts `/api/e2e/clearinghouse/script` and `/calls`, which let a spec script the clearinghouse Fake and read what it was asked. A spec that scripts it runs in the clock project, alone, since the Fake is one queue for the stack | same | **never set**, behind the same gate as the clock row above, and refused unless the clearinghouse client is the Fake (so never on Cloud Run) |
| `E2E_CONNECTED_ACCOUNTS` | `1`, set by `stack.ts` (#4663): a Stripe account whose id starts `acct_e2e_` reads as connected, card payments and payouts active, with no call to Stripe (`stackswitch.ConnectedAccounts`). Any other account is still read from Stripe. `connectStripeAccount` (`app/e2e/stripeAccount.ts`) makes one up and delivers the event Stripe would send, signed with `STRIPE_ACCOUNT_WEBHOOK_SECRET`, which `stack.ts` sets when `.env.local` does not | same | **never set**, behind the same gate as the clock row above |
| `E2E_REPEATABLE_IDS` | unset, so ids are random. Set to `1` before a stack starts (#4660), the database's `gen_random_uuid()` counts instead of drawing at random (`simclock repeat-ids`), the BFF takes its own ids from that count (`stackswitch.IDs`), and `stack.ts` counts for the rows it writes itself (`app/e2e/repeatableIds.ts`), so one seed gives every record the same id on every cold start. The picture command sets it | unset | **never set**, behind the same gate as the clock row above. A Staff Invitation's token comes from the same generator, so with it on anyone could work one out |
| `SEED_PRACTICE_NAME`, `SEED_ADDRESS_DOMAIN` | unset: the demo Practice is Rooted Birth Collective, and the seeds' people have addresses at `sim.doula.cloud`. The picture command (`bun run --cwd app help:pictures`, #4662) sets both, because its pictures are public: Lantern Street Doulas, and `people.doula.cloud`, which must never be given a mail record. Set the first to Rooted Birth Collective to see the command refuse | unset | never read; only the seeds in `app/scripts/` read them |
| `CHROMIUM_PATH` | the browser the picture command uses, for a machine without the one Playwright downloads. A cloud thread has one at `/opt/pw-browsers/chromium` | unset | never read |
| `E2E_ADDRESS_RATE_LIMIT_SCALE` | `10`, set by `stack.ts` (#1858): every per-address rate-limit cap (`ratelimit.IPRule`) is multiplied by it, since every request the suite makes arrives from `127.0.0.1` and one pass makes more than 50 signups. No other dimension is scaled | same | **never set**, behind the same gate as the clock row above, so the deployed caps are the ones `api/internal/staffauth/mount.go` and its neighbors state |

## The marketing site's build

The site deploy never reads the database (#3341). `.github/workflows/practice-pages.yml` does, and hands the site a bundle.

- **`bundle`.** `practice-pages.yml` runs `bun scripts/sync-practice-pages.ts bundle <file>` and uploads the file to `gs://doula-cloud-site-data/practice-pages.json`, one object replaced in one upload. The file holds every Practice that published a page (#441), and every Practice whose request link is on and whose standing is `active` (#3178, ADR-0070), as `{format, pages, requestLinks}`. It runs after `migrate` on a trunk push touching `api/db/migrations/**` or the script, on the BFF's `practice-page-published` dispatch (#443), daily at 00:07 UTC so a Practice entering her deletion window drops off, and by hand. It then starts a site deploy.
- **`unpack`.** The site deploy downloads the bundle and runs `bun scripts/sync-practice-pages.ts unpack <file>`, which rewrites `site/practice-pages/<slug>.json` and `site/request-links/<slug>.json` from scratch; the build prerenders `p/<slug>.html`, `p/<slug>/request.html` and `p/<slug>/request/sent.html` from them. A link turned off, or a Practice in her deletion window, has no file and so no page.

| Variable | Local | `practice-pages.yml` |
| --- | --- | --- |
| `DATABASE_URL` | unset | built from Secret Manager `doula-cloud-pg-site-builder-dsn`, dialed through the Cloud SQL Auth Proxy on `127.0.0.1:5432` |

**Nothing connects "if it can".** `unpack` prunes before it writes, because that is the only way a Practice who switches back to her own website loses her page. So "no data" and "could not read the data" must never produce the same output — every live page deleted, against a Stripe review #382 established is ongoing. `bundle` fails with no `DATABASE_URL`; `unpack` fails on a missing, empty or unparsable bundle, or one whose `format` is not the script's `BUNDLE_FORMAT`; and the deploy's build/deploy split means a failed build uploads no artifact and the live site stays exactly as it was. A local `bun run build` runs neither, so a local build has no Practice pages unless you unpack a bundle yourself.

`HELP_TEST_BUILD=true` is set by `bun run --cwd site build:help` alone, and by nothing in CI: that build goes to `site/.svelte-kit/help-test-build/` (`site/buildFolder.ts`), for looking at Help's pages while `site/build/` stays as it was.

The DSN belongs to `site_builder_login`, a Cloud SQL user created for this and granted `site_builder` — 00046's role, which holds `SELECT` on five tables, and on `practice_request_links` since 00190, and no write grant at all. The bundle job's credential can read what is about to be published and change nothing. The name mirrors `app_runtime_login`, which is granted `app_runtime` the same way.

**The bundle starts after `migrate` (#3204, #4875).** The query reads tables a migration in the same push may have just granted `site_builder`. So a push doesn't start `practice-pages.yml`: `ci.yml`'s `practice-pages` job does, with the pushed commit, once `migrate` has succeeded, when the range `changes` classified holds a migration, the script or the workflow. No machine waits. A failed `migrate` starts no bundle and leaves the CI run red, and the next trunk run that passes starts it, since the range still holds the change. The same goes for a CI run canceled by a newer push (#1207). A publish from the app, the daily run and a run by hand start at once from the head of trunk. One of those can fail if it lands between a merge and that merge's `migrate`; the bundle that `ci.yml` starts right after includes what it missed. `scripts/practice-pages-order.test.ts` holds this order (#4121).

### The legislation snapshot (#3242)

`/doula-legislation` reads `site/src/lib/data/legislation.json`, which is never committed. `legislation.yml` writes it once a week with `scripts/legislation.ts` and commits it to the `data/legislation` branch, one file and one commit a week; the merge deploy's build copies the newest one in before it builds. A local build, or a pull request's, has no file, so the hub says the first check has not run and is noindexed. To build locally with real bills, run `git fetch origin data/legislation` and then `git show FETCH_HEAD:legislation.json > site/src/lib/data/legislation.json`.

| Variable | Local | Weekly sync |
| --- | --- | --- |
| `LEGISCAN_API_KEY` | unset, unless you run the script by hand | Secret Manager `doula-cloud-legiscan-api-key`, read by `legislation.yml` through its own `*_deploy_accessor` grant |
| `OPENROUTER_API_KEY` | unset, unless you run `scripts/legislationSummaries.ts` or `scripts/help-first-read.ts` by hand; the daily Help run (#4680) is in a cloud thread, whose own proxy signs the calls | Secret Manager `doula-cloud-openrouter-api-key`, read the same way; a run without it skips the summaries (#3304) |
| `HUD_USER_API_TOKEN` | unset, unless you run `scripts/nyc-zips.ts` by hand (see "The NYC ZIP list" below) | Not read by the weekly sync: Secret Manager `doula-cloud-hud-user-api-token`, read once a month by `nyc-zips.yml` through its own `*_deploy_accessor` grant (#3892), the fifth secret CI reads that way |

**The key** is a free LegiScan API key: sign in to a LegiScan account and fill in the API form at <https://legiscan.com/legiscan>. The free public key allows 10,000 queries a month (the API request form, read 2026-12-12). A weekly run reads only new bills, bills whose change_hash moved, and open bills the search no longer returns once every four weeks; it refuses to spend more than 1,500 bill reads, or 5,000 on the first run. LegiScan's public API data is licensed CC BY 4.0, which is why each page credits it. The secret's shell and grant are in `terraform/secrets.tf`; the version is added by hand, without the key passing through the shell's history: `gcloud secrets versions add doula-cloud-legiscan-api-key --project doula-cloud --data-file=-`, then paste the key and press Ctrl-D.

**The summaries** (#3304) are written by `scripts/legislationSummaries.ts`, which reads each bill's newest text with LegiScan's `getBillText` and asks `deepseek/deepseek-v4.1-flash-1017`, through OpenRouter, for a short summary of what the bill does about doulas and an impact line on what it would mean for doulas in that place; the model won a blind test of seven, Claude's among them, on 2026-12-12, at about a quarter of a cent a bill. A bill is summarized once, and again only when LegiScan has a new text of it or `PROMPT_VERSION` is raised, so a weekly run makes a call for new bills and amended ones only. The key is an OpenRouter API key, created at <https://openrouter.ai/settings/keys>; add its version the same way as LegiScan's: `gcloud secrets versions add doula-cloud-openrouter-api-key --project doula-cloud --data-file=-`, then paste the key and press Ctrl-D.

### The NYC ZIP list (#3709)

New York Medicaid pays a doula more for a Client whose ZIP code is in New York City. `scripts/nyc-zips.ts` writes that ZIP list into the New York `regionRule` in `api/internal/payerrates/rates.json`, from the latest quarter of HUD's USPS ZIP Code Crosswalk. The rule:

- **A ZIP in one county** is NYC when that county is the Bronx, Kings, New York, Queens or Richmond.
- **A ZIP in several counties** belongs to the county with the most of its residential addresses (HUD's `res_ratio`).
- **A ZIP with no residential address** belongs to the county with the most of its addresses of every kind (`tot_ratio`). The same ratio breaks a tie, and a tie on both stops the script.
- **A ZIP HUD leaves out** is NYC when New York State's 2007 ZIP-county file (<https://data.ny.gov/d/juva-r6g2>) puts it in the five counties only. HUD says a ZIP that serves only PO boxes is not in its files, and a Client can have one as a mailing address. These ZIPs are a separate area in the `regionRule`, with that file as its `source`.

**`nyc-zips.yml` keeps it current ([#3892](https://github.com/markgoho/doula-cloud/issues/3892)).** On the 8th of each month it reads HUD's latest quarter and compares the ZIPs with trunk's. HUD publishes each quarter on no fixed day, so a monthly run finds one within about a month. What it does next:

| The comparison | What the job does |
| --- | --- |
| The same ZIPs | Nothing. It closes its own open issue, if there is one |
| ZIPs added only | Pushes the new `rates.json` and its two copies to a `chore/nyc-zips-<hash>` branch, and opens an assigned issue with the ZIPs and one command, which opens the pull request and queues its merge on green |
| A ZIP removed, or a ZIP added that crosses the city line | The same, but the issue says that it waits for a person, and its command opens the pull request without queueing the merge |
| A tie, or more than a tenth of the list gone | Pushes nothing. The issue names what a person must decide |
| HUD or data.ny.gov refuses or is down | Fails, and `trunk-red.yml` opens an issue |

One pending change has one issue: a later month updates it rather than opening another. Close it as **not planned** to decline a change, and the job does not raise that change again. If a split ZIP changed sides, update open question 11 in [`ny-medicaid-claims-route.md`](research/ny-medicaid-claims-route.md) in the same pull request.

**Why an issue and not a pull request.** This repository does not let a workflow's own token open a pull request, and GitHub holds the checks of one opened that way until a person approves them. Checks from a `workflow_dispatch` run do not count toward the trunk ruleset ([GitHub's troubleshooting page](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks), read 2026-12-22). A pull request that a person's `gh` opens runs them all. A fine-grained token for this repository alone, with Contents and Pull requests write, would let the job open it.

**What notices a job that stopped.** The rule has no `recheckBy`: the job cannot write to trunk, so it could not move one. Instead the `scheduled-alive` job in the nightly CI run fails when the workflow is disabled, or when its last successful run on trunk is more than 45 days old. A failed nightly run opens a `trunk-red` issue.

**To run it now:** `gh workflow run nyc-zips.yml`. **To run the script by hand**, from the repository root:

1. Run `HUD_USER_API_TOKEN="$(gcloud secrets versions access latest --secret doula-cloud-hud-user-api-token --project doula-cloud)" bun scripts/nyc-zips.ts`. It prints the quarter, the ZIPs added and removed, and each split ZIP with its shares, and moves the rule's `source` and the two sources' `checked` dates.
2. Run `bun run --cwd app sync-payer-rates`.
3. Commit `rates.json` and its two copies in one PR, with the printed changes in the body.

The token comes from a HUD USER account (<https://www.huduser.gov/hudapi/public/register>); if HUD answers 401, create a new one there and add it as a new version of the secret.

### What each payer needs an enrollment for (#3868)

Each payer with a clearinghouse id in `api/internal/payerrates/rates.json` carries four fields of [Stedi's public payer list](https://payers.us.stedi.com/2024-04-01/public/payers) under `clearinghouse.transactionSupport`: `eligibilityCheck`, `claimStatus`, `professionalClaimSubmission` and `claimPayment`. The BFF reads them to decide whether a missing enrollment holds a Claim, an eligibility check or a status check back, and what Billing setup asks for. A field that is absent counts as `ENROLLMENT_REQUIRED`.

**`payer-support.yml` watches the list.** Each Monday it compares the four fields with Stedi's. A difference, or a payer that has left the list, opens or updates one assigned issue with the label `payer-support`, which names the payer, the field and both values. The run after the fix closes it. The list is public, so the job holds no secret. A failed run opens a `trunk-red` issue, and the `scheduled-alive` job in the nightly CI run fails when the last successful run is more than 15 days old. To compare by hand: `bun scripts/payer-support.ts`.

### The sources of the claims rules

`api/internal/payerrates/rules.json` is the inventory of every rule the claims code applies: what it is, where, what source backs it, and the tag that says how well ([`claims-rules-provenance.md`](research/claims-rules-provenance.md) is written from it). `claims-sources.yml` ([#3703](https://github.com/markgoho/doula-cloud/issues/3703)) watches the sources. It uses the workflow's own token and no secret.

Each Monday it fetches every page that `rules.json` or `rates.json` names, once, with a browser's `User-Agent` and nothing that names us. A PDF or a spreadsheet is compared by its bytes, and a PDF saved again with the same words is not a change. A web page is compared by its text, without its menus. No model reads anything.

| What it finds | What it does |
| --- | --- |
| A page with no last copy | Records a copy. The first run does this for all of them |
| A page that changed | Opens an assigned issue with the label `claims-source`, which names the rules that rest on it and each quote that is gone. One open issue for each page: a later change updates it. A person closes it |
| A document on a watched index page that the inventory does not list | Opens one issue for that index page, and closes it once each document is a source or is set aside with a reason |
| A page it could not read, after three tries | Keeps the last copy, finishes the rest, then fails, and `trunk-red.yml` opens an issue |

**The copies** are on the `data/claims-sources` branch, one commit for each run: `sources.json` has a hash for each page and the quotes found on it, and `text/` has the text of a government's own pages, so a commit there shows what changed. The text of any other site is not kept, because this repository is public.

**A page that refuses a job** is listed under `watch` in `rules.json` as `manual`, with the reason and a `recheckBy` day. The job does not ask for it. The api tests fail once that day has passed, and the fix is to read the page in a browser, check its rules, and move the day.

**To run it now:** `gh workflow run claims-sources.yml`. **By hand**, with no issue and no push: `bun scripts/claims-sources.ts <folder of the last copies> <folder to write>`; a folder that does not exist counts as no last copy. If the workflow has not passed for 15 days, the `scheduled-alive` job in the nightly CI run fails.

### Payments compared with the rules

`claim-differences.yml` ([#3703](https://github.com/markgoho/doula-cloud/issues/3703)) asks the API each Tuesday what payers settled differently from the amount the rules expected. The API route is `POST /api/internal/claims/recurring-differences`, with the guard every internal route has: the workflow proves itself with its own Google identity and holds no secret.

**What is compared.** For each line of the newest paid version of a Claim, what the payer paid and what it left to the Client, together, against the expected amount on the line. Where the payer states an allowed amount above that, the allowed amount is used. A payment the payer took back, a withdrawn Claim and a Practice for testing are left out.

| What a line shows | What it counts as |
| --- | --- |
| The payer settled the expected amount | As expected |
| Less, or more | A difference, held against the rules that produced the amount |
| The charge is no more than the expected amount and was paid whole, with no higher allowed amount | Cannot tell. A payer pays the lower of its rate and the charge, so a rate that is too low hides itself |
| No expected amount on file | Cannot tell |

**Which rule.** A reason code that speaks against a rule names it: each rule in `rules.json` lists its codes under `against`. Without one, an amount that is the payer's rate for another region names the region rules and the rate rules, and any other amount names the rate rules. A denial that no rule answers for is counted in the run's summary and opens nothing.

**What recurring means.** The same payer, service code, direction and rules on at least 3 Claims in at least 2 Practices, or on 6 Claims in one Practice, among payments of the last 90 days.

**What it opens.** One assigned issue with the label `claim-differences` for each, which names the rules, the amounts, the payer's codes and how many Claims. Nothing in it names a Practice, a Client or a Claim, because this repository is public. A later run updates it, and closes it when the difference is gone. Closed as not planned, it stays closed. Closed as completed, it opens again only for a payment that arrived after that day.

**To run it now:** `gh workflow run claim-differences.yml`. A failed run opens a `trunk-red` issue, and the `scheduled-alive` job fails when none has passed for 15 days.

### The claims the code builds, in Stedi's test mode

`stedi-test-claims.yml` ([#3703](https://github.com/markgoho/doula-cloud/issues/3703)) runs each Wednesday. It builds one claim of each kind through a Practice, a draft and a send, as the app does, and files it through the real adapter: a group, a Doula who bills alone, a video Visit, a phone Visit, a late claim with a delay reason, a correction and a void. A claim that Stedi refuses fails the run and opens a `trunk-red` issue. The failed test names the payer and the kind.

**The schedule sends 7 claims: each kind once, to New York Medicaid (`MCDNY`)** ([#4192](https://github.com/markgoho/doula-cloud/issues/4192)). `TestWeeklyFilings_AreNoMoreThanTheFounderAllows` fails if the count goes up. No payer receives one. [Stedi](https://www.stedi.com/docs/healthcare/test-claims-workflow): "You can submit test claims to any payer. For each test claim, Stedi applies our entire catalog of edits and repairs (including any payer-specific edits)", and it does so "without sending any data to the payer".

**The price of a test claim is not confirmed.** Stedi's price list says test mode is free. Its page on what it bills for claims makes no exception for a test, and its test-mode page says it may limit or turn off test traffic. At $0.30 a claim, the worst case, the schedule costs $2.10 a week. The question for Stedi is Q-STEDI-4 in [`claims-rules-provenance.md`](research/claims-rules-provenance.md#questions-to-ask).

**To check the other payers,** a person starts `gh workflow run stedi-test-claims.yml -f all_payers=true`. It sends one claim to Stedi's test payer (`STEDI`) and one to each plan with a clearinghouse id in `rates.json`, in place of the seven: 13 claims, $3.90 at worst. Do it after a payer is added or what a claim says changes. The first refusal ends the run, so fix that payer's before you start it again.

**Every value is synthetic.** The Practice, the Client and the Visits are the test suite's. The NPI is Stedi's mock `1999999984` and the subscriber its mock `Jane Doe`.

**It cannot use the production key.** The test key is version 1 of `doula-cloud-stedi-api-key`, and `latest` is the production key. A Stedi key does not show which one it is, so three things hold the line:

1. The workflow's grant in `terraform/secrets.tf` has a condition that names version 1. Google Cloud refuses any other version.
2. The workflow pins version 1, runs only from trunk, and sets `STEDI_MODE=test`, without which the test stops before the first request.
3. Every request passes through `testClaimsOnly` (`api/internal/claim/testmode_test.go`), which refuses any request that is not a claim. The late claim goes first, marked `usageIndicator` `T`, and no other goes out until Stedi has accepted it. [Stedi documents](https://www.stedi.com/docs/healthcare/api-reference) a `403` for that mark under a production key: "Production API keys can only submit production claims". The first refusal ends the run.

**What remains.** Only Stedi's older endpoint, which takes the late claim, has the mark. The current one refuses it as an unknown property, so the other six kinds are tests by the key alone. If version 1 were a production key and Stedi took the marked claim all the same, they would go to the payers they name, for a made-up person.

**A refusal says why.** The log has Stedi's whole answer, which is safe only because every value is synthetic. In production, the reason kept with a failed send names the fields Stedi's schema refused and never its words, which can repeat a Client's details.

**It leaves one of each a day at most.** The Idempotency-Key is made from the day and the claim's content, so a second run on the same day files nothing new.

**What it does not prove:** an enrollment and a real-time status check, which Stedi's test mode does not have, and an edit that the payer keeps and Stedi does not.

**To run the seven now:** `gh workflow run stedi-test-claims.yml`.

### `PUBLIC_ORIGINS` is not `EXPECTED_ORIGINS`

`csrf.WrapWithPublic` checks a state-changing request's `Origin` against `EXPECTED_ORIGINS` for every route except `/api/public/**`, and against `PUBLIC_ORIGINS` for that prefix alone ([ADR-0070](adr/0070-a-practices-request-link-is-built-as-an-exception-to-the-feature-rule.md)). Neither list admits the other's origin: the marketing site posts the request form to the public endpoint and to nothing else, so a Lax `__session` cookie that rides a post from `https://doula.cloud` still reaches no app route. `https://doula.cloud` is never added to `EXPECTED_ORIGINS`. A request with no `Origin` header passes both checks, as it always has; the public handler reads no cookie. The post reaches the BFF through the one rewrite on the `site` Hosting target in `firebase.json`, `/api/public/**` to `doula-api` (#3178). App and ops no longer carry a Hosting target: `doula-api` and `doula-ops` serve their static bundles and `/api/*` themselves, behind the external Application Load Balancer for `app.doula.cloud` and `ops.doula.cloud` ([#3716](https://github.com/markgoho/doula-cloud/issues/3716), ADR-0056 as amended).

### `APP_BASE_URL` is not `EXPECTED_ORIGINS`

They hold the same string in all three environments today, and they are still two variables. `EXPECTED_ORIGINS` is a list the CSRF check compares an inbound `Origin` header against. `APP_BASE_URL` is one string the BFF concatenates redirect targets onto: Checkout returns to `/practices/{id}/settings/credits?checkout=success|canceled`, and the Connect Account Link returns to `/practices/{id}/settings/payments?connect=return|refresh`. A tunneled local walk needs `APP_BASE_URL` overridden and `EXPECTED_ORIGINS` left alone.

`EXTRA_EXPECTED_ORIGINS` is read by `app/e2e/stack.ts` alone, never by the BFF: a comma-separated list the local stack appends to the `EXPECTED_ORIGINS` it hands the BFF. It is unset everywhere by default. Setting it to other loopback origins of the same dev server (`http://127.0.0.1:5773,http://dee.localhost:5773`) lets one browser hold a different sign-in on each, which is how several persona walks run at the same time on one stack.

## The Staff password policy (Identity Platform)

A Staff password is 15 characters or more, with no composition rule, and Identity Platform enforces it ([#1538](https://github.com/markgoho/doula-cloud/issues/1538), [ADR-0026's amendment](adr/0026-two-populations-two-sign-in-methods-and-one-token-table.md)). The number is written once in `app/src/lib/passwordRule.ts` (`MIN_PASSWORD_LENGTH`) and once in `api/internal/staffauth/reset.go` (`minPasswordLength`), which refuses a short password on the reset path before the Admin SDK sees it.

**Terraform does not own the policy.** The `google` provider's `google_identity_platform_config` has no password-policy block, and [`docs/infrastructure.md`](infrastructure.md) already keeps Identity Platform's configuration out of Terraform ([ADR-0034](adr/0034-terraform-owns-the-shape-not-the-image-and-apply-stays-off-ci.md)). The policy is a one-time `PATCH` on the project's admin config. Before #1538 the live project returned `passwordPolicyConfig: null`, which is Identity Platform's default of six characters. `ENFORCE` makes the provider refuse a shorter password at account creation and at a password change; `forceUpgradeOnSignin` is left off, so no existing account is forced to change anything.

```sh
curl -X PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/doula-cloud/config?updateMask=passwordPolicyConfig" -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "X-Goog-User-Project: doula-cloud" -H "Content-Type: application/json" -d '{"passwordPolicyConfig":{"passwordPolicyEnforcementState":"ENFORCE","passwordPolicyVersions":[{"customStrengthOptions":{"minPasswordLength":15,"maxPasswordLength":4096}}]}}'
```

Read it back; the response must show `ENFORCE` and `minPasswordLength` of 15, with no `containsLowercaseCharacter`, `containsUppercaseCharacter`, `containsNumericCharacter` or `containsNonAlphanumericCharacter`:

```sh
curl "https://identitytoolkit.googleapis.com/admin/v2/projects/doula-cloud/config" -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "X-Goog-User-Project: doula-cloud"
```

**The Auth emulator cannot enforce it.** The e2e stack's and the local stack's emulator (firebase-tools 15) hardcodes a six-character minimum in `operations.js` and its `PATCH` on the project config accepts no `passwordPolicyConfig` (the v2 admin route answers 404; probed for #1538). So the rule is covered in the browser and on the BFF instead: `passwordRule.spec.ts` for the number, the three screens' specs (`signup`, `accept-invite`, `reset-password`) for the hint and the refusal before a request leaves, `formErrors.spec.ts` for the provider's own refusal in the same words, and `TestSpendResetHandler_PasswordTooShort` for the BFF. The e2e fixtures use passwords that pass the rule, so a run against a stricter emulator would not break.

## The common-password list

A Staff password on a list of commonly used passwords is refused on the three screens that set one ([#1539](https://github.com/markgoho/doula-cloud/issues/1539), ADR-0026's amendment for #1493). Identity Platform's password policy has no such list, so the check is the product's own.

**Where it comes from.** [SecLists](https://github.com/danielmiessler/SecLists) (MIT), pinned to one commit, from three files under `Passwords/Common-Credentials/`: `100k-most-used-passwords-NCSC.txt`, `xato-net-10-million-passwords-1000000.txt` and `Pwdb_top-1000000.txt`. Only an entry of 15 characters or more is kept, because a shorter one is already refused for its length; entries are lowercased, kept to printable ASCII, and a cracking tool's `$HEX[...]` encoding is dropped. The result is about 16,000 entries and 280 KB of text, about 130 KB compressed.

**Where it lives.** Two copies of the same bytes: `app/src/lib/commonPasswords.txt`, which the browser loads as a chunk of its own on `/signup`, `/accept-invite` and `/reset-password` only (`passwordRule.usage.spec.ts` names those three), and `api/internal/staffauth/commonpasswords.txt`, which the BFF embeds for the reset spend. `commonPasswords.spec.ts` fails the build if the two differ. Neither file is edited by hand.

**How it is updated.** Move `SECLISTS_COMMIT` in `app/scripts/sync-common-passwords.ts` to a newer commit (or change `SOURCES`), then run `bun run --cwd app sync-common-passwords`. The script writes both copies. Commit both.

**What is compared.** The whole password, lowercased, against whole entries: never a part of it. The comparison runs in the browser, so neither the password nor a hash of it goes anywhere to be checked. A range query on a hash prefix (k-anonymity, as Have I Been Pwned's Pwned Passwords offers) was the other choice and was not taken: it sends a part of a hash of the secret to a third party at signup, with the address of a person signing up for a pregnancy-related service, and makes signup depend on that party being up. The cost of the choice is coverage: this is a list of commonly used passwords, not of every breached one.

**Where it is enforced.** On `/signup` and `/accept-invite` the browser gives the password to Identity Platform directly, so the browser's check is the only one. On `/reset-password` the request already carries the password to the BFF, which hands it to the Admin SDK (ADR-0026, #613), so `staffauth/reset.go` refuses a common password too, before it spends the link.

**If the list cannot be loaded** (a dropped connection, or a deploy that replaced the chunk under an open tab), the screen refuses the submit and says "There is a problem with the service. Try again in a few minutes." An unchecked password is never let through: block over warn. The next submit loads the list again.

## Mailgun

Provisioned for #218 (map #213). One account, one API key, no per-domain Sending Key: Mailgun's API key is account-wide, so the same value works against both the sandbox domain and the verified one — only `MAILGUN_DOMAIN` changes between Local and Deployed.

**No local stack reaches Mailgun any more.** `app/e2e/stack.ts` sets `MAILGUN_API_BASE` to the sandbox mailbox (`app/e2e/mailbox.ts`, #764) on every BFF it starts, which is both the Playwright e2e run and `bun run dev:full`, and it sets `MAILGUN_DOMAIN`/`MAILGUN_API_KEY` explicitly alongside it rather than inheriting them. That is deliberate: `.env.local` holds a real account-level key, `bun` loads it before `stack.ts` runs, and without those three lines a local run would post real mail to real Mailgun. The mailbox answers the same `POST /v3/<domain>/messages` endpoint, holds what it is sent, and serves it back as JSON and as a browsable inbox. A walk that genuinely needs a real Mailgun send now runs the BFF by hand with the real values in its environment; nothing that goes through `startStack` will do it for you.

`mg.doula.cloud` is verified: SPF (TXT) and both DKIM records (CNAME, under Mailgun's automatic sender security, which rotates the key every 120 days) are live in Squarespace DNS. DMARC is a plain self-published TXT at `_dmarc.mg.doula.cloud` (`v=DMARC1; p=none;`) rather than Mailgun's suggested record, whose `rua`/`ruf` route reports to Red Sift's `inbox.ondmarc.com` — declined to avoid the third-party data share. Receiving records (MX) and tracking records (open/click CNAME) were not installed: inbound email is out of scope for the whole map, and tracking was left undecided rather than defaulted on.

Proved end to end: a real send from `notifications@mg.doula.cloud` landed in a real Gmail inbox, not spam, with `dkim=pass`, `spf=pass`, `dmarc=pass (p=NONE)`.

The commands that produced the current state, so it can be rebuilt:

```
gcloud secrets create doula-cloud-mailgun-api-key --replication-policy=automatic --data-file=-
gcloud secrets add-iam-policy-binding doula-cloud-mailgun-api-key \
  --member serviceAccount:doula-api-runtime@doula-cloud.iam.gserviceaccount.com \
  --role roles/secretmanager.secretAccessor
```

#219 lands the code that reads both variables (the outbox worker, the Client portal invite's real sender) plus a third, `NOTIFICATION_WORKER_SECRET`, guarding the Cloud-Scheduler-triggered `/api/internal/notifications/process-outbox` endpoint. #341 ran the deploy step: `MAILGUN_API_KEY` and `NOTIFICATION_WORKER_SECRET` were set as Cloud Run secrets on `doula-api` (the second of those was removed from the service by [#1183](https://github.com/markgoho/doula-cloud/issues/1183), which made the deployed boundary a caller identity), `MAILGUN_DOMAIN=mg.doula.cloud` is a plain env var, and a Cloud Scheduler job (`process-portal-invite-outbox`, `us-central1`, every 5 minutes) drove the endpoint on a fixed cadence. That job was deleted by #481, which replaced one job per outbox with a single `process-outbox-drain` — see [The outbox backstop](#the-outbox-backstop-one-drain-job). Proved end to end: a real Client portal invite, added and sent through the deployed app, arrived in a real inbox via the deployed pipeline (not a local one-off).

While provisioning this, Identity Platform's Email/Password sign-in provider turned out to be disabled in the production project (`GET .../admin/v2/projects/doula-cloud/config` had no `signIn.email` block) -- unrelated to Mailgun, but it meant nobody could sign up or log in to the deployed app at all. Enabled via `PATCH .../admin/v2/projects/doula-cloud/config?updateMask=signIn.email` with `{"signIn":{"email":{"enabled":true,"passwordRequired":true}}}`.

#342 (the out-of-Credits Platform Notification) reuses the same `/api/internal/**` boundary for a second endpoint, `/api/internal/notifications/process-low-credit-outbox` -- same guard, no credential of its own, but a separate outbox table (ADR-0010).

#343 (the payout-account-incomplete Platform Notification) reuses the same `/api/internal/**` boundary for a third endpoint, `/api/internal/notifications/process-payout-outbox` -- same guard, no credential of its own, its own outbox table (`payout_outbox`).

#344 (the payment-arrived Platform Notification) reuses the same `/api/internal/**` boundary for a fourth endpoint, `/api/internal/notifications/process-payment-outbox` -- same guard, no credential of its own, its own outbox table (`payment_received_outbox`).

#345 (the new-sign-in/session-revoked Platform Notifications) reuses the same `/api/internal/**` boundary for a fifth endpoint, `/api/internal/notifications/process-session-notice-outbox` -- same guard, no credential of its own, one outbox table (`session_notice_outbox`) shared by both notices since #345 bundled them into a single ticket.

#339 (the Staff invitation Notification, RA-G1) reuses the same `/api/internal/**` boundary for a sixth endpoint, `/api/internal/notifications/process-staff-invite-outbox` -- same guard, no credential of its own, its own outbox table (`staff_invite_outbox`). `staffauth.InviteHandler` (#316) is its write site.

#317 (the Offer Notification, ADR-0008) reuses the same `/api/internal/**` boundary for a seventh endpoint, `/api/internal/notifications/process-offer-outbox` -- same guard, no credential of its own, its own outbox table (`engagement_offer_outbox`). Its write site is `offer.CreateHandler`'s email-target path, which mails one link that both joins the Practice and opens the Offer, plus the six-digit access code the pre-account read asks for.

#398 (the Engagement Request Notification, ADR-0017) reuses the same `/api/internal/**` boundary for an eighth endpoint, `/api/internal/notifications/process-engagement-request-outbox` -- same guard, no credential of its own, its own outbox table (`engagement_request_outbox`, one row per Owner/Admin recipient rather than one per Request). Its write site is `engagementrequest.RequestHandler`, whenever the requester does not already hold approval authority herself.

Client erasure (ADR-0027) runs entirely inside its own transaction and has no `/api/internal/**` endpoint: nothing about a Client is at Stripe to delete or redact (ADR-0076), and a Client has no Identity Platform account (ADR-0026). Its write site is `client.EraseHandler`.

#917 (the connect-nudge Platform Notification, ADR-0035) reuses the same `/api/internal/**` boundary for `/api/internal/notifications/process-connect-nudge-outbox` -- same guard, no credential of its own, its own outbox table (`connect_nudge_outbox`). It is the one outbox whose write site is a person pressing a control rather than a webhook or a background transition: `payments.PostConnectNudgeHandler`, offered on the Payments settings screen to a reader who may read Stripe Connect state and may not act on it, and only while the Practice has no Stripe account at all.

#1093 (the "a birth needs on-call cover" Platform Notification) reuses the same `/api/internal/**` boundary for `/api/internal/notifications/process-coverage-gap-outbox` -- same guard, no credential of its own, its own outbox table (`coverage_gap_outbox`). Its write site is a person saving a coverage gap that nobody is covering (`oncall.CreateGapHandler`, `oncall.UpdateGapHandler`); it mails every Owner and Admin the Practice has at the first attempt, one row to each, and its worker rechecks the gap first, so a gap covered, cleared or ended before the send mails nobody.

#2267 (the Staff-notice Platform Notification) reuses the same `/api/internal/**` boundary for `/api/internal/notifications/process-staff-notice-outbox` -- same guard, no credential of its own, its own outbox table (`staff_notice_outbox`). It is one table for every notice to one Staff member about another person's act, told apart by `kind`; the first kind is an Offer made to someone already at the Practice, written by `offer.CreateHandler`'s staffId-target path. The worker rechecks at send time, so an Offer no longer open, or a recipient who has left the Practice, mails nobody. A signed Contract ([#4047](https://github.com/markgoho/doula-cloud/issues/4047)) is a `contract_signed` row, queued in the transaction that records the signature and not nudged: the drain carries it.

#2951 (the Contract-notice Practice Notification, the Client's email when a Contract is sent and a Staff member's reminder) is `/api/internal/notifications/process-contract-notice-outbox`, with the same guard, no credential of its own and its own outbox table (`contract_notice_outbox`, told apart by `kind`). It sends in the Practice voice (the portal invite's `noreply@` reply-to) and is not nudged: the drain carries it. The worker rechecks at send time, so a Contract no longer Sent mails nobody, and a Client with no address or no way into the portal is dead-lettered. A Contract taken back ([#4718](https://github.com/markgoho/doula-cloud/issues/4718)) is a `taken_back` row, which mails only while the Contract is a Draft and only where an earlier mail about it was sent. The link is her Contract when she can sign in, and her portal invitation (read fresh, as the invite's own mail does) when she has not accepted one yet. The mail names no one and nothing: no Client, no Practice, no Engagement detail (ADR-0009, ADR-0011).

#3395 (the Superbill-notice Practice Notification, the Client's email that something new is in her portal when a Superbill is issued) is `/api/internal/notifications/process-superbill-notice-outbox`, with the same guard, no credential of its own and its own outbox table (`superbill_notice_outbox`). It sends in the Practice voice and is not nudged: the drain carries it. Issue queues it only for a Client who can sign in; the worker rechecks at send time, so a voided Superbill or a Client who can no longer sign in mails nobody, and a Client with no address is dead-lettered. The link is her portal's invoices page. The mail names no one and nothing: no Client, no Practice, no Engagement detail, and nothing about a Superbill or insurance (ADR-0009, ADR-0012).

#3427 (the Invoice-notice Practice Notification, the Client's "you have a new invoice" email when an Invoice is raised in either billing mode, one email for a whole payment schedule, her "your payment was received" email on a card Payment, and the reminder an Owner or an Admin sends about an unpaid Invoice) is `/api/internal/notifications/process-invoice-notice-outbox`, with the same guard, no credential of its own and its own outbox table (`invoice_notice_outbox`, told apart by `kind`). It sends in the Practice voice and is nudged (`invoice-notice`), after the raise's commit and after the PaymentIntent webhook's. Both write sites queue it for every Client; the worker rechecks at send time, so a new-invoice mail for an Invoice no longer open mails nobody, a schedule's mail covers only the Invoices still open, and a Client with no way into the portal or no address is dead-lettered. The link is the Invoice in her portal, or her list of Invoices for a payment schedule. The mail names no one and nothing: no Client, no amount, no Practice (ADR-0009, ADR-0012). Each mail sent is an `invoice_notice_sent` entry on the Engagement's Activity, one for each Invoice it covers. A reminder is the exception: it is written down as `invoice_reminded` when the person sends it, with their name, and it also goes to nobody while a bank payment on its Invoice is on its way. A reminder set with the Invoice has no Staff member on its row and is an `invoice_notice_sent` entry like the rest. `/api/internal/billing/queue-invoice-reminders` queues those: with the same guard and no table of its own to send from, each drain takes the `invoice_reminders` rows whose day has come, from 10 in the morning in the Practice's zone, and queues one mail for each Client.

#3685 (the Visit Request notice, a Practice Notification: the Client's email that a Visit was added for her request) is `/api/internal/notifications/process-visit-request-notice-outbox`, with the same guard, no credential of its own and its own outbox table (`visit_request_notice_outbox`). It sends in the Practice voice and is not nudged: the drain carries it. `visit`'s create queues it in the transaction that adds the Visit and answers the request, one row per request. Adding several Visits at once ([#3936](https://github.com/markgoho/doula-cloud/issues/3936)) queues one row for the set, which holds the Visits' ids; the worker reads those Visits when it sends, says "Visits were added for you" for more than one still to come and "A visit was added for you" for one, and marks the row `skipped` where none is. One Visit added by hand, moved, or left with no day while it is still to come ([#4757](https://github.com/markgoho/doula-cloud/issues/4757)) queues one row as well, and `is_change` tells the worker to say "A visit was changed"; a row already waiting for that Visit covers it, so two moves before the drain are one mail. That act queues nothing for a Client no email can reach, since its answer says whether the Client was emailed. The mail is content-free (it names no day, time, Practice or Client) and carries one link to her care. A Client with no way into the portal, or no address on file, is dead-lettered, since waiting fixes neither. The Staff side of the same feature, the Platform Notification to the Doulas that a request is waiting, is a `visit_requested` row on `staff_notice_outbox`, drained by `process-staff-notice-outbox`.

#4289 (the Doula pick notice, a Practice Notification: the Client's email that there are doulas to pick from) is `/api/internal/notifications/process-doula-pick-notice-outbox`, with the same guard, no credential of its own and its own outbox table (`doula_pick_notice_outbox`). It sends in the Practice voice and is not nudged: the drain carries it. `offer`'s shown write queues it in the transaction that first shows a Doula to the family, one row per `family_picks` row, so a second Doula shown for the same day sends nothing more. The worker asks again when it sends whether there is anybody to pick, and marks the row `skipped` where there is not. The mail is content-free (it names no Doula, Practice or Client) and carries one link to the Client's care. The Staff side, the Platform Notification to each Doula whose Offer a booking closed, is an `offer_closed` row on `staff_notice_outbox`, drained by `process-staff-notice-outbox`. The Platform Notification to each Owner and Admin that the family picked, or that the picked Doula dropped out ([#4367](https://github.com/markgoho/doula-cloud/issues/4367)), is a `family_pick_waiting` row there: due five minutes after the act, not nudged, one pending row for each recipient and `family_picks` row, and `skipped` where the pick needs nobody by then.

#3474 (the Claim submission, spec #3461) is `/api/internal/claims/process-submission-outbox`, with the same guard and no credential of its own beyond the clearinghouse's (`STEDI_API_KEY`). Its outbox table is `claim_submissions`: one row per attempt to file a frozen Claim version, written in the transaction that freezes it. The worker scopes each row's transaction to its own Practice, files the version through the clearinghouse port with the version's patient control number as the Idempotency-Key, and retries a transport failure, a failed read of its own, and a refusal of DoulaCloud's own key on the outbox's backoff; the clearinghouse's own edits refusing a Claim are an answer, shown as Not sent. It is not nudged: it rides the drain's tick.

#1524 (the private-GitHub-issue outbox for a piece of Feedback, #1500's resolution) reuses the same `/api/internal/**` boundary for `/api/internal/feedback/process-issue-outbox` -- same guard, its own outbox table (`feedback_issue_outbox`), and its own credential: `GITHUB_FEEDBACK_TOKEN`/`GITHUB_FEEDBACK_REPO` above. It is the second `process-*` endpoint that mails nobody: it opens an issue in a private repo, carrying only the facts #1501's resolution names as safe (never the free text, the full URL, the Practice name, or the sender), and writes the issue number back onto the `feedback` row. Its write sites are `staffauth.FeedbackHandler` and `clientauth.FeedbackHandler` (#1523).

#1525 gives that same endpoint two more duties, with no new endpoint, credential or Scheduler job. The outbox carries a second act, `close_erased`: a Client's Erasure (`client.Erase`, and a Practice's Deletion through it) deletes her `feedback` rows and queues one such job for each row that has an issue, and the worker then adds the `erased` label and closes that issue. The job carries the issue number itself, because the row that held it is gone. And at the start of each run the worker deletes every piece of Feedback sent more than 24 months ago (`feedback.RetentionMonths`), reading the instant from its injected clock; that delete leaves the GitHub issue as it is.

#340 (the Mailgun bounce/complaint webhook, ADR-0010) adds a sixth variable, `MAILGUN_WEBHOOK_SIGNING_KEY` -- Mailgun's HTTP webhook signing key, a separate value from `MAILGUN_API_KEY`, verifying `POST /api/mailgun/webhook`'s HMAC-SHA256 signature rather than a shared-secret header. **Provisioned on #743**, so it is no longer unset on the deployed service. The key does not need Mailgun's dashboard: it comes back from the account-level API, `GET https://api.mailgun.net/v5/accounts/http_signing_key` with the same `api:<MAILGUN_API_KEY>` basic auth every other call uses. It was stored as Secret Manager `doula-cloud-mailgun-webhook-signing-key`, granted to the runtime service account (`850855848778-compute@` at the time; `doula-api-runtime@` since #1051), and attached to `doula-api` out of band the same way the Stripe and VAPID values are -- `gcloud run services update doula-api --region us-central1 --update-secrets MAILGUN_WEBHOOK_SIGNING_KEY=doula-cloud-mailgun-webhook-signing-key:latest`. That survives every later trunk deploy, because `deploy-cloudrun`'s `secrets:` input merges rather than replaces (see the comment on the deploy step in `ci.yml`).

Both webhooks are registered against `mg.doula.cloud` through Mailgun's API, not its dashboard, and point at the canonical Cloud Run URL rather than the Firebase Hosting rewrite -- the endpoint is signature-verified and carries no cookie, so it has no reason to depend on the `/api/**` rewrite:

```bash
for id in permanent_fail complained; do
  curl -s --user "api:$MAILGUN_API_KEY" -X POST \
    https://api.mailgun.net/v3/domains/mg.doula.cloud/webhooks \
    -F id=$id \
    -F url=https://doula-api-850855848778.us-central1.run.app/api/mailgun/webhook
done
```

Proved end to end on #743: a real message to `bounce-743@bounce-test.doula.cloud` (an NXDOMAIN subdomain of our own domain, so a genuine first-time permanent failure with no ISP reputation cost -- Mailgun answered `498 No MX for bounce-test.doula.cloud`, reason `generic`, not a `suppress-*` reason) produced Mailgun event `ebsa_POBSEipJK4ci4LETg`, which the deployed endpoint turned into an `email_suppressions` row with cause `bounce`. A Practice signed up on the deployed app with that same address then had its verification email dead-lettered by `mailsuppress.Sender` -- `mail: address is suppressed: bounce-743@bounce-test.doula.cloud`, with no Mailgun request made -- while two unrelated rows drained in the same worker run reached Mailgun normally.

#348 (ADR-0013's Cloud Tasks nudge) adds `NOTIFICATION_TASKS_QUEUE` and `NOTIFICATION_TASKS_TARGET_BASE_URL`, both consumed only by `tasknudge.NewCloudTasksEnqueuer` at startup. No new secret: the enqueued task identifies itself the same way Cloud Scheduler does — an OIDC token where `INTERNAL_OIDC_SERVICE_ACCOUNT` names an account, and `X-Internal-Secret` where it does not (ADR-0037). One queue serves all nine outbox types (`main.go` builds one `CloudTasksEnqueuer` and passes it into `routes()` as `nudgeEnqueuer`), provisioned once:

```bash
gcloud tasks queues create doula-cloud-notification-nudge \
  --location=us-central1
gcloud tasks queues add-iam-policy-binding doula-cloud-notification-nudge \
  --location=us-central1 \
  --member=serviceAccount:<doula-api's runtime service account> \
  --role=roles/cloudtasks.enqueuer
gcloud run services update doula-api --region us-central1 \
  --update-env-vars NOTIFICATION_TASKS_QUEUE=projects/doula-cloud/locations/us-central1/queues/doula-cloud-notification-nudge,NOTIFICATION_TASKS_TARGET_BASE_URL=https://doula-api-850855848778.us-central1.run.app
```

`doula-api`'s own runtime service account also needs `roles/cloudtasks.enqueuer` on the queue (the binding above) to call `CreateTask` -- it already reaches Secret Manager and GCS under its existing identity, so no new service account is created for this.

### The boundary on `/api/internal/**`

What sits under `/api/internal/**` is the drain, the `process-*` outbox endpoints, #443's page probe, and the sweeps and reminders that Cloud Scheduler starts. No operator act is among them: each is taken in ops. `api/routes_internal_guardrail_test.go` holds the list, read from the router rather than written from memory, and asserts that every one of them answers `401` to a request carrying nothing.

`doula-api` is `allUsers` → `roles/run.invoker` and stays that way — it serves the app and three webhooks that arrive with no Google credential — and Cloud Run's IAM is per-service, so the boundary can only be inside the process. [ADR-0037](adr/0037-the-internal-boundary-is-a-caller-identity-not-a-shared-secret.md) makes it a caller identity: `internalauth.Guard` verifies a Google-signed OIDC ID token against `INTERNAL_OIDC_AUDIENCE` and then the token's own `email` claim against `INTERNAL_OIDC_CALLERS`.

`X-Internal-Secret` remains the mechanism for the local stack and the end-to-end suite, which run the BFF with no metadata server to mint a token with. It is refused outright wherever `NOTIFICATION_WORKER_SECRET` is unset, so a deployment that carries no secret accepts no header.

The deployed service accepts a token and nothing else, since [#1183](https://github.com/markgoho/doula-cloud/issues/1183) set the three `INTERNAL_OIDC_*` variables on Cloud Run and removed `NOTIFICATION_WORKER_SECRET` from it. Its callers are Cloud Scheduler, Cloud Tasks and the deploy workflow; no person calls one of these addresses, since every operator act is taken in ops.

The token's `aud` is the service's base URL and not an endpoint's own URL, because one audience has to serve all twenty-seven addresses. That is a trap in the infrastructure, where Cloud Scheduler and Cloud Tasks each default an unset `audience` to the full target URI. The token must also carry an `email` claim: the guard refuses a token with none, so its absence reads as a 401 from an otherwise valid token.

### Refunding a Practice's Credits

A refund is not one of these endpoints and takes no token. Since [#2481](https://github.com/markgoho/doula-cloud/issues/2481) it is taken only in ops ([ADR-0062](adr/0062-the-platform-operator-works-in-a-separate-app-at-ops-doula-cloud-with-its-own-service-and-database-role.md)), when an Owner has asked for one by email. Sign in at `https://ops.doula.cloud` and open `/practices/<the Practice's id>/refund`. Enter the number of Credits, choose the Owner who asked, and enter the date her email arrived. The check page states the Practice, the Credits, the amount back with its sales tax, the Owner and the date. Press **Refund** and confirm with your passkey, or enter your password and a new authenticator-app code first. Stripe returns the money to the card the Credits were bought with. The refund is recorded in the Operator log under your name and in the Practice's Activity as your name with DoulaCloud. A refund draws on one purchase, so a Practice asking for more than one purchase holds is refunded twice.

`doula-ops` reads `STRIPE_API_KEY` for the refund. On the local stack, with the Auth emulator and no key, it refunds through an in-memory fake.

### Giving a Practice its founding grant

A founding grant is not one of these endpoints either and takes no token. Since [#2482](https://github.com/markgoho/doula-cloud/issues/2482) it is given only in ops. Sign in at `https://ops.doula.cloud` and open `/practices/<the Practice's id>/founding-grant`. The check page states the Practice, how many Staff it has, and how many Credits that comes to: three for each Staff member, counted when the grant is given and never typed. Press **Give**. The grant is recorded in the Operator log under your name, on the Credit ledger keyed to that act, and in the Practice's Activity as your name with DoulaCloud. A Practice is given one founding grant; the page says so when it already holds one. Give it after the Practice's Doulas have accepted their Invitations, since the roster on that day sizes it.

### The signup gate: who can create a Practice before January

Until January 2027, `POST /api/staff/signup` creates a Practice only for an address on the signup allowlist ([#1790](https://github.com/markgoho/doula-cloud/issues/1790)). Any other address gets a `403` with the code `SIGNUP_NOT_OPEN`, nothing is written, and the signup screen says DoulaCloud opens in January 2027. Accepting an Invitation is not gated: an Owner already chose that person. Migration `00125` creates the gate closed. The local stack and the end-to-end suite open it as they start (`openSignupGate` in `app/e2e/stack.ts`), and so does every Go test database (`testdb`'s template).

**Let a doula onto the signup allowlist.** Do this after you have spoken with the doula. It takes no token. Since [#2484](https://github.com/markgoho/doula-cloud/issues/2484) an address is added only in ops ([ADR-0062](adr/0062-the-platform-operator-works-in-a-separate-app-at-ops-doula-cloud-with-its-own-service-and-database-role.md)). Sign in at `https://ops.doula.cloud`, open **Signup allowlist** (`/signup-allowlist`), and enter the address the doula will sign up with; case and spaces do not matter. The check page states the address. Press **Add**. The add is recorded in the Operator log under your name, and the allowlist row keys that act. An address already on the list is refused, with the date it was added, and nothing changes. There is no way to take an address off. If the doula was refused before you added the address, signing up again now goes through.

**Open the signup gate in January.** The one deliberate act that opens signup to everyone ([ADR-0043](adr/0043-a-date-is-a-trigger-only-when-someone-set-it.md)). It takes no token. Since [#2485](https://github.com/markgoho/doula-cloud/issues/2485) the gate is opened only in ops. Sign in at `https://ops.doula.cloud` and open **Signup gate** (`/signup-gate`). The check page states that anyone who signs up can then create a Practice, and that the gate stays open for good. Press **Open the signup gate** and confirm with your passkey, or enter your password and a new authenticator-app code first. From then on, signup does not read the allowlist. The opening is recorded in the Operator log under your name, and the gate keys that act. Once the gate is open, the page says when it was opened, and an opening sent again is refused with that date and changes nothing. Nothing closes it again.

### Publishing a version of the Terms or the Privacy Policy

Until the first Practice that is not for testing signs up, no version is published here: a change takes effect when it merges ([ADR-0053](adr/0053-a-practice-agrees-through-its-owner-and-a-change-that-matters-asks-again.md), "Until the first customer"). What follows is for after that.

A version is written first: its text on the site and its entry in `api/internal/legal/history.json`, in one commit. Publishing it is then one deliberate act, and it takes no token. Since [#2486](https://github.com/markgoho/doula-cloud/issues/2486) a version is published only in ops. Sign in at `https://ops.doula.cloud`, open **Legal versions** (`/legal-versions`), and choose **Check and publish** beside the version. The check page states the document, the version's one line of change, whether it is material, how many Owners will be emailed and the date it takes effect. The count is read by the same rule that queues the emails, so the two agree. Press **Publish** and confirm with your passkey, or enter your password and a new authenticator-app code first. A material version queues one email to each Owner of each Practice that is not deleted and not in its deletion window, in the same transaction as the publication; one that is not material emails no one. A material version is refused fewer than 30 days before its date, and a rise in the price of a Credit fewer than 60. The publication is recorded in the Operator log under your name, and the publication keys that act. A version is published once: published again, it is refused with the date, and nothing changes.

`doula-ops` reads `STRIPE_API_KEY` and `STRIPE_CREDIT_PRICE_ID` to check that a Stripe Price charges the price of a Credit a version of the Terms states.

### The monthly Credits read

Once a month, the founder reads two counts per Practice from the Credit ledger and copies them into the private spreadsheet in the DoulaCloud Google account ([ADR-0046](adr/0046-the-product-counts-what-a-practice-did-and-never-who-she-is.md), [#1394](https://github.com/markgoho/doula-cloud/issues/1394)). It takes no token. Since [#2476](https://github.com/markgoho/doula-cloud/issues/2476) it is read only in ops ([ADR-0062](adr/0062-the-platform-operator-works-in-a-separate-app-at-ops-doula-cloud-with-its-own-service-and-database-role.md)). Sign in at `https://ops.doula.cloud` and open **Monthly Credits** (`/credits`). It opens on the last month that has ended. The month list goes back to the month the first Practice signed up and never offers the month in progress, so no figure for the current month is shown anywhere.

The page has one row per Practice that existed in that month, by name: Credits bought and Credits spent, with the totals beneath. Months begin and end at midnight in New York (America/New_York), the business's time zone, not UTC. Credits bought is the sum of the purchase lots that month. Credits spent is the count of Credits spent, which is the number of Engagements started. A signup bonus, a founding grant, a refund and a forfeit count as neither.

The page fills three of the spreadsheet's nine columns, which ADR-0046 names: people interviewed, Practices on real Clients, Practices who bought a Credit, Credits bought, Credits spent, Practices who bought again, revenue, cost, the pool's remainder. For the month on the page:

- **Credits bought** is the total under Credits bought.
- **Credits spent** is the total under Credits spent.
- **Practices who bought again** is the total under it: the Practices that bought that month and had bought in an earlier one.

Revenue and cost come from the bank, and the other columns from the founder's own notes. Below fifty in the denominator, write each figure as a count with its denominator beside it, never as a rate.

Each row also carries the Practice's signup source: `utmSource`, `utmMedium`, `utmCampaign` and `utmContent`, the UTM tags on the address the signup started from, shown under Signup source ([#1393](https://github.com/markgoho/doula-cloud/issues/1393)). They are written once, when the Practice is created, and are null when that address had none. A count by source is a floor, never a total.

The page names no Staff member, no Client, no login and no feature, and a spec fixes its field list. It shows nobody's contact, so opening it writes no Operator log row.

### The dormant-Practices list: the yearly escheatment pass

New York escheats an unspent Credit balance at three years' dormancy (APL 1315(1-b)), and 2 NYCRR 125.1 accepts a verifiable login as the contact that stops the clock. Once a year, for the annual balance notice and the December/January due-diligence mailings ([#420](https://github.com/markgoho/doula-cloud/issues/420)), the founder reads which Practices hold Credits nobody has used. It takes no token. Since [#2477](https://github.com/markgoho/doula-cloud/issues/2477) it is read only in ops ([ADR-0062](adr/0062-the-platform-operator-works-in-a-separate-app-at-ops-doula-cloud-with-its-own-service-and-database-role.md)). Sign in at `https://ops.doula.cloud`, open **Practices**, then **Dormant** (`/practices?show=dormant`).

The page lists each Practice that holds a positive Credit balance and whose Staff were last active two years ago or longer, judged at midnight in New York, or never. Two years, not three, so the notice reaches the Owner a year before the balance escheats. Each row shows the Practice's name, when it signed up, the Credits it holds, and its last contact: the last time anyone at the Practice was active in the app. It is newest signup first, 50 to a page.

The list is read only. It writes nothing, and nothing anywhere writes a balance off: a person sends each notice by hand ([ADR-0043](adr/0043-a-date-is-a-trigger-only-when-someone-set-it.md)). The page shows nobody's contact, so opening it writes no Operator log row. The Owner to write to is on the Practice's entry in the Practice list, whose opening is recorded.

### #443's site rebuild and page probe

Two more endpoints behind the same internal guard, under `/api/internal/site` rather than `/notifications` because neither of them notifies anybody. The same guard again, not a second credential.

`POST /api/internal/site/process-build-outbox` turns queued rebuilds into one `repository_dispatch`, and is the ninth type on ADR-0013's shared Cloud Tasks queue. It is the one type whose nudge is **delayed** -- 90 seconds, `tasknudge.Delay` -- because the worker collapses every pending row into a single deploy and can only collapse rows that have had a moment to gather. The drain job is its durability backstop: a dispatch that fails leaves the rows pending, and the next tick retries.

`POST /api/internal/site/verify-pages` fetches every published page from `doula.cloud` and records whether it resolved. Two callers, and deliberately identical behavior for both: the last step of `firebase-hosting-merge.yml`, which posts to the raw Cloud Run URL carrying an ID token minted for the identity it already authenticates as (`github-action-733741680@`, on the allowlist for that reason); and a Cloud Scheduler job every fifteen minutes. The sweep is what covers the case the workflow cannot -- a build that fails produces no deploy and no callback at all, so only something that runs anyway can notice a page that never went live.

`GITHUB_DISPATCH_TOKEN` is the one new credential. **Contents: write** is the narrowest permission GitHub's dispatch endpoint accepts, and it is the same level a GitHub App would need, which is why #443 chose the simpler thing. Give it a real expiry rather than "no expiration": a lapsed token is not silent here -- the dispatch fails, the page never leaves `pending`, and the Practice's website settings screen says her page is not confirmed.

**Provisioned.** `verify-practice-pages` runs every fifteen minutes in `us-central1`, carrying an OIDC token minted for `internal-caller@` since [#1183](https://github.com/markgoho/doula-cloud/issues/1183). #443's own `process-site-build-outbox` job existed too, and was deleted by #481 once the drain covered it -- see [The outbox backstop](#the-outbox-backstop-one-drain-job). The deploy workflow's service account (`github-action-733741680@doula-cloud.iam.gserviceaccount.com`) held `roles/secretmanager.secretAccessor` on `doula-cloud-notification-worker-secret` for the same step; that grant went with the secret it read, and the workflow now mints its own token through `google-github-actions/auth`.

**Still outstanding: the token itself.** It is created by hand at <https://github.com/settings/personal-access-tokens> -- resource owner `markgoho`, repository access *"Only select repositories"* → `doula-cloud`, Repository permissions → **Contents: Read and write**, expiry 366 days. Until it is in Secret Manager and on the service, `process-site-build-outbox` runs green with nothing to do and a real publish would sit at `pending` with the outbox retrying.

```bash
printf %s "<the token>" | gcloud secrets create doula-cloud-github-dispatch-token \
  --project=doula-cloud --data-file=- --replication-policy=automatic
gcloud secrets add-iam-policy-binding doula-cloud-github-dispatch-token \
  --project=doula-cloud \
  --member=serviceAccount:doula-api-runtime@doula-cloud.iam.gserviceaccount.com \
  --role=roles/secretmanager.secretAccessor
gcloud run services update doula-api --region us-central1 --project=doula-cloud \
  --update-secrets GITHUB_DISPATCH_TOKEN=doula-cloud-github-dispatch-token:latest
```

### The outbox backstop: one drain job

**Which Cloud Scheduler jobs call `doula-api`.** Two, both in `us-central1`; the alert-window jobs call the Monitoring API instead ([below](#uptime-checks-and-the-founders-phone)). Both authenticate with an `oidc_token` minted for `internal-caller@`, with `audience` set explicitly to the service's base URL ([ADR-0037](adr/0037-the-internal-boundary-is-a-caller-identity-not-a-shared-secret.md), [#1183](https://github.com/markgoho/doula-cloud/issues/1183)); neither carries a header, and neither job spec holds a secret:

| Job | Cadence | Calls |
| --- | --- | --- |
| `process-outbox-drain` | `*/5 * * * *` | `POST /api/internal/outboxes/drain` |
| `verify-practice-pages` | `*/15 * * * *` | `POST /api/internal/site/verify-pages` |

That is the whole list. No `process-*` endpoint has a job of its own any more, and none needs one: the drain runs every registration in `api/outboxes.go` in turn, one row to a transaction behind its own RLS door, so a fourteenth outbox is backstopped by being registered. Adding an outbox is no longer a console change. See [ADR-0010](adr/0010-notification-email-outbox.md)'s amendment and [#481](https://github.com/markgoho/doula-cloud/issues/481).

Locally there is no Scheduler and no nudge, so `bun run dev:full` calls the same `POST /api/internal/outboxes/drain` itself, every 3 seconds, with the `X-Internal-Secret` header, while it runs ([#2010](https://github.com/markgoho/doula-cloud/issues/2010), [`testing/walk-a-screen-locally.md`](testing/walk-a-screen-locally.md) step 6). The e2e suite does not: each spec drains the outbox it reads.

The drain answers `200` when every outbox ran, and `500` naming the ones that could not, so a single broken outbox turns the job red rather than hiding inside a green tick. Each of those is also logged as `outbox: drain <path>: <error>`. When no drain has answered `200` for about 20 minutes, Cloud Monitoring texts the founder's phone ([`infrastructure.md`](infrastructure.md), "The drain's alert").

A file that Cloud Storage refuses to delete is not a failed drain: its sweep skips it and logs it once a day ([`infrastructure.md`](infrastructure.md), "A file the store refuses to delete").

A row that fails is not a failed drain. It is logged as `outbox: <table> row <id>, attempt <n> of 5: <error>`, recorded on the row, and tried again after 5 minutes, 30 minutes, 2 hours and 6 hours; after the fifth attempt it is dead-lettered ([ADR-0010](adr/0010-notification-email-delivery-is-an-outbox-not-in-request.md), [#4093](https://github.com/markgoho/doula-cloud/issues/4093)). A third Scheduler job, `ops-check`, calls `POST /api/internal/check` on `doula-ops` every 15 minutes, and Cloud Monitoring texts the founder's phone on the lines it writes: `signal=outbox_retries_exhausted` for rows dead-lettered that way in the last 12 hours, which ops can send again (System, Failed outbox rows, [#4197](https://github.com/markgoho/doula-cloud/issues/4197)), and `signal=outbox_overdue` for a row due more than 30 minutes. The same check writes `signal=stripe_undelivered` for events of the last 7 days that Stripe has not delivered 15 minutes after making them, `signal=stripe_livemode_refused` for a webhook route that refused an event from the wrong mode in the last 12 hours ([#2487](https://github.com/markgoho/doula-cloud/issues/2487)), and `signal=stedi_notice_owed` for a consent notice that is not yet recorded as sent ([#3906](https://github.com/markgoho/doula-cloud/issues/3906)); a Practice for testing owes none. When Stripe can't be read, it logs `undelivered events could not be read` and still reads the rest. Each run ends with `doula-ops: check: ran, <n> failing`, and an hour without that line is its own alert. `bun run dev:full` calls it every minute, so the lines show in the terminal.

**An outbox a person is waiting on has a nudge; one nobody waits on rides the drain.** The links a person asks for at the screen are nudged since 2026-12-25: the password reset and verification links (`process-staff-token-mail-outbox`), a Client's sign-in link (`process-portal-magic-link-outbox`), and the link that confirms a new sign-in address (`process-portal-address-change-outbox`). The notice to a Staff member's old address (`process-staff-email-change-outbox`) is not. `TestOutboxRegistrations_NothingIsUnnudgedByAccident` lists every outbox without one ([ADR-0013](adr/0013-outbox-delivery-gets-a-cloud-tasks-nudge.md)).

The three jobs that predated this — `process-portal-invite-outbox`, `process-site-build-outbox`, and #443's `verify-practice-pages` — are down to one: the first two were deleted as redundant once the drain covered them, and `verify-practice-pages` stays because it is not an outbox at all.

### Uptime checks and the founder's phone

**Two uptime checks, one channel, waking hours only ([#1403](https://github.com/markgoho/doula-cloud/issues/1403), [ADR-0049](adr/0049-doula-cloud-is-one-person-by-design-and-no-night-needs-him.md) P4).** `terraform/monitoring.tf` owns an uptime check named `App` on `https://app.doula.cloud/` (the app, not the marketing site at `doula.cloud`) and one named `API` on `https://doula-api-850855848778.us-central1.run.app/api/hello`, which must answer `hello world`. Each runs every minute from Iowa, Oregon and Virginia, and has an alert policy, `App is down` and `API is down`, that opens when two of the three regions have failed for two minutes and closes itself when the check passes again. The only notification channel on either is the SMS channel `Founder phone`, made by hand in the Cloud console (Monitoring, Alerting, Edit notification channels, SMS), where its verification code is entered, and found by Terraform by that display name, so the number is in no file, no state written from CI and no log. Until the channel exists, `local.founder_phone_channel_exists` in `monitoring.tf` stays `false` and the policies notify nobody; flipping it is a commit. The window is 07:00 to 22:00 America/New_York: the `alerts-off-*` and `alerts-on-*` Scheduler jobs (`terraform/scheduler.tf`, one pair per policy in `local.waking_hours_alert_policies`) switch every listed policy off at 22:00 and on at 07:00, calling the Monitoring API as `alert-window@`, whose one permission is `monitoring.alertPolicies.update`. A failure overnight is found at 07:00, when the policy is switched back on and opens its incident. A later alert joins the window by adding itself to that map and naming `local.founder_phone_channels`. No Practice sees any of this: no status page and no uptime figure.

## doula-ops

`doula-ops` (`api/cmd/ops`, ADR-0062) reads its own set, and none of `doula-api`'s:

| Variable | Holds | Local and CI (`app/e2e/stack.ts`) |
|---|---|---|
| `DATABASE_URL` | the `ops_runtime` login's DSN | `ops_e2e` |
| `INTERNAL_OIDC_AUDIENCE`, `INTERNAL_OIDC_CALLERS` | who may call `/api/internal/check`, read as `doula-api` reads its own: `https://ops.doula.cloud` and `internal-caller@` on Cloud Run ([#4093](https://github.com/markgoho/doula-cloud/issues/4093)). Unset refuses every token | unset |
| `NOTIFICATION_WORKER_SECRET` | the `X-Internal-Secret` that reaches the same route locally. Never set on Cloud Run | `e2e-worker-secret` |
| `OPS_TENANT_ID` | the operator tenant; unset refuses to start | `operators-local`, which the stack makes in the Auth emulator with one seeded login |
| `GCP_PROJECT_ID` | the Identity Platform project | `doula-cloud` |
| `EXPECTED_ORIGINS` | the origins `csrf.Wrap` accepts | ops/'s dev and preview origins |
| `FIREBASE_AUTH_EMULATOR_HOST` | the Auth emulator; while set, the emulator's phone factor counts in place of TOTP, since the emulator has none. `doula-ops` refuses to start with it set on Cloud Run (`K_SERVICE`) | the stack's emulator |
| `E2E_CLOCK_FOLLOWS_SIM_OFFSET` | the session limits follow a simulated jump, as `doula-api`'s clock does | `1` |
| `GITHUB_FEEDBACK_REPO` | the private repo a Feedback issue is opened in, `owner/name`; the Feedback pages link a piece's issue from it, and with it unset they print the issue's number with no link | unset |
| `OPS_BILLING_EXPORT_TABLE` | the BigQuery billing export table the Unit cost screen's GCP line reads, `project.dataset.table`, a `*` allowed in the table part; the project the query job runs in is `GCP_PROJECT_ID`. Unset or malformed, the GCP line reads "not connected" and the rest of the screen stands (#3533) | unset |
| `OPS_BILLING_EXPORT_LOCATION` | the dataset's BigQuery location; `us-central1` when unset | unset |
| `OPS_STRIPE_READ_KEY` | a restricted Stripe key that can read balance transactions and nothing else, for the Unit cost screen's Stripe line (`balance_transactions?type=stripe_fee` over the month). Unset, the line reads "not connected" and the rest of the screen stands (#3534). Secret Manager `doula-cloud-ops-stripe-read-key`, readable only by `doula-ops-runtime@`. The shell is in `terraform/secrets.tf`: create the key in the Stripe Dashboard, apply the secret and its accessor alone, add the key as the secret's first version, then apply the `doula-ops` service, since Cloud Run refuses a revision that names a secret with no version | unset |
| `PORT` | the listen port; Cloud Run's 8080 when unset | `E2E_OPS_PORT` |

On Cloud Run, `terraform/cloud_run.tf` sets every one of these (#2472) and `deploy-ops` in `ci.yml` sets none: `DATABASE_URL` from Secret Manager `doula-cloud-pg-ops-runtime-dsn`, `OPS_TENANT_ID` `operators-fj5ur`, `GCP_PROJECT_ID` `doula-cloud`, `EXPECTED_ORIGINS` `https://ops.doula.cloud`, `GITHUB_FEEDBACK_REPO` `markgoho/doula-cloud-feedback`, `OPS_BILLING_EXPORT_TABLE` `doula-cloud.billing_export.gcp_billing_export_v1_*` and `OPS_BILLING_EXPORT_LOCATION` `us-central1` (plain env vars; the wildcard keeps the billing account id out of the repository), and `STRIPE_API_KEY` and `STRIPE_CREDIT_PRICE_ID` at the same secret version and Price `doula-api` reads. `FIREBASE_AUTH_EMULATOR_HOST` and `E2E_CLOCK_FOLLOWS_SIM_OFFSET` are never set there.

ops/'s build reads `VITE_OPS_TENANT_ID`, `operators-fj5ur` in `deploy-ops`, and, locally, `VITE_FIREBASE_AUTH_EMULATOR_HOST`. `bun run dev:full` serves ops/ at `OPS_DEV_SERVER_PORT` and prints the seeded login. The emulator has no TOTP, so the seeded login is enrolled with the emulator's phone factor ([#2556](https://github.com/markgoho/doula-cloud/issues/2556)). To sign in by hand: enter the login and password at `/sign-in`, open the link the code screen shows (the emulator's list of codes for the operator tenant, which `dev:full` also prints), and type the newest `code`. The code screen exists only in a build with `VITE_FIREBASE_AUTH_EMULATOR_HOST` set, and doula-ops counts the phone factor only while `FIREBASE_AUTH_EMULATOR_HOST` is set, which it refuses on Cloud Run. ops/'s other e2e specs still relabel the factor (`app/e2e/totpStub.ts`).

## What app/ is built with

`app/src/env.ts` declares every variable app/'s source reads, through SvelteKit's `defineEnvVars`, and code imports them from `$app/env/public`. All three are inlined at build time, because the app is static files and has no server of its own ([#1659](https://github.com/markgoho/doula-cloud/issues/1659)).

| Variable | What it holds | Who sets it |
| --- | --- | --- |
| `API_BASE_URL` | the BFF's origin; empty when the app and the BFF share one | nothing today |
| `FIREBASE_AUTH_EMULATOR_HOST` | the Auth emulator's `host:port`; empty signs in through Identity Platform | `playwright.config.ts`, `bun run dev:full`, `help:pictures` |
| `VAPID_PUBLIC_KEY` | the key a browser subscribes to push with, the same value doula-api holds under this name | `deploy-api`'s "Build app" step |

A production build without `VAPID_PUBLIC_KEY` fails and names it. Vitest reads `app/src/testing/publicVariables.ts` in place of all three. `FLOOR_CANONICAL` is not one of them: only specs read it, the site's among them, so `vite.config.ts` hands it to them (`test.env`) from the `app-unit` job in `ci.yml`. The e2e and Help picture builds have no push key, so they run `vite build --mode e2e`. `__APP_BUILD__` stays a Vite `define`: SvelteKit's `version` also names the service worker's cache, so it must differ between two local builds, and a build stamp of `dev` does not.

## Attachments bucket and VAPID push

#245 provisioned the two variables `ci.yml`'s own comment had wrongly claimed were already set out of band: `GCS_ATTACHMENTS_BUCKET` (Contract PDFs and Message attachments, `objectstore.NewGCSStore` in `main.go`) and the VAPID keypair (`push.NewVAPIDPusher`, Web Push delivery).

Proved end to end, not inferred from the code path: a real Practice, Client, Engagement and Contract were created against the deployed service, the Contract was sent and signed through the Client portal, and the signed PDF read back as `200 application/pdf` from the Owner-only endpoint.

The bucket carries no public access -- every read goes through `GetSignedContractPDFHandler` and the equivalent attachment handler, never a direct bucket URL. The runtime service account holds `roles/storage.objectUser` on this bucket only, never a project-wide role, matching the per-secret grants below. It is not narrowed to `objectCreator` + `objectViewer` because the service deletes: a replaced or removed profile picture (ADR-0080), and the upload of a request that failed before its row was saved: a Signed PDF (#4292), a Message attachment, an enrollment task's PDF or a picture (#4335). Four sweeps on the outbox drain, one for each kind, read the objects a page a run and delete what no row names (`api/internal/storedobject`). A database restore needs a step because of them: [`infrastructure.md`](infrastructure.md), "Files after a database restore". The grant is a `google_storage_bucket_iam_member` in `terraform/storage.tf`, so a hand-widened bucket policy is a red `terraform plan`.

The VAPID keypair is a real production pair, generated once with `webpush.GenerateVAPIDKeys()` from a throwaway `main.go` in `api/` that piped the private key straight into `gcloud secrets create` and printed only the public key -- deleted afterward, so the private key never sat in a file, a shell history, or a transcript longer than that one pipe. The local/CI throwaway pair in `stack.ts` is deliberately not this one.

The public key also has to reach the browser: `deploy-api`'s "Build app" step in `ci.yml` sets `VAPID_PUBLIC_KEY` at build time, read by `app/src/lib/pushRegistration.ts`. `app/src/env.ts` refuses a production build without it (#1659). It is hardcoded in `ci.yml` rather than held as a GitHub secret -- a VAPID public key is meant to travel to the browser, so there is nothing to protect. Before #245, this variable was never set at all, so every browser push subscription on the live app signed against an empty key; `objectstore` and `push` failing closed on missing values is what kept that from ever reaching a real push service.

The commands that produced the current state, so it can be rebuilt:

```
gcloud storage buckets create gs://doula-cloud-attachments \
  --location=us-central1 \
  --uniform-bucket-level-access \
  --public-access-prevention
gcloud storage buckets add-iam-policy-binding gs://doula-cloud-attachments \
  --member=serviceAccount:doula-api-runtime@doula-cloud.iam.gserviceaccount.com \
  --role=roles/storage.objectUser
gcloud secrets create doula-cloud-vapid-private-key --replication-policy=automatic --data-file=-
gcloud secrets add-iam-policy-binding doula-cloud-vapid-private-key \
  --member=serviceAccount:doula-api-runtime@doula-cloud.iam.gserviceaccount.com \
  --role=roles/secretmanager.secretAccessor
gcloud run services update doula-api --region us-central1 \
  --update-env-vars GCS_ATTACHMENTS_BUCKET=doula-cloud-attachments,VAPID_PUBLIC_KEY=<public key>,VAPID_SUBSCRIBER=mailto:admin@doula.cloud \
  --update-secrets VAPID_PRIVATE_KEY=doula-cloud-vapid-private-key:1
```

## Say Sandbox, not test mode

Stripe renamed it. What #242 and older tickets call test mode, the dashboard now calls a **Sandbox** (`GLOSSARY.md`): a separate environment with its own data and its own API keys, rather than a toggle over one account. Keys from it still start `sk_test_`, so nothing the code expects changes.

What does change is where a key comes from. A key copied while the dashboard's environment switcher is on some other environment is a valid key for the wrong place, and it fails later as a signature error or a "no such price" — both of which read like code bugs and are not.

Whether a sandbox carries every Connect capability is not something to take on trust. Create a throwaway v2 Account over the API and read its `configuration.merchant.capabilities` back, so a missing capability surfaces there rather than an hour later in a walk.

## Stripe: two surfaces, one key

**Platform billing.** The Practice pays us. A Stripe Customer plus a Checkout Session over one flat Price. Four events matter: `checkout.session.completed`, and a dispute of a purchase ([#4320](https://github.com/markgoho/doula-cloud/issues/4320)): `charge.dispute.created`, `charge.dispute.closed` and `charge.dispute.funds_withdrawn`, the last being how an inquiry that became a dispute is known. The `credit_ledger` is credited by `api/internal/billing/webhook.go` and by nothing a browser does — never by the redirect.

**Connect.** The Client pays the Practice. An **Accounts v2** connected account per Practice carrying the `merchant` configuration, onboarded through a hosted v2 Account Link, with Invoices raised on-behalf-of using the `Stripe-Account` header. Eight events matter, and they do not all arrive the same way:

| Event | Kind | Route |
| --- | --- | --- |
| `v2.core.account[configuration.merchant].capability_status_updated` | thin | `/api/stripe/account-webhook` |
| `payment_intent.succeeded` | snapshot | `/api/stripe/connect-webhook` |
| `payment_intent.payment_failed` | snapshot | `/api/stripe/connect-webhook` |
| `payment_intent.processing` | snapshot | `/api/stripe/connect-webhook` |
| `payment_intent.canceled` | snapshot | `/api/stripe/connect-webhook` |
| `refund.created` | snapshot | `/api/stripe/connect-webhook` |
| `refund.failed` | snapshot | `/api/stripe/connect-webhook` |
| `refund.updated` | snapshot | `/api/stripe/connect-webhook` |

`payment_intent.payment_failed` changes no status ([#2224](https://github.com/markgoho/doula-cloud/issues/2224), [#3424](https://github.com/markgoho/doula-cloud/issues/3424)). Stripe sends it on every failed attempt, a declined card or a bank debit that bounces days later, and keeps the PaymentIntent open for the next try, so the Invoice stays `open` and the attempt is recorded on the Engagement's activity with the method tried. `payment_intent.succeeded` records the card Payment and moves an `open` Invoice to `paid`; against an Invoice that is no longer open it still records the Payment (unless one already stands) and flags a refund due on the Activity entry. `payment_intent.canceled` clears the stored PaymentIntent from an open Invoice so the next visit to the pay screen makes a new one. Since [#3446](https://github.com/markgoho/doula-cloud/issues/3446) the failed event also sets `invoices.payment_failed_at`, which the portal reads as `paymentFailed` until `processing`, `canceled` or `succeeded` clears it.

The PaymentIntent offers exactly `card` and `us_bank_account` ([#3446](https://github.com/markgoho/doula-cloud/issues/3446), ADR-0076's 2026-12-14 amendment), and every connected account requests the v2 merchant capability `ach_debit_payments` (v1's `us_bank_account_ach_payments`) at creation. An account created before that change has to request it once, `POST /v2/core/accounts/<id>` with `configuration.merchant.capabilities.ach_debit_payments.requested: true`; pre-launch that is only the Sandbox accounts.

`payment_intent.processing` marks a payment on its way ([#2225](https://github.com/markgoho/doula-cloud/issues/2225)): a US bank debit stays `processing` for up to 4 business days, and the Invoice stays `open` meanwhile, so `invoices.payment_processing_since` holds the fact beside it. Every Staff and Client read of the Invoice says "Payment on its way" while it is set, and `payment_intent.succeeded`, `payment_intent.payment_failed` or `payment_intent.canceled` clears it. The handler retrieves the PaymentIntent first, so a late delivery for a payment that already finished marks nothing, and finds the Invoice by the PaymentIntent id the Invoice stores.

`refund.created` (#1009) records a refund a Practice makes from her own Stripe Dashboard against the charge, keyed on the Refund object's id and matched to the card Payment by its PaymentIntent. There is no credit note any more: DoulaCloud no longer raises a Stripe Invoice.

`refund.failed` and `refund.updated` ([#1410](https://github.com/markgoho/doula-cloud/issues/1410)) report a Refund that Stripe took and could not deliver: the Client's bank sent it back, or the Practice canceled it from her Dashboard. Both events carry the same Refund object, and only its `status` decides: `failed` or `canceled` writes a `refund_failed` row in `payments` pointing at the Refund, so it stops counting as money returned, and any other status changes nothing. One failure can send both events, and either can arrive before `refund.created`; the row is written once in every order. Stripe puts the money back in the Practice's Stripe balance.

`account.updated` is no longer what we act on. A v2 account **does** still emit v1 snapshot `account.updated` on the connected account — an earlier #247 note claimed otherwise, from a check that listed the *platform's* `/v1/events` where connected-account events never appear. What is true is that the v1 payload carries the v1 model (three booleans), which cannot express the four-valued capability statuses the `practices` columns now hold. The authoritative v2 state comes as a thin event.

One Stripe event destination also carries one `event_payload` — subscribing a single destination to both a thin and a snapshot event type is rejected outright. Hence two Connect routes, not one.

All three surfaces share `STRIPE_API_KEY` and nothing else. **Three endpoints, three secrets**: `STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_WEBHOOK_SECRET`, `STRIPE_ACCOUNT_WEBHOOK_SECRET`.

Connect is configured for **direct charges** — Stripe's "your merchants collect payments directly", the Customer → Merchant → You shape. Every Invoice is created with `Params.StripeAccount` set to the Practice's connected account (`payments/stripe_api_client.go`), so the Client's money lands in the Practice's balance and never passes through ours. The alternative — the platform collecting and then paying recipients — would put Client funds on our balance sheet and make us a money transmitter.

Accounts v2 makes that explicit where v1 left it implied. Account creation sets `defaults.responsibilities.fees_collector` and `losses_collector` to `stripe` — both are mandatory for a merchant configuration and have no default — meaning the Practice's own account is billed Stripe's processing fee and absorbs a disputed charge. `identity.country` is likewise required at create time and is hardcoded `us`, matching the USD credit Price and the USD invoice currency. See [ADR-0007](adr/0007-connect-account-state-is-two-capabilities-and-a-requirements-list.md).

DoulaCloud takes **no per-transaction cut**: there is no `ApplicationFeeAmount` anywhere. Practices pay for credits in a separate transaction, which is what surface A is.

### The price of a Credit

Sandbox Price, USD, one-time. One credit is one Engagement, which is one birth, or postpartum care sold on its own. The first price, $20.00, was settled on #439 against a $500–$2,000 birth engagement: 4% at the bottom of that range and 1% at the top, and about $30 a month for a doula carrying roughly 1.5 births a month, which is ordinary practice-management pricing. A joining Practice was to be granted three Credits for each Staff member it has on the day it joins, so nobody rides the whole pilot free and nobody hits a wall in week one; no pilot ran, and [ADR-0067](adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md) withdrew that grant.

**The Terms are the authority for that number, not the Price** ([#1834](https://github.com/markgoho/doula-cloud/issues/1834)). Each version of the Terms of Service states the price in its text (the version of 2026-10-03 says "A Credit costs $20.00"), and each version of the Terms in `api/internal/legal/history.json` carries that amount as `creditPriceCents`. Checkout charges the amount of the version in force at `clock.Now(ctx)`, and the Billing screen shows the same amount, read the same way. `STRIPE_CREDIT_PRICE_ID` only names the credit Product, through one of its Prices: the BFF reads the Product off that Price, then uses the active, one-time, USD, `tax_behavior: exclusive` Price on that Product whose `unit_amount` is the amount the Terms state. If no such Price exists, the purchase is refused; it is never charged at some other amount. So the variable never moves when the price does. Before #1834 it did: #448 archived `price_1U7NKZ…` at $5.00 and moved the variable to `price_1U9yTw…` at $20.00.

A version that charges more per Credit than the version before it counts only once it has been published in ops (see below). A rise in the history that was never published emailed nobody, so checkout keeps the old price after its date. A version that lowers the price needs no publication. `api/internal/legal/legal_test.go` holds that every version of the Terms states a price, that a version that raises it carries a `PriceRise` reason, and that a version with a reason raises it.

### A rise in the price of a Credit

The Terms promise: "If the price of a Credit ever rises, we email each Owner at least 60 days before, with the reason. A rise never changes a Credit you already bought: it keeps the price you paid for it, and until the new price starts you can buy as many Credits as you like at the old one." A rise is carried out in this order:

1. **A new Price.** Add the new amount to `credit_prices` in both `terraform/stripe-sandbox` and `terraform/stripe-live`, beside the old one (`{ "2000" = true, "2500" = true }`), and `apply` each, at any time before the date. The module creates it on the same Product with `tax_behavior: exclusive`. Stripe cannot edit `unit_amount` on an existing Price, and `automatic_tax` refuses to compute on a Price without `tax_behavior: exclusive`. Keep the old amount in the list: checkout charges it until the date.
2. **A new version of the Terms.** One commit adds the new text (a new `TermsOfService<date>.svelte` in `site/src/lib/legalTexts/`, stating the new price), an entry in `api/internal/legal/history.json` with `material` true, the new `creditPriceCents`, and the `priceRise` reason, and its mirror in `site/src/lib/legal.ts`. The version's date is the day the new price starts, at midnight UTC. The same commit changes every other place that states the price by hand, since nothing can print it there:
   - `docs/copy/terms-of-service-page.md`, the copy of the newest text, which this commit rewrites for the new version anyway.
   - `docs/marketing/message.md`, `docs/copy/home-page.md` and `docs/copy/pricing-page.md`, the marketing site's copy. They write a whole-dollar price with no cents, "$20". `docs/copy/pricing-page.md` also states the cost of three, six and twelve Credits, which the spec does not read.
   - `docs/copy/pay-per-birth-page.md`, the copy of the `/pay-per-birth` search page ([#3088](https://github.com/markgoho/doula-cloud/issues/3088)). It also states the cost of two Credits, which the spec does not read. The page prints both from `creditPriceForCopy`.
   - `docs/copy/contractor-doulas-page.md`, the copy of the `/contractor-doulas` page. It also states the cost of five Credits, which the spec does not read. The page prints both from `creditPriceForCopy`.
   - `docs/copy/doula-medicaid-billing.md`, the copy of `/doula-medicaid-billing`. The page prints the price from `creditPriceForCopy`.
   - `docs/copy/doula-payment-schedule.md` and `docs/copy/doula-on-call-schedule.md`, the copy of those two pages. Both print the price from `creditPriceForCopy`.
   - `docs/copy/vendor-listings.md`, the text pasted into the Capterra and G2 listings. It writes "$20" in the Credit sentence and in the starting-price row. A listing already published on either site is the founder's to edit by hand, because the spec reads only this file.
   - `docs/copy/compare-spreadsheets.md` and `docs/copy/postpartum-doula-hours.md`, the copy of those two pages. The first also states the cost of three Credits, which the spec does not read. Both pages print the price from `creditPriceForCopy`.
   - `docs/copy/compare-honeybook.md`, `docs/copy/compare-dubsado.md` and `docs/copy/compare-doulado.md`, the copy of the three comparison pages under `/compare/` ([#3085](https://github.com/markgoho/doula-cloud/issues/3085)). Each also states the cost of three, six and twelve Credits and, for a flat price, how many births a year cost less on DoulaCloud, which the spec does not read, so a rise recomputes those counts by hand. The pages print the price and the counts from `creditPriceForCopy`.
   - `docs/copy/qa-facts.md`, the facts the Q&A answers from ([#4569](https://github.com/markgoho/doula-cloud/issues/4569)), and `docs/copy/qa-questions.md`, what it is tested on. The second also states a year's cost at 25 and 30 births, which the spec does not read. The test set is run again before the change merges.
   - `docs/copy/ask-page.md`, the Q&A's saved answers, which also state the cost of three and of six births. `site/src/lib/askWords.spec.ts` reads those.

   `site/src/lib/creditPriceCopies.spec.ts` fails when any of these documents states a price other than the newest version's, and when this list leaves one out. `site/src/lib/legalTexts.svelte.spec.ts` fails when a version's text states a price other than its own `creditPriceCents`. Every page that states the price reads it and needs no edit: `/terms` prints it with `creditPrice` from `site/src/lib/legal.ts` at each build, so it changes at the first daily build on or after the date, the Billing screen gets it from the BFF, and the marketing site's pricing copy is to print it with `creditPrice` when [#868](https://github.com/markgoho/doula-cloud/issues/868) and [#284](https://github.com/markgoho/doula-cloud/issues/284) build it. `GLOSSARY.md` (**Credit**) and step 2.1-a of `docs/test-plans/evaluator-doula.md` name the Terms as the price, not a number. The records of what was decided or found on a date keep the price they were written with: the ADRs, `docs/research/`, `docs/journeys/`, and a closed gap's row in a test plan.
3. **Publication 60 days ahead.** Publish the version in ops, as "Publishing a version of the Terms or the Privacy Policy" says. It refuses a rise fewer than 60 days before its date, and refuses any version of the Terms whose price no active Price from step 1 charges, so a forgotten Price is found now and not on the date. It queues the email to each Owner with the reason, and its `legal_version_publications` row keys the act in the Operator log that records who published the rise and when. From then on the Billing screen shows the new price and its date under today's price.
4. **The switch on the date.** Nobody acts. At midnight UTC on the date, checkout charges the new amount and so picks the new Price. Archive the old Price after that, not before, by setting its entry in `credit_prices` to `false` in both roots and applying; `STRIPE_CREDIT_PRICE_ID` can keep naming it, since an archived Price still names its Product.

A Credit already bought keeps its price: each lot stores the `unit_price_cents` it was paid at (migration 00052), and each Checkout Session carries the `terms_version` that set its price in its metadata.

### No PHI reaches Stripe

Settled by #30, enforced in #78. The credit flow sends a Practice id and a count. The invoice flow sends a Client's name and email. Any new Stripe field is subject to the same rule.

## Local webhook delivery

Stripe cannot reach a laptop, so the Stripe CLI holds an outbound connection open and replays events to a local URL.

```
cd app && bun run dev:full     # terminal 1
bash scripts/stripe-listen.sh  # terminal 2
```

`stripe-listen.sh` forwards straight to the BFF, not through the vite proxy: a signature check reads the exact request bytes, and one hop fewer is one fewer thing to have rewritten them. The BFF it forwards to is the worktree's own, on `127.0.0.1:<18080 + shift>`, where the offset is the number in the nearest `.port-offset` above the script, read the way `app/e2e/ports.ts` reads it ([#2201](https://github.com/markgoho/doula-cloud/issues/2201)). The main checkout has no file, so it is offset 0 and `18080`; offset 1 is `18180`, and offset 10 is `18130` (`portShift` in `app/e2e/ports.ts` is the formula). The script prints the address it chose. Run it from the same worktree as the `dev:full` it feeds.

**It runs two listeners.** One takes every snapshot event (`--all-snapshot`): the platform's go to `/api/stripe/webhook` (`--forward-to`) and the connected accounts' to `/api/stripe/connect-webhook` (`--forward-connect-to`). The other takes the one Accounts v2 thin event the account route handles, `v2.core.account[configuration.merchant].capability_status_updated`, to `/api/stripe/account-webhook`. It names that event in `--events` and forwards it with `--forward-to`. Since Stripe CLI 1.55, one session cannot send snapshot and thin events to different places. `--thin-events` and `--forward-thin-to` are deprecated, and the CLI says "Snapshot and thin events cannot share one destination". A `--forward-to` with none of `--events`, `--all-snapshot` or `--all-thin` is refused, and a thin event that no listener names is never delivered.

**All three local secrets are the same value, on purpose.** The CLI signs everything it forwards with one secret, which belongs to its login and not to a session. Both listeners print the same secret, and it does not change between restarts. Deployed, they really are three different secrets, because they come from three separately created destinations.

Read the current one back at any time with `stripe listen --print-secret`.

## Deployed webhook endpoints

They point at the raw Cloud Run URL — the one `gcloud run services describe` reports for itself, `https://doula-api-850855848778.us-central1.run.app`, not the legacy `doula-api-yrg7ybdc2q-uc.a.run.app` form. Both reach the same service; the reported one is the one to trust. Not `https://app.doula.cloud/api/…`. Keeping webhooks on the raw `run.app` URL keeps them independent of the load balancer's DNS and certificate renewal — a webhook carries no cookie and no session, so it never needs the app's domain.

`csrf.Wrap` lets them through: a Stripe POST carries no `Origin` header, and the rule is "no Origin, no rejection" (`api/internal/csrf/wrap.go:26`, enforced at `wrap.go:44`; the origin list is resolved in `api/main.go:47-70`).

**`terraform/stripe` is the authority for this table** ([#2390](https://github.com/markgoho/doula-cloud/issues/2390), [ADR-0034](adr/0034-terraform-owns-the-shape-not-the-image-and-apply-stays-off-ci.md)'s 2026-10-31 amendment). Each route's events, payload, `events_from` and `snapshot_api_version` are in `terraform/stripe/destinations.json`, and the module applies them to both accounts. `api/internal/payments/stripe_destinations_test.go` and `api/internal/billing/stripe_destinations_test.go` fail when a handler takes an event its route is not subscribed to, or the route is subscribed to one no handler takes, and when a snapshot route pins any version but the one `stripe-go` sends. `api/stripe_destinations_test.go` holds the routes to the ones `routes_webhook.go` mounts. So adding a handled event is one line in `destinations.json` and an `apply` in each account, never a by-hand `POST`. `terraform/stripe-sandbox` and `terraform/stripe-live` differ only in the key and the mode; [docs/infrastructure.md](infrastructure.md#stripe-state) has the state and the keys.

| Endpoint | Events | Payload | `events_from` | Sandbox | Live |
| --- | --- | --- | --- | --- | --- |
| `/api/stripe/webhook` | `checkout.session.completed`, `charge.dispute.created`, `charge.dispute.closed`, `charge.dispute.funds_withdrawn` | snapshot | `@self` | `we_1U7NT01rKoVEA79vnOcBFqtV`, enabled, imported | created by [#2463](https://github.com/markgoho/doula-cloud/issues/2463) |
| `/api/stripe/account-webhook` | `v2.core.account[configuration.merchant].capability_status_updated` | thin | `@self` | `ed_test_61VGn5QffuUmiONhX16VGl100QSQI7KSJpC2tKXrs4xU`, enabled, imported | created by #2463 |
| `/api/stripe/connect-webhook` | `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.processing`, `payment_intent.canceled`, `refund.created`, `refund.failed`, `refund.updated` | snapshot | `@accounts` | `we_1U7Ocp1rKoVEA79vT9AXETKU`, enabled, imported | created by #2463 |

The two `we_…` rows were created as v1 webhook endpoints, and Stripe lists them as v2 event destinations too, so the module imports them as it imports the `ed_test_` row. Their signing secrets do not change.

`invoice.marked_uncollectible` (#2224) and `payment_intent.processing` (#2225) were added to the Sandbox destination by hand on 2026-10-31, with `POST /v2/core/event_destinations/{id}`. That gap, code a manual command ahead of the Sandbox and silently ahead of live, is what #2390 closes.

The two Connect rows are one feature, split by Stripe's own constraint: an event destination has one `event_payload`, and the account events are thin while the Invoice events are snapshot. The Connect snapshot destination pins `snapshot_api_version` to `2026-07-29.dahlia`, the version `stripe-go v86.3.0` sends on every request (`api_version.go`), so a delivered object always deserializes into the structs the SDK ships. The platform destination has no `snapshot_api_version`, so it renders at the account's default API version. Provider `0.3.0` can only set one by replacing the destination, which would roll its signing secret, and `PostPurchaseWebhookHandler` accepts any version (`stripe.WithIgnoreAPIVersionMismatch`). `unpinnedSnapshotRoutes` in `api/internal/payments/stripe_destinations_test.go` names this one exception. The live account's is created fresh, so `terraform/stripe-live` pins it to the same version as the Connect one (`snapshot_api_versions`, #2463).

Both are created over `/v2/core/event_destinations`, not the v1 `/v1/webhook_endpoints` surface, and neither carries a `connect=true` flag — v2 replaced that with `events_from`.

### What `terraform/stripe` cannot hold

Provider `0.3.0` manages Products, Prices and event destinations, and not the account itself, so these stay by hand in each account and nothing turns red when one changes. Sandbox state read with `stripe get /v1/account` on 2026-10-31; a row it cannot show says so.

| Setting | Where | Sandbox | Live |
| --- | --- | --- | --- |
| Connect settings: Accounts v2, the `merchant` configuration, direct charges, hosted onboarding | Dashboard, Connect settings | Set up for #247; not readable through the API | By hand before the switch, [#2384](https://github.com/markgoho/doula-cloud/issues/2384) |
| Platform profile: name, website, statement descriptor | Dashboard, Business details | `business_profile.name` "Doula Cloud sandbox", `url` `https://doula.cloud`, statement descriptor `DOULA.CLOUD` | [#387](https://github.com/markgoho/doula-cloud/issues/387) | <!-- brand:ignore: the name Stripe has stored on the Sandbox account, quoted as read -->
| Business details: legal entity, address, bank account | Dashboard, activation | Not required in a Sandbox | #387 |
| Tax settings: origin address, Stripe Tax registrations | Dashboard, Tax | Off; SaaS sales tax is a launch question (below) | #387 |
| `support_address` | Dashboard only | `null` | #387 |

### `events_from` is not the same for the two Connect destinations

The account destination is **`@self`**, not `@accounts`, and getting this wrong is silent — the destination stays `enabled`, `status_details` stays `null`, and nothing is delivered. It cost a debugging round on #247 and `events_from` cannot be patched, so a wrong one means delete, recreate, and roll the signing secret.

The rule: a v2 Account is an object the **platform** owns, so events about it are emitted on the platform. An Invoice raised with the `Stripe-Account` header belongs to the **connected account**, so those are `@accounts`.

Proved rather than reasoned. With the account destination on `@accounts`, a freshly created v2 Account emitted `capability_status_updated` and no request reached Cloud Run at all. A second destination on `@self`, pointed at the same route, delivered on the next account create. Recreated on `@self`, the route now answers `200` and logs the handler dropping an account no Practice claims.

The Invoice destination's `@accounts` is **not** verified this way — that needs a Practice that has finished onboarding and raised a real Invoice, which is the walk #247 still owes. If `invoice.paid` turns out not to arrive, this is the first thing to check.

Both Connect secrets are in Secret Manager and wired to the service. Two things that were not obvious when setting them up:

- **A new secret needs its own IAM binding.** Cloud Run's runtime service account (`doula-api-runtime@doula-cloud.iam.gserviceaccount.com`) is granted `roles/secretmanager.secretAccessor` **per secret**, not at the project level, so a freshly created secret is unreadable and the deploy fails with `Permission denied on secret`. Grant it with `gcloud secrets add-iam-policy-binding <name> --member=serviceAccount:… --role=roles/secretmanager.secretAccessor`.
- **`:latest` resolves at every instance start.** A secret exposed as an environment variable is read when Cloud Run starts an instance, not when the revision is created ([Cloud Run: configure secrets](https://cloud.google.com/run/docs/configuring/services/secrets)), so a new version under `latest` reaches the next instance that scales up, with no deploy. That is why the Stripe secrets are pinned; see the next section.

Set out of band on purpose, for the reason the section after next gives.

A signing secret is returned **once**, in the create response — for an event destination, only if the request asks for it by name via `include: ["webhook_endpoint.signing_secret"]`. Neither retrieve nor list ever shows it again. If it is lost, roll it in the dashboard and add a new Secret Manager version, then name that version in `terraform/cloud_run.tf` (next section). A destination the module creates, which is every live one ([#2463](https://github.com/markgoho/doula-cloud/issues/2463)), has its first secret in Terraform state, because provider `0.3.0` always asks for it on create. That one is rolled at once and only the rolled secret goes to Secret Manager ([docs/infrastructure.md](infrastructure.md#stripe-state)).

## A Practice for testing stays on the Sandbox

A Practice the operator marked for testing in ops never reaches the live Stripe account ([#4710](https://github.com/markgoho/doula-cloud/issues/4710)). `doula-api` holds two sets of Stripe values and picks one by the Practice's `for_testing` mark, for Credits, connected accounts and Client payments: `STRIPE_*` for every Practice, and `STRIPE_SANDBOX_*` for one for testing. Before the switch to live both sets are the Sandbox, so nothing differs but the names.

- **It cannot fall back to live.** On a live key the service refuses to start without all six Sandbox values, or with a key among them that is not a test one (`stripemode.LoadAccounts`). `doula-ops` refuses the same way without its `STRIPE_SANDBOX_API_KEY`.
- **Each webhook route takes events from both accounts.** The secret that verified an event says which account sent it, and the event's `livemode` has to match. An event acts only on a Practice on its account: a purchase for one on the other account is refused with a 400, and a Connect event is dropped as one nobody claims.
- **The mark is fixed once there is something at Stripe.** On the live account ops refuses to change it for a Practice with a Stripe Customer or connected account, because neither exists on the other account. Mark a Practice before it buys a Credit or connects.
- **The Sandbox's event destinations keep pointing at production**, since a Practice for testing needs their events.
- ops's System screen names the main account's mode and undelivered events. Its webhook health counts events from both.

## The Stripe secrets are pinned to a version

Since [#2406](https://github.com/markgoho/doula-cloud/issues/2406), `terraform/cloud_run.tf` attaches each of the four Stripe secrets at a version number, not `latest`:

| Secret | Version |
| --- | --- |
| `doula-cloud-stripe-api-key` | 1 |
| `doula-cloud-stripe-webhook-secret` | 1 |
| `doula-cloud-stripe-connect-webhook-secret` | 1 |
| `doula-cloud-stripe-account-webhook-secret` | 2 (version 1 is still enabled, and unused) |

The `STRIPE_SANDBOX_*` values name the same secrets at these same versions, and keep them when the switch to live moves the others.

**Adding a version to one of them has no effect until a PR names it.** The new value sits in Secret Manager unused; the service changes only when a PR changes the number in `cloud_run.tf` and the founder runs `terraform apply` (ADR-0034). That matters because of the #2361 guard: `STRIPE_MODE` is a plain value in the same file, and an `sk_live_` key under `latest` with `STRIPE_MODE=test` would make every new instance refuse to start. Pinned, the live secrets can be added ahead of the go-live switch, and the switch is one PR changing four version numbers and `STRIPE_MODE` together. A rollback is the same PR reverted.

`VAPID_PRIVATE_KEY` is pinned for the same reason: its pair, `VAPID_PUBLIC_KEY`, is a plain value in the same file. The other secrets stay at `latest`. `DATABASE_URL` is named `:latest` by `ci.yml`'s deploy step on every push, so a pin here would be undone by the next deploy. `MAILGUN_API_KEY`, `MAILGUN_WEBHOOK_SIGNING_KEY`, `GITHUB_DISPATCH_TOKEN` and `GITHUB_FEEDBACK_TOKEN` each stand alone, with nothing in this repo they must agree with, and a new version of one is a rotation meant to take effect.

## Why the deployed Stripe values are set out of band

`ci.yml`'s deploy step carries `env_vars_update_strategy: merge`, and `secrets` merges by default too. The Stripe env vars and secret references were set directly with `gcloud run services update`, and every later push merges on top of them rather than replacing them. **Verified, not assumed**: after the update, `DATABASE_URL` and `EXPECTED_ORIGINS` were both still on the service.

The alternative — naming the Secret Manager secrets in `ci.yml`'s `secrets:` line beside `DATABASE_URL` — is the tidier record, but it makes a green deploy depend on secrets that only exist after a human has opened the Stripe account. That ordering is why it stays out of band.

The commands that produced the current state, so it can be rebuilt:

```
gcloud secrets create doula-cloud-stripe-api-key --replication-policy=automatic --data-file=-
gcloud secrets create doula-cloud-stripe-webhook-secret --replication-policy=automatic --data-file=-
gcloud secrets add-iam-policy-binding <secret> \
  --member serviceAccount:doula-api-runtime@doula-cloud.iam.gserviceaccount.com \
  --role roles/secretmanager.secretAccessor
gcloud run services update doula-api --region us-central1 \
  --update-env-vars APP_BASE_URL=…,STRIPE_CREDIT_PRICE_ID=… \
  --update-secrets STRIPE_API_KEY=…,STRIPE_WEBHOOK_SECRET=…
```

## The clearinghouse (Stedi)

Claims, eligibility checks and Payer enrollments go through one port, `api/internal/clearinghouse` (spec [#3461](https://github.com/markgoho/doula-cloud/issues/3461)). Production credentials are configuration only: nothing real is called from CI, a laptop or the local stack.

- **One endpoint.** `POST /api/clearinghouse/webhook`, the clearinghouse's event destination. Outside every session middleware; the Standard Webhooks signature (`webhook-id`, `webhook-timestamp`, `webhook-signature`, HMAC-SHA256 with `STEDI_WEBHOOK_SECRET`) is the credential. A timestamp more than five minutes from now is refused; the clearinghouse documents no tolerance, so refusals show by outcome on the operator's System screen (route `stedi`) and the tolerance is `clearinghouse.WebhookTolerance`.
- **Where its destination is made.** In the clearinghouse's dashboard or API, pointing at the deployed `https://<doula-api>/api/clearinghouse/webhook`. A test-mode key's destination receives test events only; an event stamped for the other account is refused.
- **Thin events.** An event names a resource and the handler fetches it through the port, so a Practice's data never rides the webhook. A later ticket registers a handler for each kind in `Deps.ClearinghouseEvents` and touches no endpoint code.
- **Local stack and e2e.** No key, so `clearinghouse.Fake`. To drive the endpoint, post a body signed with `clearinghouse.SignWebhook` and the secret the stack set.
- **Production credentials (#3482).** Elephantine LLC's Stedi account was upgraded to production on 2026-12-16, with Stedi's BAA accepted in the upgrade. Cloud Run reads `doula-cloud-stedi-api-key` and `doula-cloud-stedi-webhook-secret` as `latest`: version 2 of each is the production key and the signing secret of the production event destination `doulacloud-api-production`, and `STEDI_MODE=production`. Version 1 of each is the test key and the secret of the former test destination `doulacloud-api`. That destination pointed at the same URL, so its test events were refused with `400` until Stedi warned it was near its retry limit; it was deleted on 2026-12-19, and the Stedi account's test mode has no event destination. A new one must not point at the deployed API, which runs in production mode and refuses every test event. The two secrets' shells and grants are in `terraform/secrets.tf`; the versions are added by hand, as for the other secrets.
- **Test mode stays synthetic.** A test key answers mock eligibility checks and submits test claims (`usageIndicator` `T`), and supports neither enrollment nor real-time claim status.
- **Rerunning the smoke test (#3482).** `api/internal/clearinghouse/stedi_smoke_test.go` is behind the `stedismoke` build tag, so no gate runs it. It calls the real adapter with Stedi's documented eligibility mock request and a synthetic claim, and logs each response. A claim with a delay reason goes to Stedi's older professional claim endpoint, the one with a field for it (#3864), and has its own two tests. Load the test key into the one command's environment, never a file: `STEDI_API_KEY="$(gcloud secrets versions access 1 --secret=doula-cloud-stedi-api-key --project=doula-cloud)" go test -tags stedismoke -run TestStediSmoke -v -count=1 ./internal/clearinghouse/` from `api/`. It loads version 1, the test key, because a production account submits test claims only with a test key; real-time claim status answers `403` "not available in Test Mode" by design.

### The NPI registry (NPPES)

Before a Payer enrollment is started or sent, the BFF asks the public NPI registry about the Practice's billing NPI ([#3917](https://github.com/markgoho/doula-cloud/issues/3917)), through `api/internal/npiregistry`. It asks about a person's own NPI when they save it on their account ([#4297](https://github.com/markgoho/doula-cloud/issues/4297)).

- **How many calls.** One for each Start or Send, and one for each save of an NPI, less those an answer from the last 24 hours covers. Saves are limited to 20 an hour for each session. Nothing asks on a schedule. NPPES is free.
- **New egress, no variable, no key.** `GET https://npiregistry.cms.hhs.gov/api/?version=2.1&number=<npi>`, over the service's ordinary outbound path. The NPI is the only thing sent about anyone.
- **Only where `STEDI_MODE=production`.** Anywhere else NPIs are made up, so CI, a laptop and the local stack never call it and hold nothing back.
- **When it is down.** The call is given ten seconds. The person sees that the NPI was not checked and may go on, which is recorded; pressing Start again asks again. A person's own NPI is kept with nothing to press: the screen and the record say it was not checked, and saving again asks again.
- **Asking the live registry once by hand.** `go test -tags nppessmoke -run TestNPPESSmoke -v -count=1 ./internal/npiregistry/` from `api/`. It asks about one hospital's public NPI. No gate runs it.
- **A pair another Practice holds** is released by hand: `docs/runbooks/release-a-held-npi.md`.

## CI stays on the fakes

`bun run test:e2e` sets no Stripe variables, so `api/internal/billing` and `api/internal/payments` run against their injected fakes (`stripe_fake.go` in each). That is deliberate:

- A GitHub-hosted runner has no public URL, so Stripe could not deliver a webhook to it without a tunnel process inside the job.
- The Sandbox is one shared, stateful environment. Parallel CI runs would create Customers, Checkout Sessions and connected accounts in the same place and read each other's rows.
- It would make a green suite depend on a third party being up.

The fakes are the thing under test in CI. The Sandbox is the thing a human walks, once, when the code changes.

## No Playwright spec drives a Stripe page

Decided with the above. Checkout, the Account Link and the hosted invoice are Stripe's own pages: their DOM is not ours, it changes without notice, and a spec over it would assert Stripe's markup rather than our product. The parts we own — the Credits screen, the Getting paid settings screen, the Invoice section — are covered up to the redirect and from the redirect back. What happens in between is walked by hand, per the run logs in `docs/test-plans/`.

## Account posture: platform, not merchant of record

Stripe's onboarding offers Managed Payments, where Stripe becomes the merchant of record: legally the seller, registering for and remitting sales tax and VAT, absorbing chargebacks, for 3.5% on top of the card fee. DoulaCloud does not take it.

It suits a business that only ever sells its own product. DoulaCloud has a second surface where the Practice is the merchant and we are the platform, and every merged Stripe code path assumes the platform posture: our own Price, our own Checkout Session, our own Customer, our own webhook, and Standard connected accounts underneath. Stripe Tax and Radar for Fraud Teams are both left off for the same reason — neither is needed in the Sandbox, and SaaS sales tax is a launch question, not a Sandbox one.

Stripe then offers four products, and two stay on: **Send invoices** and **Build a platform**. The second is Connect, described in plain words — "let your customers accept payments and receive payouts through your product". It appears only inside the Sandbox, so the same screen shown before entering one offers three options and hides it. **Create subscriptions** is off because #45 settled that there is no subscription and no tiers — a Practice prepays per Engagement, and the purchase is a one-time Checkout Session in `mode=payment`. **Collect tax** is off because Stripe Tax wants an origin address and a tax code per Price before it does anything, and SaaS sales tax is a launch question rather than a Sandbox one.

The same screen offers **"Connect to a platform instead"**. That link reads backwards: it makes this account a *connected account* under someone else's platform, which is the role a Practice plays. Connect is enabled separately, on its own dashboard page.

Stripe says all of this is changeable later, and it is.

## First-time setup

There is no wizard. `scripts/stripe-setup.sh` was retired in `e1ff4eb` once the deployed service was pointed at Stripe; only `scripts/stripe-listen.sh` remains. Copy `app/.env.example` to `app/.env.local` and fill it from the sections above: the Sandbox API key and Price id from the Stripe dashboard, the three webhook secrets from one `stripe listen --print-secret`, and the Mailgun key paired with the account's sandbox domain.

## The payer rates file

`api/internal/payerrates/rates.json` holds what each payer pays a doula for (ADR-0074, #3462): codes with modifiers as their own field, units, rates in cents by region and effective date, limits, and sources with the date each was read. The BFF embeds it with `go:embed`. `app/src/lib/payerRates.json` and `site/src/lib/payerRates.json` are generated copies; each has a parity spec that fails the build when it differs. It holds no variable and no secret.

**How it is updated.** Add a dated row (never edit a rate in place; end the row it replaces with `effectiveTo`), move the jurisdiction's `checkedOn` and `recheckBy`, run `bun run --cwd app sync-payer-rates`, and commit all three files in one PR. A jurisdiction past its `recheckBy` fails the build in `api/` and in `site/`.
