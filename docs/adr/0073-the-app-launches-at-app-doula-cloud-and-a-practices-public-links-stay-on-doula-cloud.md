# The app launches at app.doula.cloud, and a Practice's public links stay on doula.cloud

Status: accepted, 2026-12-12. Decided on [Decide the app's launch domain, keeping a Practice's public links under doula.cloud (#3069)](https://github.com/markgoho/doula-cloud/issues/3069).

> **Amended 2026-12-18 ([#3716](https://github.com/markgoho/doula-cloud/issues/3716)):** `app.doula.cloud` is served directly by `doula-api` on Cloud Run via a Cloud Run custom domain mapping (bundling `app/build` into the container image and serving it through `api/internal/staticweb` alongside `/api/*`), not by the `doula-cloud-app` Hosting site. `EXPECTED_ORIGINS`, `APP_BASE_URL` and the `App` uptime check hold `https://app.doula.cloud`; the `web.app` address is retired with the Hosting target (ADR-0056 as amended).

The app (the Staff screens and the Client portal) is its own Firebase Hosting site, `doula-cloud-app`, and it answers today at `https://doula-cloud-app.web.app`. That address is what `EXPECTED_ORIGINS`, `APP_BASE_URL` and the `App` uptime check hold. No public domain for the app was recorded. The marketing site has `doula.cloud` ([#364](https://github.com/markgoho/doula-cloud/issues/364)) and the Platform operator's app has `ops.doula.cloud` ([ADR-0062](0062-the-platform-operator-works-in-a-separate-app-at-ops-doula-cloud-with-its-own-service-and-database-role.md)).

The founder leaned toward `app.doula.cloud` on 2026-12-09 and was open to a better idea. None surfaced. The choice is cheap to make before January 2027 and expensive after: Clients will have bookmarked it, Invitation emails will carry it, and Stripe's return URLs and the cookie's host all follow it.

**The app is served at `app.doula.cloud`. Every public link a Practice shares stays on `doula.cloud`: her Practice Page at `doula.cloud/p/<slug>` and her Request link at `doula.cloud/p/<slug>/request`. `ops.doula.cloud` is unchanged.**

## The decision

- **`app.doula.cloud` is the app's domain.** It serves the Staff screens and the Client portal, and nothing else.
- **A Practice's public links live on the apex.** The Practice Page and the Request link ([ADR-0070](0070-a-practices-request-link-is-built-as-an-exception-to-the-feature-rule.md)) are `doula.cloud/p/<slug>` and `doula.cloud/p/<slug>/request`. A link a Practice pastes on her own website points at `doula.cloud`, which is the reason ADR-0070 gives for building the Request link at all. A future public link a Practice shares is decided on the same footing: on `doula.cloud`, and never on `app.doula.cloud`.
- **The app's address is never a link a Practice shares.** A Client reaches the app through an Invitation email or a bookmark. A Practice does not hand out the app's URL as her public face.
- **`ops.doula.cloud` stays as ADR-0062 decided.**
- **The `web.app` address stays as the Hosting site's own address.** It is what the PR previews and the `App` uptime check use until the domain is wired. After the cutover it is not a link anyone is given.

## Why a subdomain and not a second apex

- **A second apex domain costs a second brand.** A Client who is told "use DoulaCloud" would be sent somewhere that is not `doula.cloud`. Every Practice would carry two names.
- **It costs a second certificate and DNS story** for the founder to keep alone ([ADR-0049](0049-doula-cloud-is-one-person-by-design-and-no-night-needs-him.md)). A subdomain of the domain already held is one more record.
- **Search does not care.** The app is behind sign-in, so nothing in it is indexed. What matters for search is that the public pages are on `doula.cloud`, and they are.

## What the choice does to the cookie boundary

`app.doula.cloud` and `doula.cloud` are the same site. A `SameSite=Lax` `__session` cookie therefore rides a cross-origin POST from a `doula.cloud` page to `app.doula.cloud`. This is the case ADR-0070 designed for, and nothing here changes it:

- **`https://doula.cloud` is never added to `EXPECTED_ORIGINS`.** The app's own origin, `https://app.doula.cloud`, replaces `https://doula-cloud-app.web.app` there.
- **The public endpoints under `/api/public/` keep their own origin allowlist** (`PUBLIC_ORIGINS`, `docs/environment.md`) and their handlers never read a cookie. The marketing site posts the request form to that prefix and to nothing else.
- **The cookie stays host-only.** It is set for `app.doula.cloud` and not for `.doula.cloud`, so it is never sent to `doula.cloud` or `ops.doula.cloud` by the browser's cookie rules, and `ops.doula.cloud` stays on its own tenant and session table.

## What was considered instead

**The apex for the app, with the marketing site elsewhere.** Not taken: `doula.cloud` is the address every Practice's public links already use and the marketing site already has, and the sitemap and Stripe's `/support` URL are under it.

**A second apex for the app.** Not taken: a second brand and a second certificate and DNS story, for nothing the app gains.

**`doula.cloud/app/...` on the one Hosting site.** Not taken: the app and the site are separate Hosting targets with separate rewrites, and one origin would let a marketing page POST to every app route with the session cookie attached, which ADR-0070 rules out.

**Keeping `doula-cloud-app.web.app` as the launch address.** Not taken: a Client given an address with the Hosting site's name in it is given a second name for the product, and a change after launch breaks every email already sent.

## Consequences

- **The wiring is not done here.** DNS, the Firebase custom domain, `EXPECTED_ORIGINS`, `APP_BASE_URL`, the uptime check and the Terraform that holds them are a separate ticket. Until it lands, the variables in `docs/environment.md` keep their `web.app` values, and they are correct for what is deployed.
- **`docs/environment.md` and `docs/infrastructure.md`** are updated by that ticket, when the domain is live and not before, so that they describe what is deployed.
- **`GLOSSARY.md` is not edited.** It does not name the app's domain. It names `doula.cloud` for the Request link and `ops.doula.cloud` for ops, and both stay true.
- **A change to the app's domain, or a public link a Practice shares that is not under `doula.cloud`,** lands as an amendment here.
