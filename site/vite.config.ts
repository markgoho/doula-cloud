import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { leaveHelpOut } from './src/lib/help/leaveHelpOut.js';
import { HELP_IS_SHOWN } from './src/lib/help/shown.js';

const BUILD_FOLDER = process.env['HELP_TEST_BUILD'] === 'true' ? '.svelte-kit/help-test-build' : 'build';

export default defineConfig({
	plugins: [
		...(HELP_IS_SHOWN ? [] : [leaveHelpOut]),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) => filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Every route is prerendered (src/routes/+layout.ts), so the
			// build is a folder of HTML files and nothing else: no
			// fallback page, because an unknown path on doula.cloud has to
			// be a real 404. The #443 probe depends on that -- a catch-all
			// that answered 200 for a missing Practice page would be
			// indistinguishable from a live one without the marker check.
			// src/routes/404 is prerendered to 404.html, which Firebase
			// Hosting serves with a 404 status for a path with no file
			// (#3070); it is not an adapter `fallback`, which would answer
			// 200 and need JavaScript.
			//
			// `strict: false` because a build with no Practice pages leaves
			// /p/[slug] with nothing to prerender, which strict mode refuses.
			// handleUnseenRoutes below still refuses every other route that
			// goes unbuilt.
			//
			// `bun run build:help` builds Help before it is open into a
			// folder of its own, so nothing deploys it.
			adapter: adapter({ strict: false, pages: BUILD_FOLDER }),

			// eslint-disable-next-line @typescript-eslint/no-deprecated -- SvelteKit's subpath-imports replacement for `$ui` is a repo-wide move across app/, site/ and ops/, not a lint fix
			alias: { '$ui': '../app/src/lib/components' },

			prerender: {
				// '*' is every route without a parameter, plus whatever each
				// dynamic route's entries() names. sitemap.xml is added by
				// hand because no page links to it for the crawler to find.
				entries: ['*', '/sitemap.xml'],

				// /ask#twins names a question to press, which that page's
				// script asks (#4578), and not an element on it.
				handleMissingId: ({ path, message }) => {
					if (path !== '/ask') throw new Error(message);
				},

				// A build with no Practice pages is a correct build: a local
				// one has no database credential, and the
				// sync script leaves practice-pages/ empty on purpose
				// (docs/environment.md). So /p/[slug] may go unbuilt. Any
				// other route that goes unbuilt is still an error. The request
				// pages (#3178) are the same: a Practice's link is a file the
				// sync writes, and a build with none builds none. So is a
				// place's legislation page (#3242) in a build with no snapshot,
				// and so are Help's pictures before the first is taken (#4664).
				handleUnseenRoutes: ({ routes, message }) => {
					const mayBeEmpty = new Set([
						'/p/[slug]',
						'/p/[slug]/request',
						'/p/[slug]/request/sent',
						'/doula-legislation/[place]',
						'/doula-legislation/[place]/[bill]',
						'/help/pictures/[...file]'
					]);
					if (routes.some((route) => !mayBeEmpty.has(route))) throw new Error(message);
				}
			}
		})
	],
	server: {
		// The local BFF, which `bun run --cwd app dev:full` starts, so that a
		// page that posts to it can be walked. Hosting's rewrite does this in
		// production, and the BFF answers doula.cloud's pages alone. The port is
		// the stack's own with no offset: importing it would run the site's CI
		// for every change to that stack.
		proxy: {
			'/api/public': { target: 'http://127.0.0.1:18080', headers: { origin: 'https://doula.cloud' } }
		},
		fs: {
			// The site's stylesheet and its atoms and molecules ($ui) are
			// app/'s own (src/routes/+layout.svelte imports
			// app/src/lib/styles/app.css), so dev has to be allowed to serve
			// the sibling tree they live in. A build reads it
			// through Vite's module graph and needs no permission. The
			// version history of the Terms and the Privacy Policy is the
			// BFF's file (src/lib/legal.ts), and /ask's words are read from
			// its copy document.
			allow: ['../app/src/lib', '../api/internal/legal', '../docs/copy'].map((tree) => fileURLToPath(new URL(tree, import.meta.url)))
		}
	},
	test: {
		expect: { requireAssertions: true },
		coverage: {
			provider: 'istanbul',
			// src/routes/** stays out of this include, the same convention
			// app/ and gcp-dashboard/ follow (docs/testing/gates.md's Coverage
			// section): route specs still run in the projects below, they
			// are just not folded into the 100% requirement.
			include: ['src/lib/**/*.{ts,svelte}'],
			// The text of each version of the Terms and the Privacy Policy
			// (#1816): prose that sat in src/routes/** until it needed one
			// file per version, so it keeps the routes' exemption. Svelte
			// compiles each bare {PRODUCT_NAME} beside text with a `?? ''`
			// fallback that no render can reach; the route specs and
			// legalTexts.svelte.spec.ts still render every text.
			exclude: ['src/lib/legalTexts/**'],
			thresholds: {
				100: true
			}
		},
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
