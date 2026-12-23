import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Manifest, Plugin } from 'vite';

/*
 * The built files only the style guide and the demo page load (#1929): screens
 * nobody but the team opens, and near a third of the build's files. The
 * service worker leaves them out of what it puts on a device. A page that does
 * need one gets it from the network.
 */

const MODULE_ID = 'virtual:shell-left-out';
const CLIENT_BUILD = '.svelte-kit/output/client';
const TEAM_SCREEN = /routes\/(?:style-guide|demo)\//;

const isRoute = (key: string) => key.includes('/nodes/');

function filesFrom(manifest: Manifest, starts: string[]): Set<string> {
	const files = new Set<string>();
	const seen = new Set<string>();
	const next = [...starts];
	for (let key = next.pop(); key !== undefined; key = next.pop()) {
		const chunk = manifest[key];
		if (!chunk || seen.has(key)) continue;
		seen.add(key);
		for (const file of [chunk.file, ...(chunk.css ?? []), ...(chunk.assets ?? [])]) files.add(file);
		next.push(...(chunk.imports ?? []), ...(chunk.dynamicImports ?? []).filter((each) => !isRoute(each)));
	}
	return files;
}

export function filesLeftOut(manifest: Manifest, sourceOf: (route: string) => string): string[] {
	const starts = Object.keys(manifest).filter((key) => isRoute(key) || manifest[key]?.isEntry);
	const isTeamScreen = (key: string) => isRoute(key) && TEAM_SCREEN.test(sourceOf(key));
	const kept = filesFrom(manifest, starts.filter((key) => !isTeamScreen(key)));
	return [...filesFrom(manifest, starts.filter((key) => isTeamScreen(key)))].filter((file) => !kept.has(file));
}

const read = (file: string) => readFileSync(path.join(import.meta.dirname, file), 'utf8');

/*
 * Only a build has files to leave out: `vite dev` and Vitest make no worker.
 */
export function shellLeftOut(): Plugin {
	let isBuild = false;
	return {
		name: 'shell-left-out',
		configResolved(config) {
			isBuild = config.command === 'build';
		},
		resolveId: (id) => (id === MODULE_ID ? `\0${MODULE_ID}` : undefined),
		load(id) {
			if (id !== `\0${MODULE_ID}`) return;
			const files = isBuild
				? filesLeftOut(JSON.parse(read(`${CLIENT_BUILD}/.vite/manifest.json`)) as Manifest, read)
				: [];
			return `export const leftOut = ${JSON.stringify(files)};`;
		}
	};
}
