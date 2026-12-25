import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { builtHelpProblems, helpFiles } from './built.js';
import { leaveHelpOut } from './leaveHelpOut.js';
import { readPictures } from './pictures.js';
import { entriesOf, pageAt } from './server.js';
import { help, pages } from './written.js';

describe('Help as it is written', () => {
	it('has a page for every address, and a file for each section it holds', () => {
		expect(helpFiles()).toHaveLength(pages.length);
		expect(help.written.length).toBeGreaterThan(0);
		expect(help.hasSitePage('/pricing#top')).toBe(true);
		expect(help.hasSitePage('/nowhere')).toBe(false);
	});

	it('answers an address, and refuses one it does not have', () => {
		expect(pageAt('/help').page.heading).toBe('Help');
		expect(() => pageAt('/help/nowhere')).toThrow(expect.objectContaining({ status: 404 }));
		expect(entriesOf(2)).toContainEqual(['contractor', 'on-call']);
		expect(entriesOf(1)).toContainEqual(['signing-in']);
	});
});

describe('readPictures', () => {
	const folder = mkdtempSync(path.join(tmpdir(), 'help-pictures-'));
	afterEach(() => rmSync(folder, { recursive: true, force: true }));

	it('reads a picture that has its facts, and no other', () => {
		mkdirSync(path.join(folder, 'on-call'));
		const facts = { width: 10, height: 20, markers: [] };
		for (const file of ['whole.webp', 'no-facts.webp']) writeFileSync(path.join(folder, 'on-call', file), '');
		for (const file of ['whole.json', 'no-picture.json']) writeFileSync(path.join(folder, 'on-call', file), JSON.stringify(facts));
		expect(readPictures(folder)).toEqual({ 'on-call/whole': facts });
	});

	it('is empty with no folder', () => {
		expect(readPictures(path.join(folder, 'gone'))).toEqual({});
	});
});

describe('HELP_IS_SHOWN', () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.resetModules();
	});

	it('follows the switch, or the test build', async () => {
		const { HELP_IS_OPEN } = await import('./open.js');
		const byItself = await import('./shown.js');
		expect(byItself.HELP_IS_SHOWN).toBe(HELP_IS_OPEN);
		vi.resetModules();
		vi.stubEnv('HELP_TEST_BUILD', 'true');
		const inTheTestBuild = await import('./shown.js');
		expect(inTheTestBuild.HELP_IS_SHOWN).toBe(true);
	});
});

describe('builtHelpProblems', () => {
	it('refuses a file under /help, and one that names it, while Help is closed', () => {
		const texts: Record<string, string> = {
			'index.html': '<a href="/help">Help</a>',
			'sitemap.xml': '<loc>https://doula.cloud/help/signing-in</loc>',
			'compare.html': '<a href="https://help.example.com/x/helper">/helpful</a>',
			'help.html': '',
			'help/clients.html': '',
			'logo.png': '"/help"',
			'helper.html': ''
		};
		expect(builtHelpProblems(Object.keys(texts), (file) => String(texts[file]), false)).toEqual([
			'index.html names /help, and Help is closed',
			'sitemap.xml names /help, and Help is closed',
			'help.html is built, and Help is closed',
			'help/clients.html is built, and Help is closed'
		]);
	});

	it('refuses a missing page once Help is built', () => {
		const files = helpFiles().filter((file) => file !== 'help/contractor/on-call.html');
		expect(builtHelpProblems(files, String, true)).toEqual(['help/contractor/on-call.html is missing']);
	});
});

describe('leaveHelpOut', () => {
	const transform = leaveHelpOut.transform as (code: string, id: string) => { code: string } | undefined;
	const root = '/site/.svelte-kit/generated/build/client-optimized';

	it("takes Help's routes out of the client's table, and leaves the others", () => {
		const table = '\t"/guides": [3],\n\t"/help": [~4],\n\t"/help/[name]": [~5],\n\t"/helpful": [6]\n';
		expect(transform(table, `${root}/app.js`)?.code).toBe('\t"/guides": [3],\n\t"/helpful": [6]\n');
	});

	it("empties Help's page modules, and touches nothing else", () => {
		expect(transform("export { default as component } from '../src/routes/help/+page.svelte';", `${root}/nodes/4.js`)?.code).toBe('export {};');
		expect(transform("export { default as component } from '../src/routes/guides/+page.svelte';", `${root}/nodes/3.js`)).toBeUndefined();
		expect(transform("import '/routes/help/x';", '/site/src/app.js')).toBeUndefined();
	});
});
