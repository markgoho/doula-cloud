import { availableParallelism } from 'node:os';
import type { PreviewServer, ViteDevServer } from 'vite';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { contentSecurityPolicy } from './contentSecurityPolicy.ts';
import { shellLeftOut } from './shellLeftOut.ts';
import { VERSION_POLL_MS } from './src/lib/versionSkew.ts';
import { SECTIONS } from '../site/src/lib/help/content/pages.ts';
import { E2E_API_HOST, E2E_API_PORT, DEV_SERVER_PORT, PREVIEW_SERVER_PORT } from './e2e/ports.ts';

// How many headless Chromium renderers the `client` project may open at
// once. Six rather than Vitest's own `Math.min(12, ncpu - 1)`, and
// clamped rather than constant -- see the `maxWorkers` comment below for
// both halves of that. `Math.max(..., 1)` only guards a single-core box,
// where `availableParallelism() - 1` would otherwise be zero.
const cpuBudget = Math.max(availableParallelism() - 1, 1);
const BROWSER_WORKERS = Math.min(6, cpuBudget);

// What `api/internal/staticweb` sends in production (#4012), so a page meets
// the same policy here and in the e2e suite. A middleware, because SvelteKit
// answers a page without `server.headers` or `preview.headers`.
const sendNoReferrer = ({ middlewares }: ViteDevServer | PreviewServer) => {
	middlewares.use((_request, response, next) => {
		response.setHeader('Referrer-Policy', 'no-referrer');
		next();
	});
};

export default defineConfig({
	// The app's own build stamp (#1527): GITHUB_SHA is set by GitHub
	// Actions in every job already, ci.yml's `deploy-api` build step
	// included, so there is nothing to add to a workflow file, only this
	// read of the variable already there. `dev` is what a local `bun run dev` or
	// `vite build` sees, since GITHUB_SHA is unset outside CI.
	define: {
		__APP_BUILD__: JSON.stringify(process.env.GITHUB_SHA ?? 'dev'),
		// The sections Help has pages for, from its own list, so the app never
		// links to one that isn't written (ADR-0087). Read here and not in
		// src/lib, which ops and the site read too, so a change to Help reaches the app alone.
		__HELP_SECTIONS__: JSON.stringify(SECTIONS.map(({ key }) => key))
	},
	// Keeps `light-dark()` as written: below these, lightningcss rewrites it into
	// custom-property toggles that a `color-scheme` on a subtree cannot flip.
	build: { cssTarget: ['chrome123', 'firefox120', 'safari17.5'] },
	plugins: [
		{ name: 'referrer-policy', configureServer: sendNoReferrer, configurePreviewServer: sendNoReferrer },
		shellLeftOut(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) => filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Fully client-side SPA behind auth, no SSR -- see
			// src/routes/+layout.ts for the ssr = false that fallback mode
			// requires. `200.html` (not `index.html`) per adapter-static's
			// own guidance, since it's the name Firebase Hosting's
			// SPA-rewrite convention expects for a catch-all fallback.
			adapter: adapter({ fallback: '200.html' }),
			// Its own folder: a spec run writes the build variables it saw where a
			// dev server beside it reads them, and that has no emulator (#4628).
			outDir: process.env.VITEST ? '.svelte-kit/vitest' : '.svelte-kit',
			csp: contentSecurityPolicy({ takesCards: true, emulatorHost: process.env.FIREBASE_AUTH_EMULATOR_HOST }),
			// One shell answers every address (#1929), so `vite preview`'s must name
			// its files from the root, as the fallback page already does.
			paths: { relative: false },
			// The root layout registers it: `#lib/startServiceWorker.ts` says why.
			serviceWorker: { register: false },
			version: { pollInterval: VERSION_POLL_MS }
		})
	],
	// `vite dev` (server) and Playwright's webServer (`vite preview`) each
	// need their own proxy entry to reach the Go BFF container without
	// hitting CORS -- see e2e/ports.ts for where the port (and, for a
	// worktree, the offset) comes from.
	server: {
		port: DEV_SERVER_PORT,
		proxy: {
			'/api': `http://${E2E_API_HOST}:${E2E_API_PORT}`,
			// Where an AI assistant reads how to sign a person in (ADR-0086).
			'/.well-known/oauth-': `http://${E2E_API_HOST}:${E2E_API_PORT}`
		}
	},
	preview: {
		port: PREVIEW_SERVER_PORT,
		proxy: {
			'/api': `http://${E2E_API_HOST}:${E2E_API_PORT}`,
			// Where an AI assistant reads how to sign a person in (ADR-0086).
			'/.well-known/oauth-': `http://${E2E_API_HOST}:${E2E_API_PORT}`
		}
	},
	test: {
		expect: { requireAssertions: true },
		alias: { '$app/env/public': new URL('src/testing/publicVariables.ts', import.meta.url).pathname },
		env: { FLOOR_CANONICAL: process.env.FLOOR_CANONICAL ?? '' },
		coverage: {
			provider: 'custom',
			customProviderModule: './vitest.coverage.ts',
			include: ['src/lib/**/*.{ts,svelte}'],
			thresholds: {
				100: true
			}
		},
		projects: [
			{
				extends: './vite.config.ts',
				// Pre-bundled up front so a cold CI cache never discovers one
				// mid-run: Vite then re-optimizes and reloads the page, which
				// kills in-flight spec imports (#2191, #2192).
				optimizeDeps: {
					include: ['qrcode', '@stripe/stripe-js', 'firebase/app', 'firebase/auth']
				},
				test: {
					name: 'client',
					// Vitest sizes the browser pool as `Math.min(12, ncpu - 1)`
					// -- a guard against the main thread choking, with nothing
					// in it that asks what memory is free. On a 14-CPU laptop
					// that is 12 headless Chromium renderers and a ~7GB peak,
					// for each run. Two sessions running it at once exhausted
					// 24GB of RAM and a commit was killed -- #935. Six renderers peak
					// at ~4.9GB and finish *faster* than twelve, because twelve
					// oversubscribes 14 cores. `--maxWorkers` on the command
					// line cannot override this: the pool reads the project's
					// own config, not the root's.
					//
					// Clamped rather than constant so CI is untouched: its
					// 4-vCPU runner already resolves to 3, and a bare 6 would
					// *raise* the parallelism there.
					//
					// Lowering this further buys little: ~3.5GB per run is fixed
					// cost no worker count removes (docs/testing/gates.md).
					maxWorkers: BROWSER_WORKERS,
					// The cascade layer order, before any spec imports a
					// component (#1856): the setup file says why.
					setupFiles: ['src/vitest.browser.setup.ts'],
					browser: {
						enabled: true,
						// Motion off (#3614): Playwright measured a Drawer's button
						// before the slide began, called it stable, and pressed where
						// it would be, outside the test iframe -- a press that never
						// arrived and still reported success. Motion is opt-in under
						// `no-preference`, so every panel opens at rest.
						//
						// Playwright 1.63 or later (#4118): Chromium gives every
						// module it loads 2 MB of shared memory, and until 153 it
						// reserved all of it in files, 14 GB for this suite, which
						// stopped every page's frames for up to 20s on a busy disk.
						provider: playwright({ contextOptions: { reducedMotion: 'reduce' } }),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: [
						'src/**/*.svelte.{test,spec}.{js,ts}',
						'src/lib/primitives/**/*.{test,spec}.{js,ts}'
					],
					exclude: ['src/lib/server/**']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					// Vitest refuses two projects that share a groupOrder but
					// disagree on maxWorkers, so capping the browser project
					// above forces this one into its own group. That is a
					// second memory win, not just a formality: the Node forks
					// no longer overlap the Chromium renderers, so the run has
					// one peak instead of two stacked on each other.
					sequence: { groupOrder: 1 },
					// Help's data files are plain TypeScript, so Bun loads them as they
					// are. Vite would look for the site's tsconfig, which extends one
					// that exists only once the site is installed.
					server: { deps: { external: [/\/site\/src\/lib\/help\/content\//] } },
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: [
						'src/**/*.svelte.{test,spec}.{js,ts}',
						'src/lib/primitives/**/*.{test,spec}.{js,ts}'
					]
				}
			}
		]
	}
});
