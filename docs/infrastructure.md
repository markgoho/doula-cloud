# Infrastructure: what Terraform owns, and what stays by hand

This is the specification [#797](https://github.com/markgoho/doula-cloud/issues/797) asked for. It names every resource in the `doula-cloud` GCP project, says which of them Terraform owns and which stay by hand with a reason, and settles the four mechanical questions — the Cloud Run image conflict, who may run `apply`, where state lives, and how the first apply is made safe. The decision itself is recorded in [ADR-0034](adr/0034-terraform-owns-the-shape-not-the-image-and-apply-stays-off-ci.md). The Terraform itself lives at `terraform/` at the repo root, split into `versions.tf` (the `required_version`/`required_providers`/GCS backend), `provider.tf`, and one file per resource kind — `cloud_run.tf` today, from [#1044](https://github.com/markgoho/doula-cloud/issues/1044); #1045 through #1048 add the rest to this same directory and share this state.

**If you are about to provision something by hand, this page is the boundary.** Anything in the "Terraform owns it" table below must be added to the configuration and applied, not created in a console. Anything in the "stays by hand" table is yours to create, and the reason it is not in code is written beside it.

## Why this exists

[#481](https://github.com/markgoho/doula-cloud/issues/481) is the case. `docs/environment.md` claimed ten Cloud Scheduler jobs existed and three did; four outboxes shipped after that ticket was filed and were never provisioned, two of them with no ADR-0013 nudge either, so they did not run at all for three days. Documentation cannot notice that. `terraform plan` can, and running it as a red CI job is the whole of what is being bought here.

**Repeatable provisioning is not the argument, and should not be made.** One project, one environment, provisioned once. The argument is drift detection, plus the one-time forcing function an import pass applies: every resource in the project has to be accounted for before it can be imported, which is how the two unaccounted Cloud Run services below finally got an answer.

## The inventory, read from `gcloud` on 2026-09-08

Read against the live project, not from documentation. This table supersedes the one on #797, which was incomplete — Artifact Registry, the Workload Identity pool, Cloud Run and Cloud Tasks IAM, and Firestore were all missing from it.

| Resource | What is there | Owned by Terraform? |
| --- | --- | --- |
| Cloud Run services | `doula-api` only — `redirecturl` and `shortenurl` (2nd-gen Cloud Functions) were deleted 2026-09-08 (#1043) | `doula-api` yes, minus its image |
| `doula-api` env vars and secret references | 21 — 12 plain values, 9 Secret Manager references. It was 19 (9 and 10) until [#1183](https://github.com/markgoho/doula-cloud/issues/1183) added the three `INTERNAL_OIDC_*` values and took `NOTIFICATION_WORKER_SECRET` off the service | Yes |
| Cloud Run service IAM | `allUsers` → `roles/run.invoker` on `doula-api` | Yes, since [#1205](https://github.com/markgoho/doula-cloud/issues/1205). #1044 imported the service and not its IAM policy, so neither `allUsers` disappearing nor a second principal joining `roles/run.invoker` showed up in a diff until this |
| Cloud Scheduler jobs | `process-outbox-drain` (`*/5 * * * *`), `verify-practice-pages` (`*/15 * * * *`), `ops-check` (`*/15 * * * *`, on `doula-ops`, [#4093](https://github.com/markgoho/doula-cloud/issues/4093), [#2487](https://github.com/markgoho/doula-cloud/issues/2487)) | Yes |
| Cloud Tasks queues | `doula-cloud-notification-nudge` | Yes |
| Cloud Tasks queue IAM | `doula-api-runtime@` → `roles/cloudtasks.enqueuer` (`850855848778-compute@` until #1051) | Yes |
| Secret Manager secrets | 16, `doula-cloud-hud-user-api-token` ([#3709](https://github.com/markgoho/doula-cloud/issues/3709), read by `nyc-zips.yml` through its own `*_deploy_accessor` grant since [#3892](https://github.com/markgoho/doula-cloud/issues/3892)), `doula-cloud-openrouter-api-key` ([#3304](https://github.com/markgoho/doula-cloud/issues/3304), which replaced `doula-cloud-anthropic-api-key` when the summaries moved to OpenRouter) and `doula-cloud-legiscan-api-key` ([#3242](https://github.com/markgoho/doula-cloud/issues/3242)) among them, and one fewer when a human `apply` — outstanding — following [#1192](https://github.com/markgoho/doula-cloud/issues/1192) deletes `doula-cloud-notification-worker-secret`. `doula-cloud-qa-openrouter-api-key` ([#4572](https://github.com/markgoho/doula-cloud/issues/4572)), the Q&A's own OpenRouter key ([ADR-0085](adr/0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md)), was created on Google Cloud's website on 2026-12-25 with its first version ([#4582](https://github.com/markgoho/doula-cloud/issues/4582)) and adopted by an `import` block: `doula-api-runtime@` alone has an accessor grant on it, no deploy or ops account does, and `doula-api` mounts it ([#4583](https://github.com/markgoho/doula-cloud/issues/4583)) | 14 shells and their accessor grants yes, versions no; 2 not owned — the 15th (Firebase's own OAuth token), never owned, see the by-hand table, and the 16th (`doula-cloud-notification-worker-secret`), taken out of the configuration by #1192 but not yet destroyed live |
| Service accounts | `github-action-733741680@`, `terraform-plan@` (#1044), `doula-api-runtime@` (#1051), `internal-caller@` (#1183), `firebase-adminsdk-rq3g0@`, `firebase-app-hosting-compute@`, `850855848778-compute@` (Google-created default) | `github-action-733741680@`, `doula-api-runtime@`, `internal-caller@` and, since [#1091](https://github.com/markgoho/doula-cloud/issues/1091), `terraform-plan@` yes — every account this project created; the three Google-created ones no |
| Project-level IAM bindings | 35 role bindings, 38 principal-role pairs, 23 distinct principals — #1043 removed `roles/cloudfunctions.developer` and `roles/cloudfunctions.admin` (each the sole binding for its role), #1044 then added `terraform-plan@`'s three (`roles/viewer`, `roles/iam.securityReviewer`, `roles/iam.workloadIdentityPoolViewer`), and #1051 traded `roles/editor` on `850855848778-compute@` for two grants on `doula-api-runtime@` (`roles/cloudsql.client`, already a role in the policy, and the new `doulaApiStaffAccounts` custom role). The principal count is unchanged because the default compute account left the policy entirely as the runtime account entered it, and `roles/editor` survives with one member, `850855848778@cloudservices`, a Google service agent. [#1078](https://github.com/markgoho/doula-cloud/issues/1078) then removed `roles/secretmanager.secretAccessor` from `github-action-733741680@`, which took the role out of the policy altogether — that account was its only project-level member — while leaving the principal count alone, since it still holds eight other roles | Yes, for the non-service-agent ones |
| Service-account-level IAM bindings | Six, on four accounts, read from `gcloud iam service-accounts get-iam-policy` for [#1091](https://github.com/markgoho/doula-cloud/issues/1091): `roles/iam.workloadIdentityUser` for the `github-actions` pool's `markgoho/doula-cloud` principal set on both `terraform-plan@` and `github-action-733741680@`; `roles/iam.serviceAccountTokenCreator` for `markgoho@gmail.com` on `terraform-plan@` and on `internal-caller@`; and `roles/iam.serviceAccountUser` on `doula-api-runtime@` for the deploy identity and for itself. `850855848778-compute@`'s policy is empty since #1051 | Yes, all six. None of them is covered by any project-level resource, which is the whole reason this row exists: three — both `workloadIdentityUser` bindings and `markgoho@gmail.com`'s on `terraform-plan@` — were invisible to `plan` until #1091. The other three were written as resources when the accounts they sit on were created, by #1051 and #1183 |
| Workload Identity pool and provider | pool `github-actions`, provider `github` | Yes |
| Artifact Registry repositories | `api`, `cloud-run-source-deploy`, `firebaseapphosting-images` — `gcf-artifacts` was deleted 2026-09-08 (#1043) | `api` yes; the other two no |
| Cloud SQL instance | `doula-cloud-pg`, POSTGRES_16, `db-f1-micro`, ZONAL, public IP, `sslMode: TRUSTED_CLIENT_CERTIFICATE_REQUIRED`, 10 GB, 7 backups retained, `deletionProtectionEnabled: true` (#1044 turned it on; #1048 imported the instance to match). Point-in-time recovery and `retainBackupsOnDelete` were both off when this was read; [#2363](https://github.com/markgoho/doula-cloud/issues/2363) turns both on, see [Recovery point](#recovery-point) | Instance settings and databases yes; users no |
| Cloud SQL databases and users | databases `doula_cloud`, `postgres`; users `app_runtime_login`, `site_builder_login`, `postgres` | Databases yes, users no |
| GCS buckets | `doula-cloud-attachments`; `doula-cloud-site-data` (#3341); `doula-cloud-tfstate` (#1044); `doula-cloud.firebasestorage.app`, `run-sources-…` — `gcf-v2-sources-…` and `gcf-v2-uploads-…` were deleted 2026-09-08 (#1043) | `doula-cloud-attachments` and `doula-cloud-site-data` yes; the rest no, `doula-cloud-tfstate` deliberately so — see [State](#state) |
| Firestore | one `(default)` FIRESTORE_NATIVE database, created by Firebase | No |

The paragraph below is #1047's reading, kept as it stood so the import it justifies can still be checked against it. #1051 moved it since: 36 roles and 39 pairs, because the default compute account's `roles/editor` went and `doula-api-runtime@` arrived holding two — `roles/cloudsql.client` and the `doulaApiStaffAccounts` custom role. The owned-pair count is 21, not 20.

#797's "34 project-level IAM bindings" is the role count as it stood before #1043; it was 35 after #1043 removed two roles and #1044 added `terraform-plan@` as a principal with three of its own. The number that matters for Terraform is the principal-role pairs — 37 before #1043, 38 now (#1043 removed two, #1044 added three) — because `google_project_iam_member` is one resource per pair. Read fresh from `gcloud projects get-iam-policy doula-cloud` for this ticket (#1047) rather than carried forward from an earlier count: 18 of the 38 pairs belong to Google's own service agents, which the boundary below leaves alone, and the other 20 are owned and imported here — the nine on `github-action-733741680@`, three each on `firebase-adminsdk-rq3g0@` and `firebase-app-hosting-compute@`, one on the default compute account, one on `markgoho@gmail.com`, and the three #1044 added on `terraform-plan@`. The 18/20 split does not simply carry the pre-#1044 count forward with three added: it is the direct result of categorizing all 38 live pairs against the boundary above, and it is what #1047 actually imported — 24 resources in total, of which 20 are these project IAM pairs (the other 4 are the service account, the two Workload Identity resources, and the Artifact Registry repository).

Those numbers are the snapshot #1047 imported, not today's policy: #1051 has since removed the default compute account's pair and added two on `doula-api-runtime@`, and #1078 has removed one of the nine on `github-action-733741680@`, leaving it eight. The row above carries the current counts; this paragraph is kept as the derivation that produced the import.

## What Terraform owns

Each of these is a resource in the configuration, and a difference between the configuration and the live project makes `plan` non-empty and the CI job red.

| Resource | Terraform resource | Why it is owned |
| --- | --- | --- |
| The two Cloud Scheduler jobs | `google_cloud_scheduler_job` | This is #481's failure verbatim. A missing job is invisible today and a red `plan` tomorrow. Since [#1183](https://github.com/markgoho/doula-cloud/issues/1183) both authenticate with an `oidc_token` minted for `internal-caller@`, with `audience` set explicitly to `doula-api`'s base URL — the default is the full target URI, which the guard refuses — so neither job spec holds a secret and neither does state. |
| The uptime checks, their alert policies, the alert window and `alert-window@` | `google_monitoring_uptime_check_config`, `google_monitoring_alert_policy`, `google_cloud_scheduler_job`, `google_service_account`, `google_project_iam_custom_role`, `google_project_iam_member` | [#1403](https://github.com/markgoho/doula-cloud/issues/1403): a check deleted by hand would be silence, not an alert. Each policy's `enabled` is ignored, because the `alerts-off-*`/`alerts-on-*` jobs move it every night and the daily `plan` runs inside the night window. See `docs/environment.md`, "Uptime checks and the founder's phone". |
| The Cloud Tasks queue and its IAM binding | `google_cloud_tasks_queue`, `google_cloud_tasks_queue_iam_member` | ADR-0013's nudge path. The queue existing without the enqueuer binding is a silent half-configuration, which is exactly the class of thing being caught. |
| `doula-api`'s service configuration and its IAM binding | `google_cloud_run_v2_service`, minus the fields in [The Cloud Run image conflict](#the-cloud-run-image-conflict); `google_cloud_run_v2_service_iam_member` | 22 environment variables and secret references (19 when this was written), including `EXPECTED_ORIGINS` and `APP_BASE_URL` as `https://app.doula.cloud` and `LOAD_BALANCER_IP` for `clientip` (#3716), set out of band by `gcloud run services update`, with nothing but `docs/environment.md` recording that they should be there. Each one is a `500` waiting to happen if a deploy ever drops it. Since #3716 the container image also bundles `app/build`, which `api/internal/staticweb` serves beside `/api/*`. The IAM member is `allUsers` → `roles/run.invoker`, owned since [#1205](https://github.com/markgoho/doula-cloud/issues/1205): the load balancer, the marketing site's remaining `/api/public/**` rewrite and the Stripe and Mailgun webhooks to the `run.app` URL all forward an anonymous request, so anything less than `allUsers` turns every call into a `403`. Losing it silently takes the whole BFF offline; a second principal joining `roles/run.invoker` reaches the service directly. Both used to be invisible to `plan` — #1044 imported the service and never its IAM policy. |
| Secret Manager secret shells | `google_secret_manager_secret` | The container, its replication policy, and its accessor grants. A secret that exists with the wrong accessor fails at container start, which is the failure #743 walked by hand. |
| `github-action-733741680@` and its grants | `google_service_account`, `google_project_iam_member`, `google_secret_manager_secret_iam_member` | The identity every deploy runs as. Its eight project roles (ten until #1043 removed `roles/cloudfunctions.developer`, nine until #1078 removed `roles/secretmanager.secretAccessor`) are the highest-value thing in the project to have reviewable. The secret-level grants that replaced it live beside the secrets they are granted on, in `terraform/secrets.tf`: #1078's two (the migration and site builder DSNs), the LegiScan key's (#3242), the OpenRouter key's (#3304) and the HUD USER token's (#3892), five in all, so the honest inventory of what a deploy can read is `grep -rn github_action terraform/` rather than one project role. [#1091](https://github.com/markgoho/doula-cloud/issues/1091) added the binding that made all of it reachable in the first place: `roles/iam.workloadIdentityUser` for the `github-actions` pool's `markgoho/doula-cloud` principal set, a `google_service_account_iam_member` on the account itself, which no project-level resource covered. |
| `doula-api-runtime@` and its grants | `google_service_account`, `google_project_iam_custom_role`, `google_project_iam_member`, `google_secret_manager_secret_iam_member`, `google_cloud_tasks_queue_iam_member`, `google_storage_bucket_iam_member`, `google_service_account_iam_member` | The identity the API container runs as, created by [#1051](https://github.com/markgoho/doula-cloud/issues/1051). Its whole point is that the set of things it can do is small and written down: a grant added to it by hand is a red `plan`, which is the only thing that keeps it small. The custom role is there because Identity Platform has no resource-level IAM — the only way to narrow a project-wide grant is to narrow the permissions, and `roles/firebaseauth.admin` would let the container rewrite ADR-0026's sign-in configuration. Its `roles/iam.serviceAccountUser` binding for the deploy identity is owned here too — the equivalent binding on the default compute account was made in a console and was never a resource at all, the same gap [#1091](https://github.com/markgoho/doula-cloud/issues/1091) closed for `terraform-plan@` and for the deploy identity. |
| `doula-ops`'s service configuration and its IAM binding | `google_cloud_run_v2_service`, minus its image; `google_cloud_run_v2_service_iam_member` | The Platform operator's service ([ADR-0062](adr/0062-the-platform-operator-works-in-a-separate-app-at-ops-doula-cloud-with-its-own-service-and-database-role.md)), created by this configuration in [#2472](https://github.com/markgoho/doula-cloud/issues/2472) rather than imported. The same split as `doula-api`: `deploy-ops` in `ci.yml` sets the image (bundling `ops/build` via `api/internal/staticweb`, #3716) and nothing else. At most one instance, because `dbpool.OpsMaxInstances` sizes its Postgres pool for one, and `api/internal/dbpool/dbpool_test.go` reads the limit out of `cloud_run.tf`. Ingress `all` and an `allUsers` invoker, for the same reason as `doula-api`'s: the load balancer's `ops.doula.cloud` host reaches it, and the operator session is the boundary. |
| The external Application Load Balancer for `app.doula.cloud` and `ops.doula.cloud` | `google_compute_global_address`, `google_compute_region_network_endpoint_group`, `google_compute_backend_service`, `google_compute_url_map`, `google_compute_managed_ssl_certificate`, `google_compute_target_https_proxy`, `google_compute_target_http_proxy`, `google_compute_global_forwarding_rule` | [#3716](https://github.com/markgoho/doula-cloud/issues/3716), ADR-0056 as amended: the Google Cloud Load Balancing path that took app and ops off Firebase Hosting, a product Google's covered-products page lists. `doula-web-ip` is the one global address for both names (`terraform output doula_web_ip`), with a Google-managed certificate for the pair. Each host's default backend is its own service through a serverless NEG, with CDN off: `doula-api` and `doula-ops` serve the static bundle and `/api/*` themselves. One path rule per host, `/_app/immutable/*`, goes to a second backend service on the same NEG with Cloud CDN on (`USE_ORIGIN_HEADERS`, no negative caching, a cache key without cookies or query string), so only the hashed files are ever cached and an API response cannot be, whatever headers it sends. Google's HIPAA page lists Cloud CDN as covered and says not to request caching of PHI; the path split is how this meets that. Ops takes the same split because it is the same few lines. Port 80 redirects to HTTPS. The load balancer does not narrow ingress; both services stay `all`. The static files' compression and `Strict-Transport-Security` are sent by `api/internal/staticweb`, which sends `Vary: Accept-Encoding` so the cache keeps one copy per encoding; `/api/*` JSON is compressed by `api/internal/httpcompress` ([#3742](https://github.com/markgoho/doula-cloud/issues/3742)). |
| `doula-ops-runtime@` and its grants | `google_service_account`, `google_project_iam_custom_role`, `google_project_iam_member`, `google_secret_manager_secret_iam_member`, `google_service_account_iam_member` | The identity `doula-ops` runs as. `roles/cloudsql.client`; secret access on its own DSN, `doula-cloud-pg-ops-runtime-dsn`, and on the Stripe platform key `doula-api` reads; and a custom role, `doulaOpsStaffSecondFactor`, holding `firebaseauth.users.get` and `firebaseauth.users.update` — what clearing a Staff member's second factor calls (#2483) — in place of `roles/firebaseauth.admin`, for the same reason `doula-api-runtime@` has one. The deploy identity's `roles/iam.serviceAccountUser` on it is what lets `deploy-ops` name it. |
| `terraform-plan@` and its grants | `google_service_account`, `google_project_iam_member`, `google_service_account_iam_member`, `google_storage_bucket_iam_member` | The identity the drift check runs as. Owned since [#1091](https://github.com/markgoho/doula-cloud/issues/1091); its three project roles were already owned by #1047, but the account shell and every binding a `plan` needs to authenticate and refresh were not. A drift check cannot report the loss of the thing it needs in order to run, so those bindings are the one part of this project where "watched by a red plan" had to be arranged rather than assumed. `roles/storage.objectUser` on `gs://doula-cloud-tfstate` is the deliberate exception, in the by-hand table, because that bucket is not owned at all. |
| The Workload Identity pool and provider | `google_iam_workload_identity_pool`, `google_iam_workload_identity_pool_provider` | The attribute condition on this provider — today `assertion.repository == 'markgoho/doula-cloud'` — is the single string that stops another GitHub repository from minting tokens for this project. It has never been reviewed in a diff because it has never been in a file. |
| Non-service-agent project IAM | `google_project_iam_member` | Google's own service agents (`service-…@gcp-sa-*`, `…@cloudservices`, `…@cloudbuild`, and the handful of other Google-managed accounts holding an equivalent platform role) are excluded: the platform creates and repairs them, and importing them means Terraform proposing to delete a binding Google will immediately recreate. Everything else — the GitHub Actions account, the Firebase accounts, the default compute account, `terraform-plan@`, and `markgoho@gmail.com`'s `roles/owner` — is owned. |
| Artifact Registry `api` | `google_artifact_registry_repository` | The repository, not the images in it. Same split as Cloud Run: Terraform owns the shape, CI owns the contents. |
| `doula-cloud-pg` instance settings and databases | `google_sql_database_instance`, `google_sql_database` | Tier, disk, backup schedule, retention, SSL mode and deletion protection. `docs/environment.md` describes none of these today, so nothing would notice if a backup schedule were turned off. `log_error_verbosity` is in [Log settings](#log-settings-4013). |
| The `_Default` log bucket's retention, and Cloud Logging's audit config | `google_logging_project_bucket_config`, `google_project_iam_audit_config` | See [Log settings](#log-settings-4013). Until [#4013](https://github.com/markgoho/doula-cloud/issues/4013) the 30 days was Google's default, so nothing would notice a change. The audit config is authoritative for `logging.googleapis.com` alone; `google_project_iam_policy` stays out. |
| `doula-cloud-attachments`, and the two grants on it | `google_storage_bucket`, `google_storage_bucket_iam_member` | A project-owned bucket. It carries uniform bucket-level access and enforced public-access prevention, and no lifecycle rule or versioning; nothing in the repository records any of that, so nothing would notice it being relaxed. #1051 added the first grant, `roles/storage.objectUser` for `doula-api-runtime@`; [#1091](https://github.com/markgoho/doula-cloud/issues/1091) added the second, `roles/storage.legacyBucketReader` for `terraform-plan@` — the "Who may apply" table below records that `plan` cannot refresh this bucket without it, so removing it by hand used to take the drift check off the very bucket it is granted on, and produce no diff saying so. The bucket's remaining bindings are the `projectEditor`/`projectOwner`/`projectViewer` legacy convenience roles GCS creates with every bucket, which follow the project policy and are not owned; `google_storage_bucket_iam_member` is per-member, so owning `terraform-plan@`'s membership of `legacyBucketReader` leaves `projectViewer:doula-cloud`'s membership of the same role alone. |
| `doula-cloud-site-data`, and the two grants on it | `google_storage_bucket`, `google_storage_bucket_iam_member` | The Practice-page bundle ([#3341](https://github.com/markgoho/doula-cloud/issues/3341)): `practice-pages.yml` writes it and the site deploy reads it, so the site build never connects to the database. Private and uniform like `doula-cloud-attachments`, with no versioning and no soft delete, so an erased Practice leaves no older copy behind. `github-action-733741680@` holds `roles/storage.objectUser` on it; `terraform-plan@` holds `roles/storage.legacyBucketReader` for the drift check. |

## Recovery point

`doula-cloud-pg` restores to any moment in the last 7 days, not only to the last daily backup. [#2363](https://github.com/markgoho/doula-cloud/issues/2363) turned on point-in-time recovery with `transaction_log_retention_days = 7`, the most the ENTERPRISE edition allows, alongside the 7 most recent daily backups (taken at 08:00 UTC). Before #2363 a restore could lose up to a day of writes, which once the live Stripe key is on `doula-api` means `credit_ledger` and Invoice rows that Stripe still has and the database no longer does.

- **Recovery point:** the moment before the failure, if it is within the last 7 days. Before that, a restore goes only to one of the 7 most recent daily backups.
- **Restore target:** always a new instance. Cloud SQL cannot restore a point in time onto `doula-cloud-pg` itself.
- **Deleting the instance:** `retain_backups_on_delete = true` keeps its backups after the instance is gone, so deletion protection failing is no longer the same event as losing every backup.

The restore drill and the storage cost of the transaction logs are recorded on #2363 once they are measured.

`doula-cloud-attachments` keeps a deleted or overwritten object in soft delete for 7 days (`soft_delete_policy`, 604,800 seconds, `terraform/storage.tf`), the same window as the database backups. A restore within that window is `gcloud storage restore`. `doula-cloud-site-data` has no soft delete or versioning. A test restore on 2026-12-25 took 2.2 seconds and gave back the same bytes (#3718).

### Files after a database restore

A restored database does not know the files stored after the restore point. Four sweeps run with the outbox drain, every five minutes, and delete each file that no row names: Signed PDFs (`contracts/`), Message attachments (`messages/`), enrollment task PDFs (`enrollment-tasks/`) and Staff pictures (`staff-pictures/`). Each run reads one page of 1,000 files of each kind, and `stored_object_sweeps` holds where the next run starts, so a run's work does not grow with the bucket ([#4396](https://github.com/markgoho/doula-cloud/issues/4396)). So over one pass of the bucket after a restore they delete every such file whose Contract, Engagement, task or Staff member is in the restored database, up to 200 of each kind a run. A file whose parent is not in it stays ([#4335](https://github.com/markgoho/doula-cloud/issues/4335)). A pass of 10,000 files of one kind takes 55 minutes, and of 1,000,000 three and a half days. Each run that deletes something reads its page again, so it adds five minutes.

**Pause the drain before `doula-api` uses the restored database.** This also stops the scheduled retry of queued mail until it is resumed. The daily `terraform plan` reports the pause as drift until then; do not apply over it. After 20 minutes the founder's phone gets "The outbox drain is not succeeding", which is expected here ([The drain's alert](#the-drains-alert-4396)).

1. Pause it:

   ```sh
   gcloud scheduler jobs pause process-outbox-drain --location=us-central1 --project=doula-cloud
   ```

2. Point `doula-api` at the restored instance.
3. List the files with the time each was stored, and note those later than the restore point:

   ```sh
   gcloud storage ls --long "gs://doula-cloud-attachments/**"
   ```

4. For each one to keep, put its row back from the old instance, which a restore leaves in place. If the row cannot come back, copy the file to a prefix no sweep reads, and delete the copy when it is no longer needed, because an Erasure does not find it there:

   ```sh
   gcloud storage cp "gs://doula-cloud-attachments/<path>" "gs://doula-cloud-attachments/recovered/<path>"
   ```

5. Resume it. The sweeps then delete each file that still has no row:

   ```sh
   gcloud scheduler jobs resume process-outbox-drain --location=us-central1 --project=doula-cloud
   ```

**If the drain already ran,** the files can be restored for 7 days. Pause the drain first, or the next run deletes them again. Each deletion is one log line with the file's path:

```sh
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="doula-api" AND textPayload:"which no row names"' --project=doula-cloud --freshness=7d --format="value(timestamp,textPayload)"
```

Restore each path, then go on from step 4:

```sh
gcloud storage restore "gs://doula-cloud-attachments/<path>"
```

A row in the restored database can also name a file deleted since the restore point, such as a picture that was replaced. `gcloud storage restore` brings that file back the same way.

### A file the store refuses to delete ([#4447](https://github.com/markgoho/doula-cloud/issues/4447))

A sweep skips a file that no row names and that Cloud Storage refuses to delete, and goes on to the next one. It tries the file again on each pass. A refusal is a `403` whose reason is a hold (`objectUnderActiveHold`), retention (`retentionPolicyNotMet`) or an access policy (`forbidden`, `insufficientPermissions`).

`refused_stored_objects` holds one row for each skipped file. The row goes when the file is deleted or a row names it.

**The report is one log line a day for each file.** The first is written when the file is first refused. It does not text the founder's phone, so look for it:

```sh
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="doula-api" AND textPayload:"the store refuses to delete"' --project=doula-cloud --freshness=2d --format="value(timestamp,textPayload)"
```

The line gives the file's path, the time it was first refused, how many files of that kind are refused, and Google's reason. To look at the file without changing it:

```sh
gcloud storage objects describe "gs://doula-cloud-attachments/<path>"
```

- **A hold or retention:** the description shows `temporary_hold`, `event_based_hold` or `retention_expiration`. Nothing in DoulaCloud sets one, so a person did. When it ends, the next pass deletes the file.
- **An access policy:** the description shows nothing wrong. Access is granted on the whole bucket (`terraform/storage.tf`), so look there first: `gcloud storage buckets get-iam-policy gs://doula-cloud-attachments`. `doula-api-runtime@` should hold `roles/storage.objectUser`. Another role that can list but not delete refuses every file.

**Some failures are not one file's, and still make the drain answer `500`.** The sweep of that kind then keeps its place, and the other sweeps and outboxes still run:

- The bucket cannot be listed.
- A delete fails for any reason but a refusal: a timeout, a `401`, a `429` or a `5xx`.
- An access policy refuses several files in one run and none is deleted. That is the access to the bucket.
- More than 20 files of one kind are refused. That is a fault in the bucket or in the access to it.

### The older path of a Signed PDF

Until [#299](https://github.com/markgoho/doula-cloud/issues/299) (2026-09-07) a Signed PDF was stored at `contracts/<engagement>/signed.pdf`, with no Contract in the path. Production holds one, stored on 2026-08-25. No sweep deletes a file with this path, named or not, because the sweep finds a file's Contract by the id in its path.

A Contract names that file, so it is kept on purpose. Checked on 2026-12-24 in Cloud SQL Studio as `postgres`: Contract `2869b239-8261-4c3a-a2a5-54aca33a85f0`, `signed` at 2026-08-25T14:10:15Z, holds that path in `signed_pdf_object_path`. This query only reads and is the check to run again before anyone deletes the file. A row whose `signed_pdf_object_path` is that path means that the file is a Signed PDF to keep. No such row means that nothing names it:

```sql
SELECT id, status, signed_at, signed_pdf_object_path FROM contracts
 WHERE engagement_id = '02bdcc58-ea14-460f-ab88-c440735b46f1'
    OR signed_pdf_object_path = 'contracts/02bdcc58-ea14-460f-ab88-c440735b46f1/signed.pdf';
```

## The drain's alert ([#4396](https://github.com/markgoho/doula-cloud/issues/4396))

`google_monitoring_alert_policy.drain_not_succeeding` in `terraform/monitoring.tf` texts the founder's phone when no run of the outbox drain has answered `200` for about 20 minutes. The drain runs every five minutes, so that is three failed runs in a row, and one failure during a deploy does not fire it. It closes on its own a few minutes after the next run that succeeds. It is on the waking-hours window with the others: a drain that stops in the night is texted at 07:00.

**It counts successes, not failures.** `google_logging_metric.outbox_drain_succeeded` counts the `200` lines for `/api/internal/outboxes/drain` in `doula-api`'s request log, and the policy fires when the count stays at zero. So one alert covers a drain that answers `5xx`, one that is refused, and a `process-outbox-drain` job that is paused or deleted, which writes no failure to count. "An outbox is not being drained" does not cover these: it needs a row that is due, and the file sweeps have none.

**When it fires:**

1. Read what the drain said. Each outbox or sweep that failed is one line that names it:

   ```sh
   gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="doula-api" AND textPayload:"outbox: drain"' --project=doula-cloud --freshness=1h --format="value(timestamp,textPayload)"
   ```

2. If there is no line, look at the job. `state` should be `ENABLED`:

   ```sh
   gcloud scheduler jobs describe process-outbox-drain --location=us-central1 --project=doula-cloud
   ```

**Cost.** Nothing today. From September 1, 2027 at the earliest, Google charges $0.35 a month for each metric an alert policy names, and $0.50 for each million points its query returns ([pricing](https://cloud.google.com/stackdriver/pricing), read 2026-12-23), so this one is about $0.35 a month. A log-based metric is charged by the bytes it stores, after the first 150 MiB a month, and this one stores a point every five minutes.

## The check's alerts and `doula-api`'s 5xx ([#2487](https://github.com/markgoho/doula-cloud/issues/2487))

ADR-0062's table names what reaches the founder's phone. The `ops-check` job asks `doula-ops` every 15 minutes, and each failing signal is one log line that a policy in `terraform/monitoring.tf` matches (`docs/environment.md` lists the lines). A log alert texts when the line appears and at most once every six hours after that while it repeats. A night's failure is texted at 07:00 because each signal stays failing, or is reported for 12 hours, past the hours the policies are off.

Two policies do not read those lines:

- **`api_failing`** counts Cloud Run's own `request_count` for `doula-api`, so a request that never reached the code counts too. It fires on 5 or more `5xx` answers in 15 minutes.
- **`check_not_running`** fires when `google_logging_metric.ops_check_ran` has had no point for an hour. The check writes its last line whatever it finds, so silence means the job is paused, refused or failing. It is built as the drain's alert is, with a 30-minute window that has to stay empty for 30 minutes.

**A notice owed to Stedi has a clock of 24 hours** ([#3906](https://github.com/markgoho/doula-cloud/issues/3906)). It is texted within about 15 minutes in waking hours, or at 07:00 after a night, and it repeats every six hours until ops has it recorded as sent. The text carries no Practice's name.

## Log settings ([#4013](https://github.com/markgoho/doula-cloud/issues/4013))

Three settings from the [log review](compliance/log-review.md), risk R-9 in the [risk analysis](compliance/risk-analysis.md). Set in Terraform by PR [#4272](https://github.com/markgoho/doula-cloud/pull/4272); applied 2026-12-23.

| Setting | Value | What it does |
| --- | --- | --- |
| `log_error_verbosity` on `doula-cloud-pg` (`terraform/cloud_sql.tf`) | `terse` | Postgres's server log leaves out `DETAIL`, `HINT`, `QUERY` and `CONTEXT`, so a violated constraint no longer prints the row. The message stays, and a data exception's message still quotes the refused value. What Postgres returns to the API does not change. Google lists the flag as needing no restart. |
| `_Default` log bucket retention (`terraform/logging.tf`) | 30 days | The value Google sets by default, now stated. The provider takes over the existing bucket on create, so there was no import, and removing the resource leaves the bucket as it is. |
| Data Access audit logs for `logging.googleapis.com` (`terraform/logging.tf`) | `DATA_READ` and `ADMIN_READ` | Records who read log entries, and who listed logs or read the logging configuration. |

Two decisions by the founder, 2026-12-23:

- **Data Access audit logs for Cloud Logging are on**, so a read of a log is recorded. `DATA_WRITE` is left out: Google lists no Cloud Logging method under it.
- **`terraform-plan@` keeps log read access.** `hosting-edge-check.yml` reads the request log as that account, through `roles/viewer`. Its reads are recorded too.

What the audit record does not do:

- A live tail (the `TailLogEntries` call, which `gcloud logging tail` makes) writes no audit log.
- The entries land in `_Default`, so they last 30 days. The founder and `terraform-plan@` can read them.

The volume is small: the readers are the founder, one daily check, and each `terraform plan`, which reads the bucket's settings. The first 50 GiB a month of logs is free for the project, and 30 days of storage is included.

## Static caching and version skew ([#2706](https://github.com/markgoho/doula-cloud/issues/2706), [#3716](https://github.com/markgoho/doula-cloud/issues/3716))

`app` and `ops` are single-page apps served from `200.html`, and each deploy replaces the hashed `/_app/immutable/` chunks. Since #3716 they are bundled into `doula-api` and `doula-ops` and served by `api/internal/staticweb` on Cloud Run, no longer by Firebase Hosting, which now serves the marketing site alone. The rules the static handler keeps:

- Everything is `Cache-Control: no-cache`, so a browser revalidates the HTML shell on every load. Without it a browser could keep the previous deploy's shell after chunks it imports were deleted.
- `/_app/immutable/` is `public, max-age=31536000, immutable`, since a file's name changes whenever its content does.
- A missing path under `/_app/` is a `404`, not the shell as `200 text/html`, which the browser would run as a broken module.
- Text files of 1 KiB or more are sent brotli or gzip, by what the browser accepts, as Hosting did. `Strict-Transport-Security: max-age=31536000` (no `preload`, no `includeSubDomains`) is on every response from a service with `WEB_ROOT` set, the API's included.
- `Referrer-Policy: no-referrer` is on the same responses ([#4012](https://github.com/markgoho/doula-cloud/issues/4012)). A browser still sends `Origin` on a `fetch` under it, which is what `api/internal/csrf` checks, but sends `Origin: null` on a plain HTML form's POST, so the app and ops must not post one. The marketing site has such forms, so `firebase.json` sets `strict-origin-when-cross-origin` there.
- The apps recover from skew they can still meet: `kit.version.pollInterval` (60 seconds) with `updated` makes the next navigation a full page load, and `app/src/lib/versionSkew.ts` reloads once, guarded for 30 seconds in `sessionStorage`, when a chunk fails to preload (`app/src/hooks.client.ts`, `ops/src/hooks.client.ts`).
- `app` has a service worker that keeps the build's files on the device and answers every page load with them ([#1929](https://github.com/markgoho/doula-cloud/issues/1929); `app/src/lib/appShell.ts` says how a deploy takes over). `service-worker.js` is `no-cache` like everything else, and a browser asks for it past its own cache on every page load. **To undo a bad worker, deploy a build without the fault**: revert the change on trunk, or route traffic back to the Cloud Run revision before it. The next page load fetches the worker that build carries, which takes over as soon as its files are on the device. (A revision from before #1929 carries a worker that waits for every open page to close; until then, page loads come from the server, because the worker in place has seen that the version is not its own.) If the bad worker is one that must be gone at once, deploy a `service-worker.js` whose `install` calls `skipWaiting()` and which has no `fetch` handler: page loads then go to the server. Do not delete the file: a browser that gets a `404` or the shell for it keeps the worker it has.

## What stays by hand

Nothing here is an oversight. Each line is a decision, and the reason is the point of the line.

| Resource | Why it is not in Terraform |
| --- | --- |
| Secret **values** (every `google_secret_manager_secret_version`) | A version's payload is stored in Terraform state in plaintext. Putting the Stripe key, the Mailgun key and three database DSNs in state trades one console step for a file that is worth more than the console. The shells are owned; the values are added with `gcloud secrets versions add`, as `docs/environment.md` already describes. |
| `doula-api`'s and `doula-ops`'s container images | `ci.yml`'s `deploy-api` and `deploy-ops` set them on every merge to trunk. See the next section — this is the one conflict that decides whether any of this works. `doula-ops` was created by Terraform rather than imported, from the `:trunk` tag `deploy-ops` pushes beside each `:<sha>`, so it carries no `build_config` residue and its `ignore_changes` has the four entries below plus `template[0].labels["goog-terraform-provisioned"]`: the provider stamps that label on a service it created, and `deploy-ops` copies it into each revision template, so the plan showed it removed after every deploy. |
| The `Founder phone` notification channel | An SMS channel's `labels.number` is the founder's phone number, and creating one needs a code sent to that phone. Made once in the console; `terraform/monitoring.tf` reads it by display name with a data source, so the number is in no file and the plan identity only lists it. Deleting or renaming it makes `plan` fail, once `local.founder_phone_channel_exists` is `true` ([#1403](https://github.com/markgoho/doula-cloud/issues/1403)). |
| Cloud SQL users and their passwords | `google_sql_user` writes the password to state. `app_runtime_login`, `site_builder_login` and `ops_runtime_login` are created by hand and their DSNs live in Secret Manager. The instance and the databases are owned; the logins are not. Create each login as `postgres` with `CREATE ROLE <login> LOGIN PASSWORD '…' IN ROLE <role>`, never with `gcloud sql users create`: that command makes the new login a member of `cloudsqlsuperuser`, which defeats the grants on the role it was meant to hold. Check the result with [Verifying the logins](#verifying-the-logins-2585). |
| Identity Platform configuration | `signIn.email`, the MFA settings, the authorized domains — including `app.doula.cloud`, which must be on the list before staff sign-in works at its new address (#3716). The Terraform provider covers `google_identity_platform_config` unevenly, and ADR-0026's two sign-in methods are a product decision walked by hand once. Revisit only if it drifts. |
| Firebase Hosting, Firestore, and the Firebase-created buckets | `firebase.json` and `.firebaserc` are already code and already deploy from CI; `doula-cloud.firebasestorage.app` and the `(default)` Firestore database were created by Firebase enabling itself and are managed by it. Adding a second owner would produce drift, not detect it. Since #3716 Firebase Hosting serves only the static marketing site (`doula.cloud`, the `site` target); `app` and `ops` left `firebase.json` and `.firebaserc`, and the old `doula-cloud-app` and `dc-ops` Hosting sites are no longer deployed. |
| Domains and their DNS records | Squarespace DNS is outside GCP. `doula.cloud` points at the Firebase Hosting `site` target; `mg.doula.cloud` carries Mailgun's SPF, DKIM and DMARC; `app.doula.cloud` and `ops.doula.cloud` point at the external Application Load Balancer (#3716) with `A` records to the IPv4 address `terraform output doula_web_ip`, and the load balancer's Google-managed certificate cannot issue until they resolve there. Record what was set, and the date, on #3716 when the cutover happens. |
| The Compute Engine API (#3716 cutover) | `compute.googleapis.com` is not enabled on `doula-cloud`, and the load balancer and Cloud CDN resources need it. Terraform owns no `google_project_service`, and this repo enables APIs by hand, so it is a step before the apply: `gcloud services enable compute.googleapis.com --project doula-cloud`. Until it is on, a full `terraform plan` of the compute resources can fail. Nothing in the PR enables it. |
| Cloud CDN on the hashed files (#3716 cutover) | Terraform turns it on; nothing is done in the console. After the apply, request one `https://app.doula.cloud/_app/immutable/<a file name from the build>` a few times and read the response headers: a cache hit carries an `age` header and repeats the first response's `date` (observed at the 2026-12-19 cutover; Cloud CDN sends no `cache-status` header). Request `https://app.doula.cloud/api/hello` and a missing `/_app/immutable/missing.js` and confirm neither carries `age` and the second is still a `404`. |
| The old Hosting sites, `doula-cloud-app` and `dc-ops` (#3716 cutover) | Removing the `app` and `ops` targets from `firebase.json` stops deploying to them; it does not take them down. Each keeps serving its last deploy, with its `/api/**` rewrite to `doula-api` or `doula-ops`, so the PHI path through Hosting stays open until the sites are disabled. After the load balancer answers on both names and sign-in works, run `firebase hosting:disable --site doula-cloud-app` and `firebase hosting:disable --site dc-ops`, then check that `https://doula-cloud-app.web.app/api/hello` and the `dc-ops` `web.app` address no longer answer. Do this before the first real Practice. |
| Reading `clientip` behind the load balancer (#3716 cutover) | What Cloud Run's front end appends to `X-Forwarded-For` behind a serverless NEG is not documented; Google documents `<client>, <load balancer address>` at the load balancer. `clientip.From` is written for that shape, the address written twice, and the address followed by one Google front-end address. After the cutover, make one request to `https://app.doula.cloud/api/hello` from a known address and read that request's `httpRequest.remoteIp` and `X-Forwarded-For` for `doula-api` in Cloud Logging. Confirm the entry the header's right-hand side carries after the client is `LOAD_BALANCER_IP` or a Google address in `hostingEdgeRanges`, and that a rate-limit row (`rate_limit_buckets`) from that request is keyed by the browser's address. A shape outside the three is a change to `clientip.From`, not a log to ignore. |
| `firebase-app-hosting-github-oauth-github-oauthtoken-a16322` | Created by Firebase App Hosting's Developer Connect integration for its own GitHub connection, not by DoulaCloud (#1046). Its only accessor is `service-850855848778@gcp-sa-devconnect.iam.gserviceaccount.com`, a Google service agent — already excluded from ownership by the row above, so importing the shell alone would own a resource whose one real grant Terraform can never manage, the same half-configuration this ticket exists to avoid on the eleven secrets it does own ([#1192](https://github.com/markgoho/doula-cloud/issues/1192) took the count from twelve). Same reasoning as the Firebase-created buckets and Firestore: Developer Connect creates and rotates this secret for itself, and a second owner would read as drift, not detect it. |
| Google-created service accounts and service agents | `850855848778-compute@`, `firebase-adminsdk-rq3g0@`, `firebase-app-hosting-compute@`, and every `service-…@gcp-sa-*` principal. The platform creates, grants and repairs these; Terraform proposing to remove a binding Google recreates makes `plan` permanently red, which is the failure mode this whole effort is trying to avoid. Since #1051 the default compute account holds **no project role and no grant anywhere in this project** — nothing runs as it — so there is nothing left here for Terraform to own even in principle. It cannot be deleted: Google recreates a project's default compute account, so an empty policy is the end state, not removal. |
| Artifact Registry `cloud-run-source-deploy`, `firebaseapphosting-images` | Both are created by a tool for its own use — `gcloud run deploy --source` and Firebase App Hosting. `gcf-artifacts` held the two functions' build images below and was deleted with them, 2026-09-08 (#1043). |
| `terraform-plan@`'s `roles/storage.objectUser` on `gs://doula-cloud-tfstate` | The one grant on the plan identity that is not owned, and only because the bucket it is granted on is not owned either — see [State](#state). Everything else about that account is a resource: the shell, its three project roles, its two service-account-level bindings, and its `roles/storage.legacyBucketReader` on the attachments bucket. The account itself was created by hand in #1044, before any Terraform existed, for the same reason the state bucket was; [#1091](https://github.com/markgoho/doula-cloud/issues/1091) imported it once there was a configuration to import it into. |
| The Terraform state bucket | It has to exist before Terraform runs. Created once by hand; the commands are in the [State](#state) section so the creation is repeatable even though it is not applied. |
| The GCS buckets Google made for builds | `run-sources-…`. Build scratch space, recreated on demand. `gcf-v2-sources-…` and `gcf-v2-uploads-…` were deleted 2026-09-08 (#1043) along with the two Cloud Functions that used them. |
| Mailgun, Stripe, GitHub | Outside GCP entirely. `docs/environment.md` is where these are described, and this specification does not move them. |
| goose migrations | Already code, already run by `ci.yml`'s `migrate` job, and compared with the deployed schema by its `schema-drift` job. Terraform owns the instance, never the schema. |

### Bringing up `doula-ops` (#2472)

`doula-ops` and the `dc-ops` site need these steps, in this order. Each stays by hand for the reason in the table above that covers it: Identity Platform configuration, Firebase Hosting, a Cloud SQL login, a secret's value, or, for the last, GitHub. Since #3716 `ops.doula.cloud` answers from `doula-ops` behind the external Application Load Balancer instead of `dc-ops`: its DNS record is an `A` record to `terraform output doula_web_ip`, as "Domains and their DNS records" says above; the steps below remain the record of how the operator service itself came up.

| # | Step | Done |
| --- | --- | --- |
| 1 | Allow tenants on `doula-cloud`'s Identity Platform (console) | Yes, 2026-11-01 |
| 2 | Create the operator tenant: id `operators-fj5ur`, display name `operators`, password sign-in on, email link off, `mfaConfig.state` `MANDATORY` with TOTP, and self-signup off (`client.permissions.disabledUserSignup` true). Self-signup off is not `allowPasswordSignup` false: on a tenant, that turns off password sign-in itself. Since [#2610](https://github.com/markgoho/doula-cloud/issues/2610) doula-ops admits only a login on its `operators` list, and the tenant's settings above are `terraform/identity_platform.tf`'s (all but `mfaConfig`, which that resource has no field for), so a change by hand shows as drift on `plan`. Self-signup must stay off | Yes, 2026-11-01; signup closed the same day |
| 3 | Add the founder's operator login, `mark@doula.cloud`, to tenant `operators-fj5ur`, with its email marked verified (`accounts:update` `emailVerified` true) when the login is created: Identity Platform refuses an authenticator app to an unverified email (`auth/unverified-email`), and `/enroll` then says so. Then add it to the operators list, per "Adding an operator" below. Its authenticator app is set up at the first sign-in on `ops.doula.cloud`, after step 11 | Yes, 2026-11-01 |
| 4 | Create the `dc-ops` Hosting site, which `.firebaserc`'s `ops` target names | Yes, 2026-11-01 |
| 5 | Connect `ops.doula.cloud` to `dc-ops`, and add its CNAME in Squarespace DNS | Yes, 2026-11-01 |
| 6 | As `postgres`, `CREATE ROLE ops_runtime_login LOGIN PASSWORD '<password>' IN ROLE ops_runtime` (00143 made the `ops_runtime` role). Not `gcloud sql users create`, which makes the login a member of `cloudsqlsuperuser`; run [Verifying the logins](#verifying-the-logins-2585) afterward | Yes, 2026-11-01 |
| 7 | `terraform apply -target=google_secret_manager_secret.pg_ops_runtime_dsn`, so the secret's shell exists to hold a value | Yes, 2026-11-01 |
| 8 | Add the DSN as the secret's first version: `postgres://ops_runtime_login:<password>@/doula_cloud?host=/cloudsql/doula-cloud:us-central1:doula-cloud-pg&sslmode=disable`, the shape `doula-cloud-pg-app-runtime-dsn` has | Yes, 2026-11-01 |
| 9 | A trunk run's `deploy-ops` has pushed `doula-ops:trunk`, the image Terraform creates the service from. Until step 10, the job pushes the image and skips the deploy with a warning | Yes, 2026-11-01 |
| 10 | `terraform apply`: the service account, its grants, `doula-ops`, its invoker, and `doula-api`'s `OPS_BASE_URL` and its #2432 scaling. If it fails on the service after creating it, `terraform untaint google_cloud_run_v2_service.doula_ops` before applying again, or the next plan proposes a replace that `prevent_destroy` refuses | Yes, 2026-11-01 |
| 11 | Re-run that trunk run's `deploy-ops`, which now deploys, then `deploy-ops-site` | Yes, 2026-11-01 |
| 12 | Add `ops` to the trunk ruleset's required status checks | Yes, 2026-11-01 |

### Verifying the logins (#2585)

Each Cloud SQL login must be a member of exactly one role, the role the migrations made for it, and of nothing else. In particular none may be a member of `cloudsqlsuperuser`, which is what `gcloud sql users create` grants. Run this as `postgres` after creating a login, and again after any change to one:

```sql
SELECT login.rolname AS login, array_agg(parent.rolname ORDER BY parent.rolname) AS member_of
FROM pg_roles login
LEFT JOIN pg_auth_members m ON m.member = login.oid
LEFT JOIN pg_roles parent ON parent.oid = m.roleid
WHERE login.rolname LIKE '%\_login'
GROUP BY login.rolname
ORDER BY login.rolname;
```

Expected result, three rows:

| login | member_of |
| --- | --- |
| `app_runtime_login` | `{app_runtime}` |
| `ops_runtime_login` | `{ops_runtime}` |
| `site_builder_login` | `{site_builder}` |

A `cloudsqlsuperuser` in any `member_of` is wrong, and so is a login whose list is `{NULL}` (no role). To fix a login that holds it, `gcloud sql users assign-roles <login> --instance=doula-cloud-pg --type=BUILT_IN --revoke-existing-roles --database-roles=<role>` leaves it with that role alone, and `gcloud sql users describe <login> --instance=doula-cloud-pg` shows its roles, both without the `postgres` password. `site_builder_login` was fixed that way on 2026-12-25. The roles come from `00002_practice_staff_tenancy.sql` (`app_runtime`), `00046_practice_page_slug.sql` (`site_builder`) and `00143_ops_runtime_and_operator_tables.sql` (`ops_runtime`).

### Adding an operator

doula-ops inserts no `operators` row: `ops_runtime` holds SELECT only on the table, and a sign-in whose identity UID has no row is refused with 403. A migration cannot seed one, because the UID belongs to a tenant that exists only in one environment. The founder adds a login with the tenant login created and its email marked verified (step 3), as the database owner (`postgres`), after reading the login's UID (`localId`) from the tenant's accounts:

```sql
INSERT INTO operators (identity_uid, name, email)
VALUES ('<localId of the login in operators-fj5ur>', '<name>', '<email>');
```

Removing a login from the list is `DELETE FROM operator_sessions WHERE operator_id = ...`, `DELETE FROM operator_passkeys WHERE operator_id = ...` and `UPDATE operator_connector_keys SET turned_off_at = now() WHERE operator_id = ... AND turned_off_at IS NULL`, then the row's removal as `postgres`; its past `operator_acts` rows keep a reference, so a login that has acted is better disabled in Identity Platform. Disabling it there does not stop its passkeys or its connector key: run the three statements above as well. The founder's own row, `mark@doula.cloud`, was made at its first sign-in on 2026-11-01, before this rule.

## The Cloud Run image conflict

This is the question that decides whether adopting Terraform is worth anything. `ci.yml`'s `deploy-api` runs `google-github-actions/deploy-cloudrun@v3` on every merge to trunk. If Terraform also owns what that action writes, `plan` is red after every merge, forever, nobody reads it, and the result is worse than not adopting Terraform at all.

**The mutation set is not a guess.** Two consecutive real CI deploys — `doula-api-00491-lrt` (trunk `26eab783`) and `doula-api-00492-b96` (trunk `c9097a3f`), eight minutes apart on 2026-09-09 — differ in exactly these places, and nowhere else:

- `spec.template.containers[0].image` — the tag, and with it the resolved digest
- the `commit-sha` label, at both the service and the revision-template level
- `client.knative.dev/nonce`, a per-revision label
- the revision's own name, `configurationGeneration`, `uid`, `resourceVersion` and timestamps

Everything else is byte-identical across the two: all 19 environment variables and secret references, the service account, `containerConcurrency`, the CPU and memory limits, the startup probe, `--min-instances=1`, the Cloud SQL instance attachment, and the `run.googleapis.com/client-name` and `client-version` annotations that record which tool wrote the revision. That is the useful result. Of the 19 values, `deploy-cloudrun` writes exactly two — `DATABASE_URL` through its `secrets:` input and `EXPECTED_ORIGINS` through `env_vars:` — and it is configured `env_vars_update_strategy: merge`, with `secrets:` merging by default, so the other seventeen are untouched by every deploy. Terraform can own all nineteen without ever contending with CI: the two the action writes are written back to the same values Terraform declares.

**So the split is: Terraform owns the shape, CI owns the image.** One `google_cloud_run_v2_service` resource, with a `lifecycle` block:

```hcl
lifecycle {
  ignore_changes = [
    client,
    client_version,
    template[0].containers[0].image,
    template[0].labels["commit-sha"],
  ]
}
```

**Only two of the mutations reach a field Terraform declares**, and the list has four entries because one of those two is a pair. The image is one. The `commit-sha` label on the *revision template* is the other. Everything else needs no entry: the revision name, generation and timestamps are computed attributes the provider does not diff; `client.knative.dev/nonce` is a system label the v2 API does not expose at all; and the `commit-sha` label at the *service* level is not diffed either, even though `gcloud` shows it changing, because the v2 provider splits labels into `labels` (what the configuration declares, empty here), `terraform_labels` (also empty) and `effective_labels` (what is live, which does carry `commit-sha`) and compares only the first two — read out of the imported state rather than assumed.

`client` and `client_version` are the block's other two entries, and they are a precaution rather than observed drift: both deploys wrote `gcloud` / `568.0.0` and the plan was clean without them. They record which tool last wrote the service, so they move the day `setup-gcloud` picks up a new version — a difference that says nothing about the project's configuration and would make the drift job red for no reason. A narrower resource was considered and rejected — the v2 provider has no "service configuration without the image" resource, and splitting the service across two resources means two owners for one API object, which is the problem being solved rather than a solution to it.

**Verified, not asserted.** Terraform 1.16.1 with `hashicorp/google` v7, a throwaway configuration and local state, run against the live project:

1. `terraform plan -generate-config-out` against an `import` block for `projects/doula-cloud/locations/us-central1/services/doula-api` generated a 244-line resource from the live service and reported `1 to import, 0 to add, 0 to change, 0 to destroy`.
2. `terraform apply` performed the import — **import writes state only; no `apply` in this exercise ever changed the project.**
3. `terraform plan` against the imported state: *No changes. Your infrastructure matches the configuration.*
4. The configuration was then edited to hold a different image tag, a different `commit-sha` template label and a different `client_version` — the three declared fields the block covers — and planned twice. **Without** the `lifecycle` block: `Plan: 0 to add, 1 to change, 0 to destroy`, naming those three and nothing else. **With** it: *No changes.* That is both halves of the claim — the plan is genuinely sensitive to those fields, and the block is what makes it ignore them.
5. The same plan re-run after a real trunk deploy, which is the one step a hand-edited configuration cannot stand in for. This specification's own merge was that deploy — `362a1a17`, CI run 34299820218 green on all eight jobs, revision `doula-api-00495-s9f` — and the plan against the untouched spike configuration reported exactly two drifted attributes, the image and the `commit-sha` template label, and nothing else in the resource. With the `lifecycle` block: *No changes.* `client` and `client_version` did not move, which is the observation behind calling them a precaution.

Every command and every plan output is on #797 — [steps 1 through 4](https://github.com/markgoho/doula-cloud/issues/797#issuecomment-5594346220), including the two things the spike settled that were not obvious from the API surface, and [step 5](https://github.com/markgoho/doula-cloud/issues/797#issuecomment-5594502718). #1044 re-runs the whole sequence, step 5 included, against the committed configuration rather than trusting the spike.

One thing the generated configuration turned up that the boundary above now accounts for: the live service still carries a `build_config` block pointing at `gs://run-sources-doula-cloud-us-central1/services/doula-api/1786507208…zip`, left behind by a long-past `gcloud run deploy --source`. It is inert and does not drift today — every deploy since has been by image reference, and the plan above was empty with it declared as-is — but it is exactly the kind of residue an import pass exists to surface, and a single future `--source` deploy would turn it red. #1044 declared it as-is and added `build_config` to `ignore_changes` rather than clearing it: there is no `gcloud` flag to clear this field, only a raw Cloud Run Admin API `PATCH` with an explicit update mask, and making that call would be an out-of-band mutation of the live service outside the import-only-until-the-plan-is-empty mechanism this whole effort depends on. The committed `ignore_changes` list therefore has five entries, not the four shown in the illustrative block above: this one, for a reason unrelated to the deploy conflict that block explains.

## Who may apply, and what CI may read

**`plan` runs in CI. `apply` runs from a laptop, by the one person who has `roles/owner`.** The reason is not ceremony. Applying this configuration needs IAM-admin-class permission — `roles/iam.serviceAccountAdmin`, `roles/resourcemanager.projectIamAdmin`, `roles/iam.workloadIdentityPoolAdmin`, `roles/secretmanager.admin`, `roles/cloudsql.admin`. A principal holding those in GitHub Actions can grant itself anything in the project, and the thing it would authenticate through is the Workload Identity provider that the same configuration owns. For a business with one person in it, the convenience of `apply` on merge does not pay for that.

`apply` therefore runs from the laptop, from a checkout of trunk's head, as `markgoho@gmail.com` over `gcloud auth application-default login` — typed by the founder, or run by a Claude session on the laptop under the same credentials ([#2680](https://github.com/markgoho/doula-cloud/issues/2680)). No service account holds apply-class permission at all, so there is no credential to leak.

The commands, from the repository root:

```sh
sha=$(git log -1 --format=%H -- terraform ':(exclude)terraform/stripe*')
USER_PROJECT_OVERRIDE=true GOOGLE_BILLING_PROJECT=doula-cloud terraform -chdir=terraform plan -var applied_sha=$sha -out=tfplan
USER_PROJECT_OVERRIDE=true GOOGLE_BILLING_PROJECT=doula-cloud terraform -chdir=terraform apply -lock-timeout=5m tfplan
```

`applied_sha` stamps the commit being applied into state (`terraform/applied.tf`): trunk's newest commit that touched `terraform/`, outside the Stripe roots. It has no default, so neither `plan` nor `apply` runs without it. The two environment variables are needed for `google_identity_platform_tenant`: `identitytoolkit.googleapis.com` refuses user credentials without a quota project, and the provider ignores the one `gcloud auth application-default set-quota-project` stores unless `USER_PROJECT_OVERRIDE` is set. They are not in `provider.tf`, because the override would make CI's `terraform-plan@` need `serviceusage.services.use`. The plan file is what makes the apply safe to run unattended: `apply tfplan` applies exactly the plan that was read, never a fresh one, and refuses it if the state moved in between. A plain `apply` waits for a typed `yes`, which a session's `!` command cannot give.

**What CI holds is read.** A second service account, `terraform-plan@doula-cloud.iam.gserviceaccount.com`, authenticates the same way `deploy-api` does, through the existing `github-actions` Workload Identity pool, and holds only enough to refresh state and diff:

| Role | Why `plan` needs it |
| --- | --- |
| `roles/viewer` | Reads almost everything the configuration covers: the Cloud Run service, the Scheduler jobs, the Tasks queue, the Cloud SQL instance and databases, the Artifact Registry repository, the secret shells, and the project IAM policy |
| `roles/iam.securityReviewer` | The `getIamPolicy` calls `roles/viewer` does not carry — confirmed missing for `cloudtasks.queues`, `storage.buckets` and `artifactregistry.repositories`, all three present here |
| `roles/iam.workloadIdentityPoolViewer` | `roles/viewer` carries no `iam.workloadIdentityPools.get`; without it the pool and provider resources cannot refresh |
| `roles/storage.legacyBucketReader` | `roles/viewer` carries no `storage.buckets.get` either, so `doula-cloud-attachments` cannot refresh without it. Granted on that bucket alone, as a `google_storage_bucket_iam_member` since [#1091](https://github.com/markgoho/doula-cloud/issues/1091); the state bucket is a separate grant, in [State](#state) |
| ~~`roles/secretmanager.secretAccessor`~~, on `doula-cloud-notification-worker-secret` | **Removed by [#1183](https://github.com/markgoho/doula-cloud/issues/1183).** It existed so the Scheduler jobs' `X-Internal-Secret` header could come from a data source rather than a literal in the repository; the header is gone, the data source with it, and `terraform-plan@` now reads no secret payload in this project at all |

That list is derived from `gcloud iam roles describe`, not from memory, but it is a starting point and not a finding: the bootstrap sub-issue (#1044) runs `plan` as that account and adds whatever a real refresh turns out to need, because a permission gap surfaces as a failed refresh rather than as a wrong answer. Against `doula-api`, the single resource #1044 imports, it held on the first attempt — no gap surfaced. `terraform-plan@` also carries `roles/storage.objectUser` on `doula-cloud-tfstate` alone (not part of this table; it is the [State](#state) section's separate "who can read state" grant, needed for the GCS backend itself rather than for refreshing any one resource), `roles/iam.workloadIdentityUser` for the same `github-actions` pool principal set `deploy-api` uses, and — for running `plan` from a laptop under impersonation rather than through CI — `roles/iam.serviceAccountTokenCreator` for `markgoho@gmail.com`, scoped to this one service account. The last two are `google_service_account_iam_member` resources since [#1091](https://github.com/markgoho/doula-cloud/issues/1091); only the state-bucket grant is still by hand. This table will be revisited as #1045 through #1048 exercise the rest of it (the Scheduler jobs, the Tasks queue, the secret shells, project IAM, and the Cloud SQL instance).

**`terraform-plan@` has one reader besides `plan`.** `.github/workflows/hosting-edge-check.yml` ([#1867](https://github.com/markgoho/doula-cloud/issues/1867)) authenticates as the same account once a day and reads one field, `httpRequest.remoteIp`, from the last day of `doula-api`'s request log, to compare the addresses Firebase Hosting connects from with `api/internal/clientip`'s `hostingEdgeRanges` ([ADR-0056](adr/0056-the-hosting-rewrite-stays-and-a-google-run-caller-on-the-direct-path-is-an-accepted-residual.md)). `roles/viewer` already carries `logging.logEntries.list` on the `_Default` bucket, so the check needs no grant of its own. The founder decided on 2026-12-23 that it keeps this access ([Log settings](#log-settings-4013)). It is the read-only account rather than the deploy identity because a check that only reads should not hold a credential that can deploy.

**The `workloadIdentityUser` binding is the one thing in this project a red `plan` had to be arranged to notice.** It is what the token exchange in `terraform-plan.yml` rests on, so losing it does not make the CI job report drift: the job fails at its auth step, before Terraform runs at all, and what a reader sees is a broken workflow rather than a named missing binding. Owning it is what turns that into an answer — the next `plan` that can run at all, from a laptop, says which resource is gone. Demonstrated rather than argued, in #1091: with the binding removed by hand, `terraform plan` as `markgoho@gmail.com` reports `1 to add` and names `google_service_account_iam_member.terraform_plan_workload_identity_user`; restoring it returns the plan to `No changes`. The test was run as the owner rather than under impersonation on purpose — impersonation goes through `roles/iam.serviceAccountTokenCreator`, not through the pool, so it exercises a different binding than the one under test. `roles/storage.legacyBucketReader` deliberately was **not** tested this way: losing it makes the refresh of `google_storage_bucket.attachments` fail outright, which `terraform-plan.yml` reports as a command failure (exit code 1, full log printed) rather than as drift.

**A red `plan` is a red required check on trunk, not an advisory annotation.** ADR-0034 has the argument. A drift job nobody has to act on is a drift job nobody reads, which is where documentation already failed. The job itself is `.github/workflows/terraform-plan.yml` (#1049): on every push to trunk, on a pull request that changes Terraform or what a plan runs ([#4874](https://github.com/markgoho/doula-cloud/issues/4874)), and on a daily schedule, since a console change produces no commit and therefore no push to trigger anything. A red run means the live project no longer matches this configuration — the job summary names which resource and which attributes drifted (never their values), and the fix is either a commit or a laptop `apply`, never a dismissal. A red run on trunk opens a `trunk-red` issue. Until #4874 it also blocked every other pull request, a cost #1049 accepted on purpose; now it blocks only one that changes Terraform.

**A red `plan` on a pull request has two distinct causes, and the job summary says which ([#1203](https://github.com/markgoho/doula-cloud/issues/1203)).** Both report a non-empty plan; only one of them means the live project moved without a matching commit.

- **Real drift.** Trunk's own committed `terraform/` no longer matches the live project — a console change, or a laptop `apply` that never landed a commit. The fix is a commit (to match the configuration to what changed by hand) or a laptop `apply` (to push the configuration's intent to the live project), never a dismissal, exactly as the paragraph above says.
- **A stale branch.** This is not drift: the live project matches trunk exactly, but this pull request's branch was cut before another, already-merged-and-applied Terraform change landed on trunk, so its older `terraform/` compares itself against a live project that has since moved on. The job derives this itself — it diffs this branch's last common ancestor with trunk against trunk's current tip, scoped to `terraform/` — and says so in the summary instead of handing over a drift report. The fix is to **rebase onto trunk and push**; a rerun alone does not help, because a pull request's checkout is GitHub's `refs/pull/<n>/merge` ref, which is only recomputed on a new push to the branch, not on trunk moving. If the plan is still non-empty after the rebase, that is real drift, not staleness. Observed on [#1200](https://github.com/markgoho/doula-cloud/pull/1200): a Go-only PR, cut before [#1196](https://github.com/markgoho/doula-cloud/pull/1196)'s already-applied narrowing merged, reported drift on every run until it was rebased, with no change to its own diff.

**A pull request that changes Terraform is merged first and applied second, from trunk, at once ([#2503](https://github.com/markgoho/doula-cloud/issues/2503)).** The order is: merge the PR, pull trunk, run `terraform apply` from the main checkout on trunk. Applying from the branch before the merge is the order this replaces: it puts the live project ahead of trunk, so trunk's `plan` and every other open pull request's `plan` go red until that PR lands — observed on 2026-10-31, when trunk `plan` was red on three commits that touched no Terraform, each in the window before #2431, #2441 or #2465 merged. So on a pull request whose own diff (its merge-base with trunk to its head) touches the configuration a job plans, that job's `plan` is information: it writes the plan table to the job summary and to the job log, and passes. For `plan` that is `terraform/` without the Stripe roots; for `plan-stripe-sandbox` it is `terraform/stripe-sandbox/` or the shared `terraform/stripe/` module. Every other pull request, every trunk push and the daily schedule still fail on a non-empty plan, and a stale branch still fails with the rebase message above, whatever its diff. Between the merge and the `apply`, trunk's own `plan` would be red with the merged change.

**That window does not turn trunk red ([#2680](https://github.com/markgoho/doula-cloud/issues/2680)).** Drift is the live project against the commit last applied to it, not against trunk. Every apply stamps that commit into state as `applied_sha`, and the root `plan` job reads it back:

- A trunk push, the daily schedule, and a pull request that does not touch `terraform/` plan the applied commit. A non-empty plan there is real drift, and fails.
- A pull request that touches `terraform/` plans its own head, as information, as above.
- An applied commit that is not on trunk fails: apply runs from trunk's head only.
- With no stamp in state yet, every run plans its own checkout, as before #2680.

A merged change waiting for its apply is a to-do, not drift: on a trunk push or the schedule the job opens one issue, "Terraform is waiting for its apply", with the commits and the commands, and closes it once the stamp catches up. Trunk stays green. The session that merged a Terraform pull request applies it from trunk at once, with the commands above, after reading the plan: its resources and actions must be the ones the pull request's own plan table named, plus the `terraform_data.applied` stamp, and anything else stops the apply and goes to the founder. That immediate apply is what keeps the issue rare. Applying from trunk rather than from the branch keeps the live project equal to a trunk commit at every moment, so two Terraform pull requests can never undo each other: a later apply is always a superset of an earlier one. The two Stripe plans have no stamp: their `apply` needs a Stripe key the founder types, so it can come hours after the merge. When a plan is not empty, `scripts/stripe-plan.sh` plans the last few commits of that root on trunk instead. If the account matches one of them, the merge is waiting for its apply: the job stays green and an issue, "Stripe Terraform is waiting for its apply", says so until it lands. If it matches none, that is drift, and it fails ([#2463](https://github.com/markgoho/doula-cloud/issues/2463)).

**The drift table is in the job log as well as the job summary.** The summary is not readable through the API (`check-runs/<id>` returns `output: null`), so an agent investigating a red `plan` reads the table from the job's log (`gh api repos/markgoho/doula-cloud/actions/jobs/<id>/logs`). Both carry attribute names only, never values (#1052).

## State

**State lives in a GCS bucket in this same project, `doula-cloud-tfstate`, versioned, uniform access, public access prevention enforced, and created by hand because it has to exist before Terraform can run.** Terraform's GCS backend takes a lock object in the same bucket, which is enough for one person and one CI job.

```sh
gcloud storage buckets create gs://doula-cloud-tfstate \
  --project doula-cloud --location us-central1 \
  --uniform-bucket-level-access --public-access-prevention
gcloud storage buckets update gs://doula-cloud-tfstate --versioning
```

**How long an old state is kept ([#1332](https://github.com/markgoho/doula-cloud/issues/1332)).** A replaced state is deleted once 90 days have passed since a newer one replaced it and at least 10 newer ones exist. Both have to be true, so the last 10 states before the live one are always there to go back to, however old, and one that is older than that goes at 90 days. A `plan` writes no state, so ten is ten applies. State holds every attribute in plaintext, and one written before [#1183](https://github.com/markgoho/doula-cloud/issues/1183) held the internal worker secret, which no longer opens anything. The rule matches `state/` and `stripe/`, where the states are. It is set by hand, as the bucket is, from [`terraform/tfstate-lifecycle.json`](../terraform/tfstate-lifecycle.json):

```sh
gcloud storage buckets update gs://doula-cloud-tfstate --lifecycle-file=terraform/tfstate-lifecycle.json
gcloud storage buckets describe gs://doula-cloud-tfstate --format='default(lifecycle_config)'
```

The bucket's own 7-day soft delete still holds a deleted one for a week after that.

**Who can read it: `markgoho@gmail.com` through `roles/owner`, and the plan account through `roles/storage.objectUser` on this bucket alone.** Nothing else. The bucket is not owned by Terraform — a configuration that owns its own state bucket can propose to delete it.

**A stranded lock.** `terraform-plan.yml`'s `concurrency` is `cancel-in-progress: false` unconditionally, so a run already holding the lock is never canceled out from under it, and its `-lock-timeout=480s` gives real room for two overlapping CI runs, or a laptop `apply`, to wait their turn on the lock instead of failing outright — see [#1202](https://github.com/markgoho/doula-cloud/issues/1202). Neither one can strand the lock: CI is never canceled while it holds it, and `apply` from a laptop is a person who can `Ctrl-C` cleanly. A lock only outlives the process that took it if that process is killed outright — the runner OOM-killed, the terminal running `apply` closed or crashed, a network drop mid-write. When that happens, the fix is `terraform force-unlock <LOCK_ID>`, run from `terraform/`, as `markgoho@gmail.com` — the same rule as `apply`, since it mutates state (it discards the lock object, nothing else). The lock ID and who held it are in the error's own `Lock Info` block (`ID:`, `Who:`, `Created:`); confirm that `Who:` names a process that is actually gone — a CI run still `in_progress` (`gh run list --workflow "Terraform Plan"`) or a laptop still mid-apply — before running it. Force-unlocking a live holder is the corruption this lock exists to prevent.

**What is in it, and why the boundary is drawn where it is.** Terraform state holds every attribute of every managed resource in plaintext, so the state file is as sensitive as the most sensitive thing in it:

- **No secret at all, since [#1183](https://github.com/markgoho/doula-cloud/issues/1183).** The two Scheduler jobs used to carry the `X-Internal-Secret` header value here, accepted as unavoidable if the jobs were owned at all — it is a field on the job — and that reasoning held only while a shared string was the boundary. [ADR-0037](adr/0037-the-internal-boundary-is-a-caller-identity-not-a-shared-secret.md) replaced the header with an `oidc_token` block naming a service account, which is not a secret, so state carries none rather than carrying one it has a good reason for.
- **Not** any Secret Manager payload, because only the shells are owned.
- **Not** any Cloud SQL password, because `google_sql_user` is not owned. This is the specific reason for that line in the by-hand table.
- The 12 plain `doula-api` environment variables, none of which is a secret; the 9 secret references are references, not values. It was 8 and 11 until [#1183](https://github.com/markgoho/doula-cloud/issues/1183) added the three `INTERNAL_OIDC_*` values and removed the `NOTIFICATION_WORKER_SECRET` reference.

Read on the state bucket used to mean holding the internal worker secret, for as long as the jobs carried it — one principal and one service account, and the price of catching the next #481. ADR-0037 stopped paying that price rather than keeping it justified, and #1183 is the apply that did it.

## Stripe state

Since [#2390](https://github.com/markgoho/doula-cloud/issues/2390), the Stripe configuration is Terraform too ([ADR-0034](adr/0034-terraform-owns-the-shape-not-the-image-and-apply-stays-off-ci.md)'s 2026-10-31 amendment). One module, `terraform/stripe`, holds the credit Product, its Prices and the three event destinations, with each route's events in `terraform/stripe/destinations.json`. Two roots apply it:

| Root | Account | State | Applied |
| --- | --- | --- | --- |
| `terraform/stripe-sandbox` | Sandbox, `acct_1U7N3e…` | `gs://doula-cloud-tfstate/stripe/sandbox` | From the founder's laptop, after #2390 merges |
| `terraform/stripe-live` | Live, `acct_1U7N3X…` | `gs://doula-cloud-tfstate/stripe/live` | Never by #2390. [#2463](https://github.com/markgoho/doula-cloud/issues/2463) applies it, the day before the switch |

**Separate from the GCP state, in the same bucket.** Each root has its own prefix, so its own state file and its own lock. A GCP `plan` needs no Stripe key, a Stripe `apply` never holds the GCP lock, and a Stripe key never reaches a run that only plans GCP. The bucket is the same because `terraform-plan@` already reads it through `roles/storage.objectUser`, and no new grant is needed.

**The keys.** Each root takes its key from `TF_VAR_stripe_api_key` and refuses one in the other mode. The live root takes only a restricted key (`rk_live_`). The Sandbox root also takes the Sandbox `sk_test_` that is already on the laptop.

- `plan`: a restricted key with Read on Products, Prices and Event destinations, nothing else. The Sandbox one lives in Secret Manager `doula-cloud-stripe-sandbox-plan-key`, granted to `terraform-plan@` alone (`terraform/secrets.tf`). `terraform-plan.yml`'s `plan-stripe-sandbox` job reads it, and skips its plan, green, while the secret has no enabled version. The live one is `doula-cloud-stripe-live-plan-key`, read by `plan-stripe-live` the same way. Add its first version only after the live root's first `apply`: before it, every live resource reads as one still to create, and the check goes red.
- `apply`: a restricted key with Write on those three resources, pasted into the shell for the one command and never written to a file.

**What is in it.** The Product, the Prices and the destinations. All five Sandbox resources are imported, so the Sandbox state holds no signing secret. A destination the module **creates** is different: provider `0.3.0` always asks Stripe for the signing secret when it creates one, so that first secret is in state. That is every live destination ([#2463](https://github.com/markgoho/doula-cloud/issues/2463)). The founder rolls the secret in the Dashboard straight after the apply that creates the destination, with the old one expiring now, and puts only the rolled secret in Secret Manager. The copy in state then verifies nothing. The provider never reads the secret again.

**The provider does not read a destination's URL back.** Its read of an event destination does not ask Stripe for `webhook_endpoint.url`, so a URL changed in the Dashboard does not show as drift. Imported destinations show `+ url` on their first plan for the same reason, and the first apply writes it. A change to `snapshot_api_version`, `event_payload` or `events_from` replaces the destination, and a replaced destination has a new signing secret.

```sh
read -rsp 'Sandbox key: ' TF_VAR_stripe_api_key && export TF_VAR_stripe_api_key && terraform -chdir=terraform/stripe-sandbox init && terraform -chdir=terraform/stripe-sandbox apply
```

## Making the first apply safe

**The danger is not a wrong apply. It is a half-written configuration and a right-looking apply.** Terraform deletes what it manages and no longer sees. A configuration that covers eleven of the thirteen secrets, or the Cloud Run service without its Cloud SQL attachment, produces a plan that reads as reasonable and takes the live API down. There are no users yet, and the January 2027 target is what makes that survivable — but the database is real, and `doula-cloud-pg` had `deletionProtectionEnabled: false` before mechanism 3 below turned it on.

Four mechanisms, in this order:

1. **Import-only until the plan is empty.** No resource enters the configuration except by importing what already exists, and no `apply` runs that reports anything but `N to import, 0 to add, 0 to change, 0 to destroy`. An import-only apply cannot delete anything; it writes state. This is #1044's rule, and it is what the spike above already demonstrated for `doula-api` — generate, import, plan clean.
2. **`prevent_destroy` on everything that holds data or identity**, before the first apply, not after: the Cloud SQL instance, its databases, `doula-cloud-attachments`, every secret shell, and the Workload Identity provider. A `lifecycle { prevent_destroy = true }` block makes Terraform refuse the plan rather than execute it. Distinct from it, and easy to confuse with it: several resources carry their own `deletion_protection` **argument**, a Terraform-side refusal (not a GCP-level flag) that Terraform can also *turn off* in the same apply that then destroys the resource — the Cloud Run v2 resource defaults it to `true`, and `google_sql_database_instance` defaults it to `true` as well. `google_sql_database_instance` additionally carries a separate, nested `settings.deletion_protection_enabled` argument that does mirror the GCP-level flag — the one field `gcloud sql instances patch --deletion-protection` sets — and it is not the same field as the top-level one. All three fields — `deletion_protection`, `settings.deletion_protection_enabled`, and `lifecycle.prevent_destroy` — are set on `doula-cloud-pg` (#1048).
3. **Turn on Cloud SQL deletion protection.** `deletionProtectionEnabled` was `false` on the live instance before this step — a GCP-level protection independent of anything Terraform believes. Setting it is one `gcloud` command and it should not wait for the Terraform work; it is #1044's first step.
4. **One resource kind per sub-issue, each landing with an empty plan.** The configuration is never in a state where a plan covers half of a resource kind. Scheduler jobs land complete, then the Tasks queue lands complete, and so on.

`terraform destroy` is never run against this project, by anyone, for any reason.

## `redirecturl` and `shortenurl`

**They were deleted, not imported, on 2026-09-08 ([#1043](https://github.com/markgoho/doula-cloud/issues/1043)).** [#87](https://github.com/markgoho/doula-cloud/issues/87) is why this needed an answer rather than an assumption: infrastructure that looks unused is not safe to delete on that basis, and acting on appearance there caused a live incident. So here is the answer, written down.

**What they were.** Both were 2nd-generation Cloud Functions, not plain Cloud Run services — `goog-managed-by: cloudfunctions`, `run.googleapis.com/client-name: cli-firebase`, `cloudfunctions.googleapis.com/function-id: redirectUrl` and `shortenUrl`, both built on 2025-03-26 from a single Cloud Build (`fb1e636f-…`) producing `gcf-artifacts/doula--cloud__us--central1__shorten_url:version_1`. `gcloud functions list`, read before deletion, confirmed both as ACTIVE 2nd-gen HTTP-triggered functions. They were a Firebase Functions URL shortener deployed with `firebase deploy`.

**Whose they were.** Mark's account, [recorded on the ticket](https://github.com/markgoho/doula-cloud/issues/797#issuecomment-5594356337): a previous incarnation of this project, from before the current Svelte-and-Go stack existed. Nothing in this repository referenced either one — a full-tree search for `shortenurl`, `redirecturl`, `shorten_url`, `redirect_url` and `shortUrl` returned nothing outside `.git`.

**What depended on them: nothing.** Thirty days of Cloud Run request logs, re-read on 2026-09-08 immediately before deletion, against a 10,000-entry limit so nothing was truncated. An earlier reading of the same window undercounted — the figures below are the ones read fresh, immediately before deletion:

- `shortenurl`: **zero log entries of any kind.**
- `redirecturl`: 4,942 log entries — 4,575 HTTP requests plus 367 system/stderr lines — spanning eight days, 2026-08-10 through 2026-08-17, and nothing since. 4,566 of the 4,575 requests answered `404`; the other 9 answered `500`, all `GET /__debug__/` or `GET /wp-json/` from user agents impersonating a web crawler or identifying outright as a PHP-webshell scanner (`wp2shell`) — the function's own stderr log shows the 500s are a Firestore lookup crashing on a reserved document id, not a served response. Every requested path in the window is scanner fare: `/robots.txt`, then dozens of PHP web-shell filenames (`wp-login.php`, `admin.php`, `a.php`, and similar). There was no 2xx and no 3xx response anywhere in the window — a redirector that redirected nothing. [Full detail is on the ticket.](https://github.com/markgoho/doula-cloud/issues/1043#issuecomment-5594847923)
- Both carried `allUsers` → `roles/run.invoker`, so both were open to the internet. What the logs show is a public attack surface for a service nobody used.

**What went with them.** Deleting the functions made four things removable, each confirmed empty or unreferenced, also on 2026-09-08:

- The `gcf-artifacts` Artifact Registry repository — confirmed empty, then deleted.
- `gcf-v2-sources-850855848778-us-central1` and `gcf-v2-uploads-850855848778.us-central1.cloudfunctions.appspot.com` — confirmed to hold only build-scratch `function-source.zip` objects tied to the two deleted functions (plus one unrelated leftover from an already-gone function), then deleted.
- `roles/cloudfunctions.developer` on `github-action-733741680@` and `roles/cloudfunctions.admin` on `firebase-adminsdk-rq3g0@` — removed from the project's IAM policy before this change merged to trunk, so the trunk CI run the merge produced is itself the evidence the GitHub Actions deploy identity did not need the role.

The `(default)` Firestore database stayed: Firebase created it and the shortener's use of it, if any, was not what kept it there.

**Removal was `gcloud functions delete redirectUrl` and `gcloud functions delete shortenUrl`, in `us-central1`** — deleting the underlying Cloud Run service instead would have left the Cloud Functions resource behind. It was independent of every Terraform decision above and did not wait on any of it; it was #1043, first in the sequence, for that reason. Nothing else in the project was touched.

## What this specification found and did not fix

An import pass forces a question about every resource in the project, and asking those questions turned up six things that are not drift and are not this specification's job to fix. Each is filed rather than left here as prose.

- ~~**`doula-api` runs as `850855848778-compute@developer.gserviceaccount.com`, which holds `roles/editor` on the project.**~~ **Fixed by [#1051](https://github.com/markgoho/doula-cloud/issues/1051).** The service runs as `doula-api-runtime@doula-cloud.iam.gserviceaccount.com`. Its grants are each declared beside the resource they are granted on, so the list is `grep -rn doula_api_runtime terraform/` rather than a sentence that can go stale: `roles/cloudsql.client` and a three-permission custom role for Identity Platform accounts at the project level (neither service has resource-level IAM), a `secretAccessor` grant on each secret the service declares, `roles/cloudtasks.enqueuer` on `doula-cloud-notification-nudge`, and `roles/storage.objectUser` on `doula-cloud-attachments`. `ci.yml`'s `deploy-api` passes `--service-account`, so a deploy cannot fall back to the default account. See the "Two grants removed by hand" note below for what could not go through Terraform.
- ~~**`doula-api` is `allUsers` → `roles/run.invoker`, and that includes every `/api/internal/**` endpoint.**~~ **Owned since [#1205](https://github.com/markgoho/doula-cloud/issues/1205).** The binding stays exactly as it was: the same service answers the app and three webhooks that carry no Google credential, and Cloud Run's IAM is per-service rather than per-path, so no invoker binding can admit one and refuse the other. [ADR-0037](adr/0037-the-internal-boundary-is-a-caller-identity-not-a-shared-secret.md) settles what the boundary is instead — a Google-signed OIDC token, checked in the process against an allowlist of calling service accounts — and `api/routes_internal_guardrail_test.go` holds the list of all 23 addresses it protects. Decided and built on [#1052](https://github.com/markgoho/doula-cloud/issues/1052). The binding being *right* was settled long before this; the binding being *owned* was not, and this table's `Cloud Run service IAM` row claimed for a long time that it was. #1044 imported the service and never its IAM policy, and no later sub-issue picked it up, so neither `allUsers` disappearing nor a second principal joining `roles/run.invoker` showed up in a diff. Found while closing [#1091](https://github.com/markgoho/doula-cloud/issues/1091).
- ~~**The Scheduler jobs still carry the old shared secret as a plaintext header value in the job spec**, readable by anything with `cloudscheduler.jobs.get`, which `roles/viewer` grants.~~ **Fixed by [#1183](https://github.com/markgoho/doula-cloud/issues/1183).** Both jobs present an OIDC token minted for `internal-caller@`, the Cloud Tasks nudge presents one minted for `doula-api-runtime@`, and `NOTIFICATION_WORKER_SECRET` is off the Cloud Run service, so the deployed service refuses the header outright. The secret shell `doula-cloud-notification-worker-secret` is being removed by [#1192](https://github.com/markgoho/doula-cloud/issues/1192): it had no accessor and no reader, `terraform plan` shows a clean single-resource destroy, and a human `apply` — outstanding — deletes it.
- ~~**`github-action-733741680@` holds `roles/secretmanager.secretAccessor` at the project level**, which is not one secret but every secret in `doula-cloud` — the Stripe API key, both Mailgun keys, all three Postgres DSNs, the VAPID private key and the Stripe webhook signing secrets.~~ **Fixed by [#1078](https://github.com/markgoho/doula-cloud/issues/1078).** What made it wrong is not only that it was wide. It was that two secrets — `doula-cloud-pg-migrate-dsn` and `doula-cloud-pg-site-builder-dsn` — had **zero** secret-level bindings and were still being read every trunk push, so `gcloud secrets get-iam-policy` on either one returned an empty set that read as "nothing can access this." A project role that reaches everything makes every resource's own IAM policy a lie by omission. What CI actually reads is two payloads, from two named steps: `ci.yml`'s `migrate` job fetches the migration DSN (its `schema-drift` job has read the same one since [#4105](https://github.com/markgoho/doula-cloud/issues/4105)), and `firebase-hosting-merge.yml`'s `build` job fetches the site builder DSN for #441's per-Practice page generator. Both are now `google_secret_manager_secret_iam_member` grants named `*_deploy_accessor` in `terraform/secrets.tf`, and the project role is gone from the policy entirely — the deploy identity was its only project-level member. `deploy-api`'s `secrets: DATABASE_URL=doula-cloud-pg-app-runtime-dsn:latest` input to `google-github-actions/deploy-cloudrun` is not a third read: it writes a *reference* onto the service, which the Cloud Run runtime resolves at container start as `doula-api-runtime@`, under that account's own grant. The applier should confirm that on the first trunk run afterward rather than trust the reasoning — if `deploy-api` were to fail with a permission error on that secret, the answer is a third `_deploy_accessor`, not putting the project role back.
- **`doula-cloud-pg` has `deletionProtectionEnabled: false`.** → the first step of the bootstrap sub-issue, not a separate ticket.
- **`doula-api` carries a stale `build_config` from a long-past `gcloud run deploy --source`.** Inert today; a single future `--source` deploy makes the drift job red for a reason that has nothing to do with drift. → handled in the bootstrap sub-issue: declared as-is and added to `ignore_changes`, not cleared — see the paragraph above.

### Two grants removed by hand (#1051)

Terraform removed twelve bindings on the default compute account — project `roles/editor`, its ten secret `secretAccessor` grants, and `roles/cloudtasks.enqueuer` on the nudge queue — because #1046 and #1047 had imported all twelve. Two more of that account's grants existed and were **not** in state, so `terraform destroy`-by-omission could not reach them and they were removed with `gcloud` instead:

- `roles/iam.serviceAccountUser` on `850855848778-compute@` itself, held by `github-action-733741680@`. A service-account-level binding, which no project-level resource covers. It is what let `deploy-api` deploy a service running as that account; the equivalent binding on `doula-api-runtime@` **is** a resource (`google_service_account_iam_member`), so the same gap does not reopen.
- `roles/storage.objectUser` on `gs://doula-cloud-attachments`, held by `850855848778-compute@`. #1048 imported the bucket but not its IAM, so this grant was invisible to `plan`. The replacement grant on `doula-api-runtime@` is a resource in `terraform/storage.tf`. `terraform-plan@`'s own `roles/storage.legacyBucketReader` on this bucket was unowned too, which was a gap rather than a decision; [#1091](https://github.com/markgoho/doula-cloud/issues/1091) imported it.

Both were the same shape as [#1091](https://github.com/markgoho/doula-cloud/issues/1091): a binding that exists, matters, and is watched by nothing. Neither was drift — each was live and correct for the configuration that preceded it — but neither would have shown up in a diff if someone had added it yesterday.

One unrelated thing, found while numbering ADR-0034: **two ADRs both numbered themselves 0033** — `0033-overdue-is-derived-and-notifies-nobody.md` and `0033-staff-login-deletion-is-immediate-and-redacts-the-person.md`. Renaming either one breaks existing links, so it was not done here. Fixed on [Two ADRs both number themselves 0033, so the citation names two decisions #1053](https://github.com/markgoho/doula-cloud/issues/1053): the later-merged of the two became `0038-overdue-is-derived-and-notifies-nobody.md`, and `app/src/lib/adrNumbers.usage.spec.ts` now fails the build on a repeated number.

## The build, as sub-issues

Seven sub-issues of [#797](https://github.com/markgoho/doula-cloud/issues/797), sequenced. The order is dependency, not priority — nothing here is ranked by impact, because there is nothing yet to impact.

| # | Work | Depends on |
| --- | --- | --- |
| 1 | [Delete `redirecturl` and `shortenurl`, the URL shortener from a previous incarnation #1043](https://github.com/markgoho/doula-cloud/issues/1043) | — |
| 2 | [Terraform bootstrap: state bucket, plan identity, and `doula-api` imported behind an empty plan #1044](https://github.com/markgoho/doula-cloud/issues/1044) | — |
| 3 | [Import the Cloud Scheduler jobs and the Cloud Tasks queue, so a missing job is a red plan #1045](https://github.com/markgoho/doula-cloud/issues/1045) | 2 |
| 4 | [Import the Secret Manager shells and their accessor grants, never the versions #1046](https://github.com/markgoho/doula-cloud/issues/1046) | 2 |
| 5 | [Import the deploy identity, project IAM, Workload Identity federation and the `api` registry #1047](https://github.com/markgoho/doula-cloud/issues/1047) | 2 |
| 6 | [Import the Cloud SQL instance, its databases and the attachments bucket, but not the logins #1048](https://github.com/markgoho/doula-cloud/issues/1048) | 2 |
| 7 | [Make `terraform plan` a required, scheduled CI check, so drift is reported instead of discovered #1049](https://github.com/markgoho/doula-cloud/issues/1049) | 3, 4, 5, 6 |

Steps 1 and 2 are independent of each other and can run in either order. Steps 3 through 6 each land one resource kind, complete, with an empty plan, and can run in any order once 2 is done. Step 7 is last on purpose: a drift check that goes red for a resource kind still half-imported teaches people to ignore it.

**The first apply's safety mechanism is named in step 2, and it is import-only-until-the-plan-is-empty**, with `prevent_destroy` on everything that holds data or identity and Cloud SQL deletion protection turned on before any Terraform runs at all. Every later step inherits it: no `apply` in this project ever reports a change or a destroy until its plan has first reported nothing.
