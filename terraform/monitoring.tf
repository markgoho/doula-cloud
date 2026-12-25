# #1403: an uptime check on the app and one on the API, each alerting the
# founder's phone and nobody else, and only from 07:00 to 22:00
# America/New_York. The window is the Scheduler pair in scheduler.tf.
#
# The phone channel is made by hand in the console, where its SMS
# verification happens, so the number is never in this repository, in state
# written from CI, or in a plan log. Terraform finds it by display name. The
# data source fails the plan when no channel has that name, so it is read
# only once `founder_phone_channel_exists` is true, flipped in a commit after
# the channel exists.
#
# A later policy (#2417) joins by using `local.founder_phone_channels` and
# adding itself to `local.waking_hours_alert_policies`.
locals {
  founder_phone_channel_exists = true

  founder_phone_channels = local.founder_phone_channel_exists ? [data.google_monitoring_notification_channel.founder_phone[0].name] : []

  waking_hours_alert_policies = {
    app-uptime = google_monitoring_alert_policy.app_uptime.name
    api-uptime = google_monitoring_alert_policy.api_uptime.name

    outbox-overdue           = google_monitoring_alert_policy.outbox_overdue.name
    outbox-retries-exhausted = google_monitoring_alert_policy.outbox_retries_exhausted.name

    drain-not-succeeding = google_monitoring_alert_policy.drain_not_succeeding.name

    api-failing        = google_monitoring_alert_policy.api_failing.name
    check-not-running  = google_monitoring_alert_policy.check_not_running.name
    livemode-refused   = google_monitoring_alert_policy.livemode_refused.name
    stedi-notice-owed  = google_monitoring_alert_policy.stedi_notice_owed.name
    stripe-undelivered = google_monitoring_alert_policy.stripe_undelivered.name
  }

  uptime_check_regions = ["USA_IOWA", "USA_OREGON", "USA_VIRGINIA"]
}

data "google_monitoring_notification_channel" "founder_phone" {
  count = local.founder_phone_channel_exists ? 1 : 0

  display_name = "Founder phone"
  project      = "doula-cloud"
  type         = "sms"
}

# The app is served at app.doula.cloud behind the load balancer (#3716).
# `doula.cloud` is the marketing site, and a check there would stay green
# with the app down.
resource "google_monitoring_uptime_check_config" "app" {
  checker_type     = "STATIC_IP_CHECKERS"
  display_name     = "App"
  period           = "60s"
  project          = "doula-cloud"
  selected_regions = local.uptime_check_regions
  timeout          = "10s"

  http_check {
    path           = "/"
    port           = 443
    request_method = "GET"
    use_ssl        = true
    validate_ssl   = true
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      host       = "app.doula.cloud"
      project_id = "doula-cloud"
    }
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "google_monitoring_uptime_check_config" "api" {
  checker_type     = "STATIC_IP_CHECKERS"
  display_name     = "API"
  period           = "60s"
  project          = "doula-cloud"
  selected_regions = local.uptime_check_regions
  timeout          = "10s"

  content_matchers {
    content = "hello world"
    matcher = "CONTAINS_STRING"
  }

  http_check {
    path           = "/api/hello"
    port           = 443
    request_method = "GET"
    use_ssl        = true
    validate_ssl   = true
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      host       = trimprefix(local.doula_api_base_url, "https://")
      project_id = "doula-cloud"
    }
  }
}

# Fires when two of the three regions have failed for two minutes running,
# and resolves on its own when the check passes again. `enabled` is the
# Scheduler pair's to move, and the daily plan runs inside the night window.
resource "google_monitoring_alert_policy" "app_uptime" {
  combiner              = "OR"
  display_name          = "App is down"
  notification_channels = local.founder_phone_channels
  project               = "doula-cloud"

  alert_strategy {
    auto_close = "1800s"
  }

  conditions {
    display_name = "App uptime check failing"

    condition_threshold {
      comparison      = "COMPARISON_GT"
      duration        = "120s"
      filter          = "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND resource.type=\"uptime_url\" AND metric.label.check_id=\"${google_monitoring_uptime_check_config.app.uptime_check_id}\""
      threshold_value = 1

      aggregations {
        alignment_period     = "60s"
        cross_series_reducer = "REDUCE_COUNT_FALSE"
        group_by_fields      = ["resource.label.*"]
        per_series_aligner   = "ALIGN_NEXT_OLDER"
      }

      trigger {
        count = 1
      }
    }
  }

  lifecycle {
    ignore_changes = [enabled]
  }
}

resource "google_monitoring_alert_policy" "api_uptime" {
  combiner              = "OR"
  display_name          = "API is down"
  notification_channels = local.founder_phone_channels
  project               = "doula-cloud"

  alert_strategy {
    auto_close = "1800s"
  }

  conditions {
    display_name = "API uptime check failing"

    condition_threshold {
      comparison      = "COMPARISON_GT"
      duration        = "120s"
      filter          = "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND resource.type=\"uptime_url\" AND metric.label.check_id=\"${google_monitoring_uptime_check_config.api.uptime_check_id}\""
      threshold_value = 1

      aggregations {
        alignment_period     = "60s"
        cross_series_reducer = "REDUCE_COUNT_FALSE"
        group_by_fields      = ["resource.label.*"]
        per_series_aligner   = "ALIGN_NEXT_OLDER"
      }

      trigger {
        count = 1
      }
    }
  }

  lifecycle {
    ignore_changes = [enabled]
  }
}

# #4093, ADR-0062: the two outbox signals of the `doula-ops` check
# (scheduler.tf, `ops_check`). The check repeats a line every 15 minutes while
# its condition holds, and for 12 hours after a row fails for good, so a
# failure in the night is texted at 07:00 when the policy comes back on. The
# rate limit keeps the repeats to one text in six hours.
resource "google_monitoring_alert_policy" "outbox_retries_exhausted" {
  combiner              = "OR"
  display_name          = "An outbox row failed for good"
  notification_channels = local.founder_phone_channels
  project               = "doula-cloud"

  alert_strategy {
    auto_close = "1800s"

    notification_rate_limit {
      period = "21600s"
    }
  }

  conditions {
    display_name = "A row was dead-lettered after its last retry"

    condition_matched_log {
      filter = "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${google_cloud_run_v2_service.doula_ops.name}\" AND textPayload:\"doula-ops: check: signal=outbox_retries_exhausted\""
    }
  }

  documentation {
    content   = "An email, Claim or other queued job failed five times over about eight and a half hours and will not be tried again. The check's log line names the outbox. ops, System, has the counts. The row's last_error column has the reason."
    mime_type = "text/markdown"
  }

  lifecycle {
    ignore_changes = [enabled]
  }
}

resource "google_monitoring_alert_policy" "outbox_overdue" {
  combiner              = "OR"
  display_name          = "An outbox is not being drained"
  notification_channels = local.founder_phone_channels
  project               = "doula-cloud"

  alert_strategy {
    auto_close = "1800s"

    notification_rate_limit {
      period = "21600s"
    }
  }

  conditions {
    display_name = "A row has been due for more than 30 minutes"

    condition_matched_log {
      filter = "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${google_cloud_run_v2_service.doula_ops.name}\" AND textPayload:\"doula-ops: check: signal=outbox_overdue\""
    }
  }

  documentation {
    content   = "A queued job has been due for more than 30 minutes and nothing has picked it up. Look at the process-outbox-drain Scheduler job and at doula-api's 'outbox: drain' log lines."
    mime_type = "text/markdown"
  }

  lifecycle {
    ignore_changes = [enabled]
  }
}

# #4396: one point for each drain that answered 200, whoever called it.
resource "google_logging_metric" "outbox_drain_succeeded" {
  description = "#4396: a run of the outbox drain that answered 200"
  filter      = "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${google_cloud_run_v2_service.doula_api.name}\" AND log_id(\"run.googleapis.com/requests\") AND httpRequest.requestUrl:\"/api/internal/outboxes/drain\" AND httpRequest.status=200"
  name        = "outbox_drain_succeeded"
  project     = "doula-cloud"

  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "INT64"
  }
}

# Fires when no drain has answered 200 for about 20 minutes, which is three
# failed runs in a row, and closes on its own after the next one that does. It
# watches for the success and not for the 5xx, so a paused, deleted or refused
# Scheduler job fires it too. `or vector(0)` is what makes no data read as
# none: without it the query returns nothing, and nothing never fires.
#
# The 20 minutes are a 10-minute window that must stay at zero for 10 more, so
# a new policy, whose metric has no points yet, does not fire before the first
# drain it sees. The metric's descriptor can arrive after the policy is made,
# hence `disable_metric_validation`.
resource "google_monitoring_alert_policy" "drain_not_succeeding" {
  combiner              = "OR"
  display_name          = "The outbox drain is not succeeding"
  notification_channels = local.founder_phone_channels
  project               = "doula-cloud"

  conditions {
    display_name = "No drain has answered 200 for 20 minutes"

    condition_prometheus_query_language {
      disable_metric_validation = true
      duration                  = "600s"
      evaluation_interval       = "60s"
      query                     = "(sum(increase({\"logging.googleapis.com/user/${google_logging_metric.outbox_drain_succeeded.name}\", monitored_resource=\"cloud_run_revision\"}[10m])) or vector(0)) == 0"
    }
  }

  documentation {
    content   = "Queued email, Claims and the file sweeps run only from the drain, every five minutes, and none has succeeded for 20 minutes. Look at doula-api's 'outbox: drain' log lines, which name the outbox that failed, and at the process-outbox-drain Scheduler job, which may be paused. A pause for a database restore sets this off on purpose."
    mime_type = "text/markdown"
  }

  lifecycle {
    ignore_changes = [enabled]
  }
}

# #2487: the check's other signals, on the same terms as the two outbox ones.
resource "google_monitoring_alert_policy" "stripe_undelivered" {
  combiner              = "OR"
  display_name          = "Stripe could not deliver an event"
  notification_channels = local.founder_phone_channels
  project               = "doula-cloud"

  alert_strategy {
    auto_close = "1800s"

    notification_rate_limit {
      period = "21600s"
    }
  }

  conditions {
    display_name = "An event has been undelivered for more than 15 minutes"

    condition_matched_log {
      filter = "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${google_cloud_run_v2_service.doula_ops.name}\" AND textPayload:\"doula-ops: check: signal=stripe_undelivered\""
    }
  }

  documentation {
    content   = "Stripe has at least one event from the last 7 days, older than 15 minutes, that a webhook endpoint did not accept. ops, System, has the count. Stripe, Developers, Webhooks, names the event and can send it again."
    mime_type = "text/markdown"
  }

  lifecycle {
    ignore_changes = [enabled]
  }
}

resource "google_monitoring_alert_policy" "livemode_refused" {
  combiner              = "OR"
  display_name          = "A Stripe event came from the wrong mode"
  notification_channels = local.founder_phone_channels
  project               = "doula-cloud"

  alert_strategy {
    auto_close = "1800s"

    notification_rate_limit {
      period = "21600s"
    }
  }

  conditions {
    display_name = "A webhook route refused an event for its mode"

    condition_matched_log {
      filter = "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${google_cloud_run_v2_service.doula_ops.name}\" AND textPayload:\"doula-ops: check: signal=stripe_livemode_refused\""
    }
  }

  documentation {
    content   = "A Stripe webhook route refused an event because it was a live event on a test key, or a test event on a live one. The check's log line names the route. Look at the endpoint and its signing secret in both modes of Stripe."
    mime_type = "text/markdown"
  }

  lifecycle {
    ignore_changes = [enabled]
  }
}

resource "google_monitoring_alert_policy" "stedi_notice_owed" {
  combiner              = "OR"
  display_name          = "A notice is owed to Stedi"
  notification_channels = local.founder_phone_channels
  project               = "doula-cloud"

  alert_strategy {
    auto_close = "1800s"

    notification_rate_limit {
      period = "21600s"
    }
  }

  conditions {
    display_name = "A consent changed and Stedi has not been told"

    condition_matched_log {
      filter = "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${google_cloud_run_v2_service.doula_ops.name}\" AND textPayload:\"doula-ops: check: signal=stedi_notice_owed\""
    }
  }

  documentation {
    content   = "A Practice withdrew its consent for Stedi to sign enrollment forms, or gave it again, and Stedi has to be told in writing within 24 hours. ops, Stedi notices, has the email to send. Record it there once it is sent: this repeats until then."
    mime_type = "text/markdown"
  }

  lifecycle {
    ignore_changes = [enabled]
  }
}

# Cloud Run's own count of answers, so a request that never reached the
# service's code counts too.
resource "google_monitoring_alert_policy" "api_failing" {
  combiner              = "OR"
  display_name          = "The API is answering with errors"
  notification_channels = local.founder_phone_channels
  project               = "doula-cloud"

  alert_strategy {
    auto_close = "1800s"
  }

  conditions {
    display_name = "5 or more 5xx answers in 15 minutes"

    condition_threshold {
      comparison      = "COMPARISON_GT"
      duration        = "0s"
      filter          = "metric.type=\"run.googleapis.com/request_count\" AND resource.type=\"cloud_run_revision\" AND resource.label.service_name=\"${google_cloud_run_v2_service.doula_api.name}\" AND metric.label.response_code_class=\"5xx\""
      threshold_value = 4

      aggregations {
        alignment_period     = "900s"
        cross_series_reducer = "REDUCE_SUM"
        per_series_aligner   = "ALIGN_DELTA"
      }

      trigger {
        count = 1
      }
    }
  }

  documentation {
    content   = "doula-api answered 5 or more requests with a 5xx in 15 minutes. Its request log has the route of each, and the line beside it has the cause."
    mime_type = "text/markdown"
  }

  lifecycle {
    ignore_changes = [enabled]
  }
}

# One point for each run of the check, which logs a line whatever it finds.
resource "google_logging_metric" "ops_check_ran" {
  description = "#2487: a run of the doula-ops check that finished"
  filter      = "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${google_cloud_run_v2_service.doula_ops.name}\" AND textPayload:\"doula-ops: check: ran\""
  name        = "ops_check_ran"
  project     = "doula-cloud"

  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "INT64"
  }
}

# Fires after an hour with no run, which is four in a row: a 30-minute window
# that must stay at zero for 30 more. It is built as the drain's alert above
# is, and for its reasons.
resource "google_monitoring_alert_policy" "check_not_running" {
  combiner              = "OR"
  display_name          = "The check is not running"
  notification_channels = local.founder_phone_channels
  project               = "doula-cloud"

  conditions {
    display_name = "The check has not run for an hour"

    condition_prometheus_query_language {
      disable_metric_validation = true
      duration                  = "1800s"
      evaluation_interval       = "60s"
      query                     = "(sum(increase({\"logging.googleapis.com/user/${google_logging_metric.ops_check_ran.name}\", monitored_resource=\"cloud_run_revision\"}[30m])) or vector(0)) == 0"
    }
  }

  documentation {
    content   = "doula-ops looks for failures every 15 minutes, and has not for an hour, so nothing it watches can reach this phone. Look at the ops-check Scheduler job, which may be paused, and at doula-ops's log."
    mime_type = "text/markdown"
  }

  lifecycle {
    ignore_changes = [enabled]
  }
}
