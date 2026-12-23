# Log retention and the record of who read a log (#4013). The reasons and the
# limits are in docs/infrastructure.md, "Log settings".

# Google makes this bucket with the project. The provider takes over the
# existing one on create, so it was never imported.
resource "google_logging_project_bucket_config" "default" {
  bucket_id      = "_Default"
  location       = "global"
  project        = "doula-cloud"
  retention_days = 30
}

# Authoritative for this one service: a log type added by hand is drift.
resource "google_project_iam_audit_config" "logging" {
  project = "doula-cloud"
  service = "logging.googleapis.com"

  audit_log_config {
    log_type = "ADMIN_READ"
  }

  audit_log_config {
    log_type = "DATA_READ"
  }
}
