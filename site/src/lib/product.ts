/**
 * The product's name, in one place, as the Hugo site's `product`
 * shortcode kept it. ADR-0050 settled the name; the sweep that changes
 * what a person reads is #1463, and this constant is the one edit it
 * needs here.
 */
export const PRODUCT_NAME = 'DoulaCloud';

// The site's own origin, as `api/internal/website.SiteBaseURL` has it.
export const SITE_ORIGIN = 'https://doula.cloud';

// The app's public origin, `APP_BASE_URL` in docs/environment.md.
export const APP_ORIGIN = 'https://app.doula.cloud';
export const SIGNUP_URL = `${APP_ORIGIN}/signup`;

// Every page's tab title, in the app's own format (docs/design/govuk-alignment.md, "Page titles").
export { formatPageTitle } from '../../../app/src/lib/pageTitle.js';
