// PROTOTYPE (#4427). Never merges. The site itself is prerendered with no
// script, so SvelteKit's hash router cannot build it; this is a plain Vite
// build that mounts the site's own pages and components in one HTML file.
// Run: bunx vite prototype-ask   Build: bunx vite build prototype-ask && bun prototype-ask/inline.ts
import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
	root: at('.'),
	publicDir: at('../static'),
	plugins: [svelte({ configFile: false, compilerOptions: { runes: true } })],
	resolve: { alias: { $ui: at('../../app/src/lib/components') } },
	server: { fs: { allow: [at('../..')] } },
	build: { outDir: at('dist'), emptyOutDir: true, assetsInlineLimit: 50_000_000, cssCodeSplit: false, modulePreload: false }
});
