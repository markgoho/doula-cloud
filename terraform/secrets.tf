# Imported from live state (docs/infrastructure.md, #1046). #797's boundary
# owns the shell of each Secret Manager secret — the container, its
# replication policy, and its accessor grants — and never the version.
#
# No `google_secret_manager_secret_version` resource exists in this
# configuration, and none ever should: a version's payload is the secret
# value itself, and Terraform state is plaintext. Owning a version here would
# put the Stripe key, the two Mailgun keys, and three Postgres DSNs into a
# file that anyone with read access to `gs://doula-cloud-tfstate` could read
# in the clear. Values are added by hand with `gcloud secrets versions add`,
# per docs/infrastructure.md's by-hand table.
#
# `prevent_destroy = true` is on every secret below: each one holds identity
# (a Stripe key, a Mailgun key, a database DSN, a signing key) that nothing
# here should ever destroy, same reasoning as `doula-api` in `cloud_run.tf`.
#
# `deletion_protection` is left at the generated `false` rather than flipped
# to `true`: flipping it would be a live change to the resource, and this
# ticket is import-only until the plan is empty — `terraform plan` must
# report imports and nothing else. Turning it on is a real (if narrow) apply,
# out of scope here.
#
# The accessor grant is the point of #743: a secret that exists but is not
# granted to the identity reading it fails at container start, silently,
# until that moment. Every grant below is its own real
# `google_secret_manager_secret_iam_member` resource, kept next to the secret
# it grants access to — a secret imported without its grants would be exactly
# the half-configuration this ticket exists to close. Each of #743's was read
# from `gcloud secrets get-iam-policy` rather than assumed; the two #1078
# added were created by an apply rather than imported from a live binding.
#
# `firebase-app-hosting-github-oauth-github-oauthtoken-a16322` is not here.
# See docs/infrastructure.md's by-hand table for why.
#
# There are two kinds of accessor grant below, and the resource name says
# which. A `*_runtime_accessor` is `doula-api-runtime@` — the identity the
# container runs as — resolving a `secret_key_ref` at container start. A
# `*_deploy_accessor` is `github-action-733741680@` fetching a payload inside
# a GitHub Actions job, and there are exactly five of those: the migration
# DSN, the site builder DSN, the LegiScan key (#3242), the OpenRouter key
# (#3304) and the HUD USER token (#3892). Nothing else in CI reads a secret
# payload as this account, and a secret that grows a sixth deploy accessor
# should be a question at review. The third was that question, answered on
# #3242: the key reads public bill data and nothing else, a free key with a
# monthly query cap, so the job that needs it holds it. The fifth has the same
# answer: a free token that reads HUD's public ZIP crosswalk and nothing else.
# Until #1078 the deploy identity read those two through a
# project-wide `roles/secretmanager.secretAccessor` that reached all thirteen
# secrets in the project, including the Stripe key and every Mailgun key, so
# neither secret carried a binding of its own and neither one's access
# boundary could be read off the resource. It holds no project-level
# secret role now, and that role is no longer in the project's IAM policy at
# all (`terraform/iam.tf`).
#
# Every `*_runtime_accessor` below names `doula-api-runtime@` since #1051.
# Each was the default compute account before that. These grants were
# the real boundary even then, and still are: `roles/editor`, which that
# account held over everything else in the project, deliberately excludes
# `secretmanager.versions.access`, so a secret without a grant here was
# unreadable to the container no matter what else it could do. #743 walked
# exactly that failure. There are ten, one per `secret_key_ref` environment
# variable the live service declares (cloud_run.tf) — that count, not the
# number of secrets in the project, is what decides this list. Eleven until
# #1183 took `NOTIFICATION_WORKER_SECRET` off the service, nine after that
# until #1524 added `GITHUB_FEEDBACK_TOKEN`. The Q&A's key (#4572) is the one
# exception: its grant is here before any `secret_key_ref` names it.

resource "google_secret_manager_secret" "github_dispatch_token" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-github-dispatch-token"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "github_dispatch_token_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.github_dispatch_token.id
}

# #1524's private-GitHub-issue outbox (#1500's resolution). The shell
# only: `terraform apply` stays off CI (ADR-0034), so this secret has no
# version until a human creates the fine-grained PAT by hand and adds it
# -- the same by-hand step github_dispatch_token above still waits on
# (docs/environment.md, "Still outstanding: the token itself"). Until
# then, main.go's own fallback (an unset GITHUB_FEEDBACK_TOKEN wires a
# fake IssueCreator) means the deploy is never blocked on this secret
# holding a version -- unlike DATABASE_URL, `deploy-api` in ci.yml never
# names this secret, so a missing version cannot fail a trunk push.
resource "google_secret_manager_secret" "github_feedback_token" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-github-feedback-token"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "github_feedback_token_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.github_feedback_token.id
}

# Read by CI: `legislation.yml` fetches it once a week to search LegiScan for
# the bills that mention doulas (#3242). A free LegiScan API key; the version
# is added by hand (docs/environment.md).
resource "google_secret_manager_secret" "legiscan_api_key" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-legiscan-api-key"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "legiscan_api_key_deploy_accessor" {
  member    = google_service_account.github_action.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.legiscan_api_key.id
}

# Read by CI: `legislation.yml` fetches it once a week to have DeepSeek, through
# OpenRouter, summarize each new bill text (#3304). An OpenRouter API key;
# the version is added by hand (docs/environment.md).
resource "google_secret_manager_secret" "openrouter_api_key" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-openrouter-api-key"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "openrouter_api_key_deploy_accessor" {
  member    = google_service_account.github_action.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.openrouter_api_key.id
}

# The Q&A's own OpenRouter key, for `QA_OPENROUTER_API_KEY` on `doula-api`
# (ADR-0085, #4572). A second key, so that its spending limit holds the Q&A
# and nothing else; the one above is the bill summaries'. `doula-api` alone
# reads it, so it has no deploy accessor. The founder had it created on Google
# Cloud's website with its first version (#4582); the import adopts it.
import {
  to = google_secret_manager_secret.qa_openrouter_api_key
  id = "projects/doula-cloud/secrets/doula-cloud-qa-openrouter-api-key"
}

resource "google_secret_manager_secret" "qa_openrouter_api_key" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-qa-openrouter-api-key"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

import {
  to = google_secret_manager_secret_iam_member.qa_openrouter_api_key_runtime_accessor
  id = "projects/doula-cloud/secrets/doula-cloud-qa-openrouter-api-key roles/secretmanager.secretAccessor serviceAccount:doula-api-runtime@doula-cloud.iam.gserviceaccount.com"
}

resource "google_secret_manager_secret_iam_member" "qa_openrouter_api_key_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.qa_openrouter_api_key.id
}

# Read by CI: `nyc-zips.yml` fetches it once a month to compare New York's NYC
# ZIP list with HUD's USPS ZIP Code Crosswalk (#3709, #3892). A HUD USER API
# token; the version is added by hand (docs/environment.md).
resource "google_secret_manager_secret" "hud_user_api_token" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-hud-user-api-token"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "hud_user_api_token_deploy_accessor" {
  member    = google_service_account.github_action.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.hud_user_api_token.id
}

resource "google_secret_manager_secret" "mailgun_api_key" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-mailgun-api-key"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "mailgun_api_key_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.mailgun_api_key.id
}

resource "google_secret_manager_secret" "mailgun_webhook_signing_key" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-mailgun-webhook-signing-key"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "mailgun_webhook_signing_key_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.mailgun_webhook_signing_key.id
}

resource "google_secret_manager_secret" "pg_app_runtime_dsn" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-pg-app-runtime-dsn"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    user_managed {
      replicas {
        location = "us-central1"
      }
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "pg_app_runtime_dsn_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.pg_app_runtime_dsn.id
}

# `doula-ops`'s DSN, the `ops_runtime` login (ADR-0062, #2472), shaped as
# `pg_app_runtime_dsn`'s is. Created here, not imported; its value is added
# by hand (docs/infrastructure.md, "What stays by hand").
resource "google_secret_manager_secret" "pg_ops_runtime_dsn" {
  project   = "doula-cloud"
  secret_id = "doula-cloud-pg-ops-runtime-dsn"

  replication {
    user_managed {
      replicas {
        location = "us-central1"
      }
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "pg_ops_runtime_dsn_runtime_accessor" {
  member    = google_service_account.doula_ops_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.pg_ops_runtime_dsn.id
}

# This DSN is not read by `doula-api`'s own container. It is read by CI: the
# `migrate` job in `ci.yml` fetches it on every trunk push and hands it to
# `migrate.sh`. Until #1078 that read worked without any binding on the
# secret at all, because the deploy identity held project-wide
# `secretAccessor` — which is what made this secret's own IAM policy an empty
# set and its access boundary impossible to read off the resource.
resource "google_secret_manager_secret" "pg_migrate_dsn" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-pg-migrate-dsn"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    user_managed {
      replicas {
        location = "us-central1"
      }
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# #1078. `_deploy_accessor` is the suffix `notification_worker_secret` carried
# for the same principal until #1183 removed it, so this reuses a name the file
# has already used rather than coining one.
resource "google_secret_manager_secret_iam_member" "pg_migrate_dsn_deploy_accessor" {
  member    = google_service_account.github_action.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.pg_migrate_dsn.id
}

# Read by CI, like `pg_migrate_dsn` above and by the same identity: the
# `bundle` job in `practice-pages.yml` fetches it so #441's per-Practice page
# query can reach the database through the Cloud SQL Auth Proxy (#3341).
# Losing this grant fails that job, and the site keeps building from the last
# bundle rather than publishing one with no Practice pages in it.
resource "google_secret_manager_secret" "pg_site_builder_dsn" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-pg-site-builder-dsn"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "pg_site_builder_dsn_deploy_accessor" {
  member    = google_service_account.github_action.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.pg_site_builder_dsn.id
}

# Read by `doula-api` at container start as `STEDI_API_KEY`: the clearinghouse
# client's credential (#3461). Today a Stedi test (sandbox) key; the version is
# added by hand (docs/environment.md). Created by hand with `gcloud secrets
# create` before this resource, and adopted by the import block below (#3482).
import {
  to = google_secret_manager_secret.stedi_api_key
  id = "projects/doula-cloud/secrets/doula-cloud-stedi-api-key"
}

resource "google_secret_manager_secret" "stedi_api_key" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-stedi-api-key"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "stedi_api_key_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.stedi_api_key.id
}

# Read by stedi-test-claims.yml, which files synthetic claims in Stedi's test
# mode (#3703). Version 1 is the test key and `latest` is the production key,
# so the condition reaches version 1 and no other.
resource "google_secret_manager_secret_iam_member" "stedi_api_key_test_version_deploy_accessor" {
  member    = google_service_account.github_action.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.stedi_api_key.id

  condition {
    title       = "stedi-test-key-only"
    description = "Version 1, the test key. Never the production key."
    expression  = "resource.name == \"projects/850855848778/secrets/doula-cloud-stedi-api-key/versions/1\""
  }
}

# Read by `doula-api` at container start as `STEDI_WEBHOOK_SECRET`: the signing
# secret of the Stedi event destination that posts to
# `/api/clearinghouse/webhook` (#3461). The version is added by hand
# (docs/environment.md). Created by hand before this resource and adopted by
# the import block below (#3482).
import {
  to = google_secret_manager_secret.stedi_webhook_secret
  id = "projects/doula-cloud/secrets/doula-cloud-stedi-webhook-secret"
}

resource "google_secret_manager_secret" "stedi_webhook_secret" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-stedi-webhook-secret"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "stedi_webhook_secret_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.stedi_webhook_secret.id
}

resource "google_secret_manager_secret" "stripe_account_webhook_secret" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-stripe-account-webhook-secret"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "stripe_account_webhook_secret_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.stripe_account_webhook_secret.id
}

resource "google_secret_manager_secret" "stripe_api_key" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-stripe-api-key"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "stripe_api_key_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.stripe_api_key.id
}

# `doula-ops` refunds and checks a Terms Price with the same platform key
# (#2481, #2486).
resource "google_secret_manager_secret_iam_member" "stripe_api_key_ops_runtime_accessor" {
  member    = google_service_account.doula_ops_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.stripe_api_key.id
}

# #3534: a restricted Stripe key with read access to balance transactions
# alone, for `doula-ops`'s Unit cost screen (Stripe's own fees). Only
# `doula-ops-runtime@` can read it. The shell only: the key is created in the
# Stripe Dashboard and its value added by hand, before the `doula-ops` service
# is applied with `OPS_STRIPE_READ_KEY` (docs/environment.md, "doula-ops").
resource "google_secret_manager_secret" "ops_stripe_read_key" {
  project   = "doula-cloud"
  secret_id = "doula-cloud-ops-stripe-read-key"

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "ops_stripe_read_key_ops_runtime_accessor" {
  member    = google_service_account.doula_ops_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.ops_stripe_read_key.id
}

resource "google_secret_manager_secret" "stripe_connect_webhook_secret" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-stripe-connect-webhook-secret"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "stripe_connect_webhook_secret_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.stripe_connect_webhook_secret.id
}

resource "google_secret_manager_secret" "stripe_webhook_secret" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-stripe-webhook-secret"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "stripe_webhook_secret_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.stripe_webhook_secret.id
}

# The Sandbox's read-only restricted key, read by terraform-plan.yml's
# Stripe plan (#2390). Granted to terraform-plan@ alone.
resource "google_secret_manager_secret" "stripe_sandbox_plan_key" {
  project   = "doula-cloud"
  secret_id = "doula-cloud-stripe-sandbox-plan-key"

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "stripe_sandbox_plan_key_plan_accessor" {
  member    = google_service_account.terraform_plan.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.stripe_sandbox_plan_key.id
}

# The live account's read-only restricted key, for the same plan (#2463).
# Its first version is added after the live root's first apply: before it,
# every live resource reads as one still to create.
resource "google_secret_manager_secret" "stripe_live_plan_key" {
  project   = "doula-cloud"
  secret_id = "doula-cloud-stripe-live-plan-key"

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "stripe_live_plan_key_plan_accessor" {
  member    = google_service_account.terraform_plan.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.stripe_live_plan_key.id
}

resource "google_secret_manager_secret" "vapid_private_key" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = "doula-cloud"
  secret_id           = "doula-cloud-vapid-private-key"
  tags                = null
  ttl                 = null
  version_aliases     = {}
  version_destroy_ttl = null

  replication {
    auto {}
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_secret_manager_secret_iam_member" "vapid_private_key_runtime_accessor" {
  member    = google_service_account.doula_api_runtime.member
  project   = "doula-cloud"
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.vapid_private_key.id
}
