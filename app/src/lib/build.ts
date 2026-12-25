/**
 * The app's own build stamp (#1527): `__APP_BUILD__` is a Vite `define`
 * (`vite.config.ts`), not a variable of `env.ts` -- it is swapped for a literal
 * string at build time, deployed commit (`GITHUB_SHA`) or `'dev'`, rather
 * than read at runtime off `process.env`, which the browser has none of.
 * SvelteKit's own `version` is not used for it (#1659): that names the
 * service worker's cache and tells an open page a newer build is out, so a
 * local build has to change it every time, and 'dev' would not.
 */
export function appBuild(): string {
	return __APP_BUILD__;
}
