# `doula-api`'s own base URL, written once. Four values in this directory
# have to agree on it, and nothing but a human reading two files could
# otherwise check them against each other: the `INTERNAL_OIDC_AUDIENCE` the
# guard validates against (ADR-0037), the `audience` on each of the two
# Scheduler jobs' `oidc_token`, and `NOTIFICATION_TASKS_TARGET_BASE_URL`,
# which is both where a nudge is sent and — through `internalCallerAuth` in
# `api/main.go` — the audience Cloud Tasks mints each nudge's token for. Both
# Cloud Scheduler and Cloud Tasks default an unset `audience` to the *full
# target URI*, path included, while the guard checks the base URL, so a job
# written without an explicit `audience` 401s with an otherwise perfectly
# valid token. A local is what stops those four from drifting apart one edit
# at a time.
#
# It cannot reach the fifth copy: `.github/workflows/firebase-hosting-merge.yml`
# holds this same URL twice, as `id_token_audience` and in the `verify-pages`
# curl, and Terraform does not write that file. That one is checked by the
# step failing loudly on the next deploy, not by anything here.
locals {
  doula_api_base_url = "https://doula-api-850855848778.us-central1.run.app"
  doula_ops_base_url = "https://ops.doula.cloud"
}

# Imported from "projects/doula-cloud/locations/us-central1/services/doula-api"
# (docs/infrastructure.md). Terraform owns the shape of this service, never
# its image: the `lifecycle` block below is the whole of the split between
# this configuration and `deploy-api` in `.github/workflows/ci.yml`.
resource "google_cloud_run_v2_service" "doula_api" {
  annotations          = {}
  client               = "gcloud"
  client_version       = "568.0.0"
  custom_audiences     = []
  default_uri_disabled = false
  deletion_policy      = "DELETE"
  # Set deliberately, distinct from `lifecycle.prevent_destroy` below: this is
  # a provider-level argument Terraform can also flip to false in the same
  # apply that then destroys the service, where `prevent_destroy` is Terraform
  # refusing to run the plan at all (docs/infrastructure.md, "Making the
  # first apply safe").
  deletion_protection  = true
  description          = null
  iap_enabled          = false
  ingress              = "INGRESS_TRAFFIC_ALL"
  invoker_iam_disabled = false
  labels               = {}
  launch_stage         = "GA"
  location             = "us-central1"
  name                 = "doula-api"
  project              = "doula-cloud"
  tags                 = null
  # Stale residue from a long-past `gcloud run deploy --source`; inert today
  # since every deploy since has been by image reference (docs/infrastructure.md,
  # "The Cloud Run image conflict"). Declared as-is and added to `ignore_changes`
  # below rather than cleared: the live service has no direct API surface to
  # clear it (no `gcloud` flag, only a raw REST PATCH with an update mask), and
  # making that call here would be an out-of-band change to the running
  # service outside this ticket's import-only-until-empty-plan mechanism.
  build_config {
    base_image               = null
    enable_automatic_updates = false
    environment_variables    = {}
    function_target          = null
    image_uri                = "us-central1-docker.pkg.dev/doula-cloud/cloud-run-source-deploy/doula-api"
    service_account          = null
    source_location          = "gs://run-sources-doula-cloud-us-central1/services/doula-api/1786507208.676945-cf2c994d25094f0eb9b4039d4459085a.zip#1786507208905336"
    worker_pool              = null
  }
  scaling {
    manual_instance_count = 0
    max_instance_count    = 4
    min_instance_count    = 0
    scaling_mode          = null
  }
  template {
    annotations                   = {}
    encryption_key                = null
    execution_environment         = null
    gpu_zonal_redundancy_disabled = false
    health_check_disabled         = false
    labels = {
      commit-sha            = "27c9af6456831ba9fea92a0afd3b9e2bbe5326a4"
      managed-by            = "github-actions"
      stripe-account-secret = "v2"
    }
    max_instance_request_concurrency = 8
    revision                         = null
    # #1051. This was `850855848778-compute@developer.gserviceaccount.com`,
    # the Google-created default compute account, which held project
    # `roles/editor` — the container could change or delete any Cloud Run
    # service, alter the Cloud SQL instance, and write to any bucket in the
    # project. Not read every secret: `roles/editor` excludes
    # `secretmanager.versions.access`, which is why the per-secret grants in
    # secrets.tf were load-bearing even then. `deploy-api` in
    # ci.yml passes the same address as `--service-account` on every deploy,
    # so a deploy cannot quietly put the default account back; see iam.tf for
    # where each of this identity's grants comes from.
    service_account  = google_service_account.doula_api_runtime.email
    session_affinity = false
    timeout          = "300s"
    containers {
      args             = []
      base_image_uri   = null
      command          = []
      depends_on       = []
      image            = "us-central1-docker.pkg.dev/doula-cloud/api/doula-api:27c9af6456831ba9fea92a0afd3b9e2bbe5326a4"
      name             = null
      sandbox_launcher = false
      working_dir      = null
      env {
        name  = "APP_BASE_URL"
        value = "https://app.doula.cloud"
      }
      env {
        name  = "DATABASE_URL"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-pg-app-runtime-dsn"
            version = "latest"
          }
        }
      }
      env {
        name  = "EXPECTED_ORIGINS"
        value = "https://app.doula.cloud"
      }
      # The external Application Load Balancer's forwarding-rule address
      # (#3716). clientip.From skips it on the right of X-Forwarded-For,
      # as it skips a Hosting edge on the marketing site's public rewrite.
      env {
        name  = "LOAD_BALANCER_IP"
        value = google_compute_global_address.doula_web.address
      }
      env {
        name  = "GCS_ATTACHMENTS_BUCKET"
        value = "doula-cloud-attachments"
      }
      env {
        name  = "GITHUB_DISPATCH_TOKEN"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-github-dispatch-token"
            version = "latest"
          }
        }
      }
      # #1524: the private repo the feedback-issue outbox opens an issue
      # in -- a plain env var, not a secret, the same reasoning
      # STRIPE_CREDIT_PRICE_ID below rests on: a repository name is not
      # a credential.
      env {
        name  = "GITHUB_FEEDBACK_REPO"
        value = "markgoho/doula-cloud-feedback"
      }
      # #1524, #1500's resolution: a second fine-grained PAT, scoped to
      # the private feedback repo alone, Issues: write. Declared here as
      # the target shape; attached out of band the same way
      # GITHUB_DISPATCH_TOKEN above was, once a human has created the
      # token (docs/environment.md) -- naming it here does not make a
      # green `deploy-api` depend on it, since ci.yml never lists this
      # secret and `secrets`/`env_vars` merge rather than replace.
      env {
        name  = "GITHUB_FEEDBACK_TOKEN"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-github-feedback-token"
            version = "latest"
          }
        }
      }
      # ADR-0037's three, set here by #1183. `internalauth.Guard` needs all
      # three of audience, allowlist and validator before it will accept a
      # token at all — a half-configured service refuses rather than waving a
      # signed token through — so these arrive together or not at all.
      env {
        name  = "INTERNAL_OIDC_AUDIENCE"
        value = local.doula_api_base_url
      }
      # Three callers, not the two #1183 was written with. `internal-caller@`
      # is the Scheduler jobs' identity and `doula-api-runtime@` is what a
      # Cloud Tasks nudge arrives as; `github-action-733741680@` is the third
      # because `firebase-hosting-merge.yml`'s `verify-pages` step now presents
      # an ID token minted for the identity that workflow already authenticates
      # as, rather than reading the shared secret out of Secret Manager. That
      # account can already deploy any image to this service, so allowlisting
      # it grants nothing it could not already reach; making CI impersonate a
      # fourth account would buy a longer allowlist and no boundary.
      env {
        name = "INTERNAL_OIDC_CALLERS"
        value = join(",", [
          google_service_account.internal_caller.email,
          google_service_account.doula_api_runtime.email,
          google_service_account.github_action.email,
        ])
      }
      # The account Cloud Tasks mints each nudge's token for, which is the
      # account the service itself runs as: a nudge is this service calling
      # its own internal endpoint by way of the queue.
      env {
        name  = "INTERNAL_OIDC_SERVICE_ACCOUNT"
        value = google_service_account.doula_api_runtime.email
      }
      env {
        name  = "MAILGUN_API_KEY"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-mailgun-api-key"
            version = "latest"
          }
        }
      }
      env {
        name  = "MAILGUN_DOMAIN"
        value = "mg.doula.cloud"
      }
      env {
        name  = "MAILGUN_WEBHOOK_SIGNING_KEY"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-mailgun-webhook-signing-key"
            version = "latest"
          }
        }
      }
      env {
        name  = "NOTIFICATION_TASKS_QUEUE"
        value = "projects/doula-cloud/locations/us-central1/queues/doula-cloud-notification-nudge"
      }
      env {
        name  = "NOTIFICATION_TASKS_TARGET_BASE_URL"
        value = local.doula_api_base_url
      }
      # `NOTIFICATION_WORKER_SECRET` was here until #1183 and is deliberately
      # absent: `internalauth.Guard` refuses `X-Internal-Secret` outright
      # wherever no secret is configured, so the deployed service now has no
      # shared-string path into `/api/internal/**` at all. The variable
      # survives only in `app/e2e/stack.ts`, which runs the BFF against a
      # local Postgres with no metadata server to mint a token with.
      # #2478: a Feedback issue's "Read the full item" link points here.
      env {
        name  = "OPS_BASE_URL"
        value = local.doula_ops_base_url
      }
      # #3482: Stedi's sandbox (test) credentials; `latest` like the Mailgun
      # keys. STEDI_MODE must be `test` or `production` once a key is set and
      # moves with the key, in the same change that swaps it.
      env {
        name  = "STEDI_API_KEY"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-stedi-api-key"
            version = "latest"
          }
        }
      }
      env {
        name  = "STEDI_MODE"
        value = "production"
      }
      env {
        name  = "STEDI_WEBHOOK_SECRET"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-stedi-webhook-secret"
            version = "latest"
          }
        }
      }
      # #2406: the Stripe secrets and VAPID_PRIVATE_KEY are pinned, not
      # `latest`: each must agree with a value in this file (STRIPE_MODE,
      # VAPID_PUBLIC_KEY), and Cloud Run resolves `latest` at every instance
      # start, so a new version would take effect with no review.
      env {
        name  = "STRIPE_ACCOUNT_WEBHOOK_SECRET"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-stripe-account-webhook-secret"
            version = "2"
          }
        }
      }
      env {
        name  = "STRIPE_API_KEY"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-stripe-api-key"
            version = "1"
          }
        }
      }
      env {
        name  = "STRIPE_CONNECT_WEBHOOK_SECRET"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-stripe-connect-webhook-secret"
            version = "1"
          }
        }
      }
      env {
        name  = "STRIPE_CREDIT_PRICE_ID"
        value = "price_1U9yTw1rKoVEA79v6CcEaxZg"
      }
      # #2361: the BFF refuses to start on Cloud Run without it, or when the
      # Stripe keys are in the other mode.
      env {
        name  = "STRIPE_MODE"
        value = "test"
      }
      # #1572: public by design, so a literal. It must come from the account
      # that holds STRIPE_API_KEY; #2361 refuses a key in the other mode.
      env {
        name  = "STRIPE_PUBLISHABLE_KEY"
        value = "pk_test_51U7N3e1rKoVEA79vkYPNTDV08wNqZOx0jTK0opzmYxa94sTciQckGi7LWH8BwSzclClaonPve3mF3Gi7b5esZns300A0pA6zzm"
      }
      env {
        name  = "STRIPE_WEBHOOK_SECRET"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-stripe-webhook-secret"
            version = "1"
          }
        }
      }
      env {
        name  = "VAPID_PRIVATE_KEY"
        value = null
        value_source {
          secret_key_ref {
            secret  = "doula-cloud-vapid-private-key"
            version = "1"
          }
        }
      }
      env {
        name  = "VAPID_PUBLIC_KEY"
        value = "BCy44BWTeiwIi5f7-7O5PC7W8NwCssG6pl0_MlLGZYOxcP88qN5qcl4H1bMhRgsOZdssZ8PXc5R1wGhj8sPbaZs"
      }
      env {
        name  = "VAPID_SUBSCRIBER"
        value = "mailto:admin@doula.cloud"
      }
      ports {
        container_port = 8080
        name           = "http1"
      }
      resources {
        cpu_idle = true
        limits = {
          cpu    = "1000m"
          memory = "512Mi"
        }
        startup_cpu_boost = true
      }
      startup_probe {
        failure_threshold     = 1
        initial_delay_seconds = 0
        period_seconds        = 240
        timeout_seconds       = 240
        tcp_socket {
          port = 8080
        }
      }
      volume_mounts {
        mount_path = "/cloudsql"
        name       = "cloudsql"
        sub_path   = null
      }
    }
    scaling {
      max_instance_count = 4
      min_instance_count = 1
    }
    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = ["doula-cloud:us-central1:doula-cloud-pg"]
      }
    }
  }
  traffic {
    percent  = 100
    revision = null
    tag      = null
    type     = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
  }

  # #3482: the secret names above are literals, so Terraform sees no edge to
  # the grants. The new revision reads the Stedi secrets at start and fails
  # without its accessor, so the grants must land first.
  depends_on = [
    google_secret_manager_secret_iam_member.stedi_api_key_runtime_accessor,
    google_secret_manager_secret_iam_member.stedi_webhook_secret_runtime_accessor,
  ]

  # `prevent_destroy` here is Terraform-side: it makes `terraform` refuse to
  # run any plan that would destroy this resource, before an apply is ever
  # attempted. See the comment on `deletion_protection` above for how this
  # differs from the provider-level argument. Never removed; the service holds
  # identity (its URL, its Cloud SQL attachment, its 29 environment variables
  # and secret references) that nothing here should ever destroy.
  #
  # `ignore_changes` is the split between what Terraform owns (the shape of
  # the service) and what `deploy-api` in `.github/workflows/ci.yml` owns (the
  # image), from docs/infrastructure.md's "The Cloud Run image conflict":
  # `client`/`client_version` record which tool last wrote the service and
  # move only when `setup-gcloud` changes gcloud's version; the image and the
  # revision template's `commit-sha` label are what every real deploy writes;
  # `build_config` is the stale residue documented above.
  lifecycle {
    prevent_destroy = true

    ignore_changes = [
      client,
      client_version,
      template[0].containers[0].image,
      template[0].labels["commit-sha"],
      build_config,
    ]
  }
}

# `allUsers` → `roles/run.invoker`: the one binding that makes this service
# reachable from the internet at all. The external Application Load Balancer's
# `/api/*` route and the marketing site's Hosting rewrite of `/api/public/**`
# forward an anonymous request, so anything less than `allUsers` turns
# every API call into a `403` — that includes `/api/internal/**`, since
# Cloud Run's IAM is per-service rather than per-path and no invoker binding
# can admit one path and refuse another. ADR-0037 is the boundary that
# actually refuses an unauthenticated caller there, not this grant: a
# Google-signed OIDC token, checked in the process against an allowlist of
# calling service accounts (api/routes_internal_guardrail_test.go).
# `allUsers` is deliberately correct here, not a gap — see #1052 for the
# decision and docs/infrastructure.md's "What this specification found and
# did not fix" for the full argument.
#
# Imported from "projects/doula-cloud/locations/us-central1/services/doula-api
# roles/run.invoker allUsers". #1044 imported the service and never its IAM
# policy, so neither `allUsers` disappearing nor a second principal joining
# `roles/run.invoker` showed up in a diff until this. Found while closing
# #1091 and filed as #1205.
resource "google_cloud_run_v2_service_iam_member" "doula_api_allusers_invoker" {
  location = google_cloud_run_v2_service.doula_api.location
  member   = "allUsers"
  name     = google_cloud_run_v2_service.doula_api.id
  project  = google_cloud_run_v2_service.doula_api.project
  role     = "roles/run.invoker"
}

# `doula-ops` (`api/cmd/ops`, ADR-0062): the Platform operator's service
# behind `ops.doula.cloud`. Created by this configuration rather than
# imported (#2472), with the same split as `doula_api`: Terraform owns the
# shape, `deploy-ops` in `.github/workflows/ci.yml` owns the image.
#
# `image` is read once, at create. `deploy-ops` pushes every trunk build as
# both `:<sha>` and `:trunk`, so the tag exists before the first apply, and
# `ignore_changes` keeps every later deploy's `:<sha>` out of the diff.
#
# Terraform created this service, so the provider stamps
# `goog-terraform-provisioned=true` on it and `deploy-ops` copies that label
# into every revision template. It is not declared, so it is ignored too;
# `doula_api` was imported and never carried it.
#
# One instance at most: `dbpool.OpsMaxInstances` sizes the ops pool for one
# (api/internal/dbpool/dbpool_test.go reads this block). None kept warm; the
# founder is the only caller.
resource "google_cloud_run_v2_service" "doula_ops" {
  deletion_protection = true
  ingress             = "INGRESS_TRAFFIC_ALL"
  launch_stage        = "GA"
  location            = "us-central1"
  name                = "doula-ops"
  project             = "doula-cloud"

  scaling {
    max_instance_count = 1
    min_instance_count = 0
  }

  template {
    # What `deploy-ops` writes on every revision, as on `doula_api`.
    labels = {
      managed-by = "github-actions"
    }
    service_account = google_service_account.doula_ops_runtime.email
    timeout         = "300s"

    containers {
      image = "us-central1-docker.pkg.dev/doula-cloud/api/doula-ops:trunk"

      env {
        name = "DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.pg_ops_runtime_dsn.secret_id
            version = "latest"
          }
        }
      }
      env {
        name  = "EXPECTED_ORIGINS"
        value = local.doula_ops_base_url
      }
      env {
        name  = "GCP_PROJECT_ID"
        value = "doula-cloud"
      }
      env {
        name  = "GITHUB_FEEDBACK_REPO"
        value = "markgoho/doula-cloud-feedback"
      }
      # #3533: the Unit cost screen's GCP line. The dataset holds the export
      # tables of three billing accounts, and the wildcard matches all of
      # them; it is safe only because the query filters on project
      # doula-cloud. The table names carry the billing account ids.
      env {
        name  = "OPS_BILLING_EXPORT_LOCATION"
        value = "us-central1"
      }
      env {
        name  = "OPS_BILLING_EXPORT_TABLE"
        value = "doula-cloud.billing_export.gcp_billing_export_v1_*"
      }
      # #3534: a restricted key that reads Stripe's own fees for the Unit
      # cost screen. Needs a secret version before this applies. Pinned like
      # the other Stripe secrets (#2406): the live key replaces it only in
      # the cutover PR (#2384).
      env {
        name = "OPS_STRIPE_READ_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.ops_stripe_read_key.secret_id
            version = "1"
          }
        }
      }
      env {
        name  = "OPS_TENANT_ID"
        value = "operators-fj5ur"
      }
      # The same pinned version and Price `doula_api` reads (#2406).
      env {
        name = "STRIPE_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.stripe_api_key.secret_id
            version = "1"
          }
        }
      }
      env {
        name  = "STRIPE_CREDIT_PRICE_ID"
        value = "price_1U9yTw1rKoVEA79v6CcEaxZg"
      }
      ports {
        container_port = 8080
        name           = "http1"
      }
      resources {
        cpu_idle = true
        limits = {
          cpu    = "1000m"
          memory = "512Mi"
        }
        startup_cpu_boost = true
      }
      volume_mounts {
        mount_path = "/cloudsql"
        name       = "cloudsql"
      }
    }
    scaling {
      max_instance_count = 1
      min_instance_count = 0
    }
    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = ["doula-cloud:us-central1:doula-cloud-pg"]
      }
    }
  }

  # Cloud Run checks the runtime identity can read each referenced secret
  # when it creates the revision.
  depends_on = [
    google_secret_manager_secret_iam_member.pg_ops_runtime_dsn_runtime_accessor,
    google_secret_manager_secret_iam_member.stripe_api_key_ops_runtime_accessor,
    google_secret_manager_secret_iam_member.ops_stripe_read_key_ops_runtime_accessor,
  ]

  lifecycle {
    prevent_destroy = true

    ignore_changes = [
      client,
      client_version,
      template[0].containers[0].image,
      template[0].labels["commit-sha"],
      template[0].labels["goog-terraform-provisioned"],
    ]
  }
}

# Both ADR-0062 needs: ingress `all` and an `allUsers` invoker, since the
# external Application Load Balancer's `/api/*` route forwards an anonymous
# request (#3716, ADR-0056 as amended; the same argument as
# `doula_api_allusers_invoker`). The operator session, checked in the
# process, is the boundary.
resource "google_cloud_run_v2_service_iam_member" "doula_ops_allusers_invoker" {
  location = google_cloud_run_v2_service.doula_ops.location
  member   = "allUsers"
  name     = google_cloud_run_v2_service.doula_ops.id
  project  = google_cloud_run_v2_service.doula_ops.project
  role     = "roles/run.invoker"
}

# `doula-app-web` (#3716): the app's static SvelteKit build at app.doula.cloud,
# behind the external Application Load Balancer. Created by this configuration
# like `doula_ops`; `deploy-app` in ci.yml owns its image, from the `:trunk`
# tag it pushes beside each `:<sha>`. It serves only files and the 200.html
# SPA fallback (api/cmd/staticweb); /api/* goes to `doula-api` through the
# same load balancer. Ingress stays `all` so the deploy smoke test can reach
# the run.app URL; the load balancer is the path browsers use.
resource "google_cloud_run_v2_service" "doula_app_web" {
  deletion_protection = true
  ingress             = "INGRESS_TRAFFIC_ALL"
  launch_stage        = "GA"
  location            = "us-central1"
  name                = "doula-app-web"
  project             = "doula-cloud"

  scaling {
    max_instance_count = 4
    min_instance_count = 1
  }

  template {
    labels = {
      managed-by = "github-actions"
    }
    service_account = google_service_account.doula_app_web_runtime.email
    timeout         = "60s"

    containers {
      image = "us-central1-docker.pkg.dev/doula-cloud/api/doula-app-web:trunk"

      ports {
        container_port = 8080
        name           = "http1"
      }
      resources {
        cpu_idle = true
        limits = {
          cpu    = "1000m"
          memory = "256Mi"
        }
        startup_cpu_boost = true
      }
    }
  }

  traffic {
    percent  = 100
    revision = null
    tag      = null
    type     = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
  }

  lifecycle {
    prevent_destroy = true

    ignore_changes = [
      client,
      client_version,
      template[0].containers[0].image,
      template[0].labels["commit-sha"],
      template[0].labels["goog-terraform-provisioned"],
    ]
  }
}

resource "google_cloud_run_v2_service_iam_member" "doula_app_web_allusers_invoker" {
  location = google_cloud_run_v2_service.doula_app_web.location
  member   = "allUsers"
  name     = google_cloud_run_v2_service.doula_app_web.id
  project  = google_cloud_run_v2_service.doula_app_web.project
  role     = "roles/run.invoker"
}

# `doula-ops-web` (#3716): the Platform operator's static build at
# ops.doula.cloud, built and deployed by `deploy-ops-site`. At most one
# instance; the founder is the only reader.
resource "google_cloud_run_v2_service" "doula_ops_web" {
  deletion_protection = true
  ingress             = "INGRESS_TRAFFIC_ALL"
  launch_stage        = "GA"
  location            = "us-central1"
  name                = "doula-ops-web"
  project             = "doula-cloud"

  scaling {
    max_instance_count = 1
    min_instance_count = 0
  }

  template {
    labels = {
      managed-by = "github-actions"
    }
    service_account = google_service_account.doula_ops_web_runtime.email
    timeout         = "60s"

    containers {
      image = "us-central1-docker.pkg.dev/doula-cloud/api/doula-ops-web:trunk"

      ports {
        container_port = 8080
        name           = "http1"
      }
      resources {
        cpu_idle = true
        limits = {
          cpu    = "1000m"
          memory = "256Mi"
        }
        startup_cpu_boost = true
      }
    }
  }

  traffic {
    percent  = 100
    revision = null
    tag      = null
    type     = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
  }

  lifecycle {
    prevent_destroy = true

    ignore_changes = [
      client,
      client_version,
      template[0].containers[0].image,
      template[0].labels["commit-sha"],
      template[0].labels["goog-terraform-provisioned"],
    ]
  }
}

resource "google_cloud_run_v2_service_iam_member" "doula_ops_web_allusers_invoker" {
  location = google_cloud_run_v2_service.doula_ops_web.location
  member   = "allUsers"
  name     = google_cloud_run_v2_service.doula_ops_web.id
  project  = google_cloud_run_v2_service.doula_ops_web.project
  role     = "roles/run.invoker"
}
