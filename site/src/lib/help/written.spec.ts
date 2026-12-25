import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { builtHelpProblems, helpFiles } from './built.js';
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

describe('builtHelpProblems', () => {
	const tag = '<script defer src="https://api.pirsch.io/pa.js" id="pianjs" data-code="x"></script>';
	const built = (texts: Record<string, string>) =>
		builtHelpProblems(Object.keys(texts), (file) => String(texts[file]));
	const every = Object.fromEntries(helpFiles().map((file) => [file, `<head>${tag}</head>`]));

	it('finds nothing with every page there, each counted once', () => {
		expect(built(every)).toEqual([]);
	});

	it('refuses a missing page', () => {
		const { 'help/contractor/on-call.html': _, ...rest } = every;
		expect(built(rest)).toEqual(['help/contractor/on-call.html is missing']);
	});

	it('refuses a page with no Pirsch tag, and one with two (ADR-0016)', () => {
		expect(built({ ...every, 'help.html': '<head></head>', 'help/signing-in.html': tag + tag })).toEqual([
			"help.html has Pirsch's tag 0 times, and needs it once",
			"help/signing-in.html has Pirsch's tag 2 times, and needs it once"
		]);
	});

	it('refuses a page whose picture was not built', () => {
		const page = `${tag}<img alt="" src="/help/pictures/on-call/whole.webp" width="2">`;
		const texts = { ...every, 'help/contractor/on-call.html': page };
		expect(built(texts)).toEqual(['help/contractor/on-call.html shows help/pictures/on-call/whole.webp, which is missing']);
		expect(built({ ...texts, 'help/pictures/on-call/whole.webp': '' })).toEqual([]);
	});
});
