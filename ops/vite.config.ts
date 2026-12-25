import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { contentSecurityPolicy } from '../app/contentSecurityPolicy.ts';
import { VERSION_POLL_MS } from '../app/src/lib/versionSkew.ts';
import { OPS_DEV_SERVER_PORT, OPS_PREVIEW_SERVER_PORT, OPS_URL } from '../app/e2e/ports.ts';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
			},
			adapter: adapter({ fallback: '200.html' }),
			csp: contentSecurityPolicy({ takesCards: false, emulatorHost: process.env.VITE_FIREBASE_AUTH_EMULATOR_HOST }),
			version: { pollInterval: VERSION_POLL_MS },
			// eslint-disable-next-line @typescript-eslint/no-deprecated -- SvelteKit's subpath-imports replacement for `$ui` is a repo-wide move across app/, site/ and ops/, not a lint fix
			alias: { '$ui': '../app/src/lib/components' }
		})
	],
	resolve: { dedupe: ['svelte'] },
	server: {
		port: OPS_DEV_SERVER_PORT,
		strictPort: true,
		proxy: { '/api': OPS_URL },
		fs: {
			// app/'s stylesheet and its shared atoms and molecules (ADR-0018, ADR-0062).
			allow: [fileURLToPath(new URL('../app/src/lib', import.meta.url))]
		}
	},
	preview: {
		port: OPS_PREVIEW_SERVER_PORT,
		strictPort: true,
		proxy: { '/api': OPS_URL }
	},
	test: {
		expect: { requireAssertions: true },
		coverage: {
			provider: 'custom',
			customProviderModule: './vitest.coverage.ts',
			include: ['src/lib/**/*.{ts,svelte}'],
			thresholds: { 100: true }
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
