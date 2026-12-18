# The covered path for app and ops (#3716, ADR-0056 as amended). A global
# external Application Load Balancer terminates TLS for app.doula.cloud and
# ops.doula.cloud, serves each app's static bundle through a serverless NEG,
# and routes /api/* on the same origin to the app's Cloud Run BFF. Neither
# app nor ops request crosses Firebase Hosting; Hosting keeps only the
# static marketing site at doula.cloud and its /api/public/** rewrite,
# which carries no PHI.
#
# `doula_web_ip` is also the address doula-api and doula-ops read as
# LOAD_BALANCER_IP, so clientip.From skips the load balancer's hop the way
# it skips a Hosting edge on the public rewrite.
resource "google_compute_global_address" "doula_web" {
  address_type = "EXTERNAL"
  description  = "Global external Application Load Balancer address for app.doula.cloud and ops.doula.cloud (#3716)."
  name         = "doula-web-ip"
  project      = "doula-cloud"
}

output "doula_web_ip" {
  description = "The A record target for app.doula.cloud and ops.doula.cloud (docs/infrastructure.md, What stays by hand)."
  value       = google_compute_global_address.doula_web.address
}

resource "google_compute_region_network_endpoint_group" "doula_api" {
  cloud_run {
    service = google_cloud_run_v2_service.doula_api.name
  }
  name                  = "doula-api-serverless-neg"
  network_endpoint_type = "SERVERLESS"
  project               = "doula-cloud"
  region                = "us-central1"
}

resource "google_compute_region_network_endpoint_group" "doula_ops" {
  cloud_run {
    service = google_cloud_run_v2_service.doula_ops.name
  }
  name                  = "doula-ops-serverless-neg"
  network_endpoint_type = "SERVERLESS"
  project               = "doula-cloud"
  region                = "us-central1"
}

resource "google_compute_region_network_endpoint_group" "doula_app_web" {
  cloud_run {
    service = google_cloud_run_v2_service.doula_app_web.name
  }
  name                  = "doula-app-web-serverless-neg"
  network_endpoint_type = "SERVERLESS"
  project               = "doula-cloud"
  region                = "us-central1"
}

resource "google_compute_region_network_endpoint_group" "doula_ops_web" {
  cloud_run {
    service = google_cloud_run_v2_service.doula_ops_web.name
  }
  name                  = "doula-ops-web-serverless-neg"
  network_endpoint_type = "SERVERLESS"
  project               = "doula-cloud"
  region                = "us-central1"
}

resource "google_compute_backend_service" "doula_api" {
  backend {
    group = google_compute_region_network_endpoint_group.doula_api.id
  }
  load_balancing_scheme = "EXTERNAL_MANAGED"
  name                  = "doula-api-backend"
  project               = "doula-cloud"
  protocol              = "HTTP"
}

resource "google_compute_backend_service" "doula_ops" {
  backend {
    group = google_compute_region_network_endpoint_group.doula_ops.id
  }
  load_balancing_scheme = "EXTERNAL_MANAGED"
  name                  = "doula-ops-backend"
  project               = "doula-cloud"
  protocol              = "HTTP"
}

resource "google_compute_backend_service" "doula_app_web" {
  backend {
    group = google_compute_region_network_endpoint_group.doula_app_web.id
  }
  load_balancing_scheme = "EXTERNAL_MANAGED"
  name                  = "doula-app-web-backend"
  project               = "doula-cloud"
  protocol              = "HTTP"
}

resource "google_compute_backend_service" "doula_ops_web" {
  backend {
    group = google_compute_region_network_endpoint_group.doula_ops_web.id
  }
  load_balancing_scheme = "EXTERNAL_MANAGED"
  name                  = "doula-ops-web-backend"
  project               = "doula-cloud"
  protocol              = "HTTP"
}

resource "google_compute_url_map" "doula_web" {
  default_service = google_compute_backend_service.doula_app_web.id
  host_rule {
    hosts        = ["app.doula.cloud"]
    path_matcher = "app"
  }
  host_rule {
    hosts        = ["ops.doula.cloud"]
    path_matcher = "ops"
  }
  name    = "doula-web-url-map"
  project = "doula-cloud"
  path_matcher {
    default_service = google_compute_backend_service.doula_app_web.id
    name            = "app"
    path_rule {
      paths   = ["/api", "/api/*"]
      service = google_compute_backend_service.doula_api.id
    }
  }
  path_matcher {
    default_service = google_compute_backend_service.doula_ops_web.id
    name            = "ops"
    path_rule {
      paths   = ["/api", "/api/*"]
      service = google_compute_backend_service.doula_ops.id
    }
  }
}

resource "google_compute_managed_ssl_certificate" "doula_web" {
  managed {
    domains = ["app.doula.cloud", "ops.doula.cloud"]
  }
  name    = "doula-web-certificate"
  project = "doula-cloud"
}

resource "google_compute_target_https_proxy" "doula_web" {
  name             = "doula-web-https-proxy"
  project          = "doula-cloud"
  ssl_certificates = [google_compute_managed_ssl_certificate.doula_web.id]
  url_map          = google_compute_url_map.doula_web.id
}

resource "google_compute_global_forwarding_rule" "doula_web" {
  ip_address            = google_compute_global_address.doula_web.address
  ip_protocol           = "TCP"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  name                  = "doula-web-https"
  port_range            = "443"
  project               = "doula-cloud"
  target                = google_compute_target_https_proxy.doula_web.id
}

resource "google_compute_url_map" "doula_web_redirect" {
  default_url_redirect {
    https_redirect         = true
    redirect_response_code = "MOVED_PERMANENTLY_DEFAULT"
    strip_query            = false
  }
  name    = "doula-web-http-redirect"
  project = "doula-cloud"
}

resource "google_compute_target_http_proxy" "doula_web_redirect" {
  name    = "doula-web-http-proxy"
  project = "doula-cloud"
  url_map = google_compute_url_map.doula_web_redirect.id
}

resource "google_compute_global_forwarding_rule" "doula_web_http" {
  ip_address            = google_compute_global_address.doula_web.address
  ip_protocol           = "TCP"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  name                  = "doula-web-http"
  port_range            = "80"
  project               = "doula-cloud"
  target                = google_compute_target_http_proxy.doula_web_redirect.id
}
