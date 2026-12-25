import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { READERS, SECTIONS, SHARED_PAGES } from '../../../site/src/lib/help/content/pages';
import { globFiles } from './globFiles';
import { HELP_PAGES, helpReaderOf, type HelpAnswer, type HelpSetting } from './helpPage.js';

/*
 * ADR-0087's gate on the way from the app to Help. Every screen a Staff
 * member can open has an answer in `HELP_PAGES`, and every answer is a page
 * Help has, or a place in the app's own nav or Settings that Help hasn't
 * written yet. CI's `docs` job runs it on every pull request, because a
 * change to Help alone or to the app alone can break it.
 */

const appRoot = fileURLToPath(new URL('../../', import.meta.url));

// The Client portal has no Help, and the rest are nobody's screens.
const NOT_STAFF = /^\/(?:portal|style-guide|demo)(?:\/|$)/;

const routeOf = (file: string) => file.slice('src/routes'.length, -'/+page.svelte'.length) || '/';
const screens = globFiles('src/routes/**/+page.svelte', { cwd: appRoot })
	.map((file) => routeOf(file))
	.filter((route) => !NOT_STAFF.test(route));

const slug = (label: string) => label.toLowerCase().replaceAll(' ', '-');
const nav = readFileSync(`${appRoot}src/routes/practices/+layout.svelte`, 'utf8')
	.matchAll(/\b(?:daily|practiceOwn)\('([^']+)'/g)
	.map(([, label = '']) => slug(label))
	.toArray();
const settingPlaces = readFileSync(`${appRoot}src/routes/practices/[practiceId]/settings/settingsList.ts`, 'utf8')
	.matchAll(/\bat\('([^']+)'\)/g)
	.map(([, place = '']) => place)
	.toArray();

const sections = new Set<string>([...SECTIONS.map(({ key }) => key), ...nav]);
const shared = new Set<string>(SHARED_PAGES.map(({ key }) => key));
const settings = new Set<string>([...SECTIONS.flatMap(({ key }) => (key.startsWith('settings/') ? [key.slice('settings/'.length)] : [])), ...settingPlaces]);

const screen = { route: { id: '' }, params: {}, url: new URL('http://localhost/') };

const settingFolder = (file: string) => /\/settings\/([^/]+)/.exec(file)?.[1] ?? '';
const settingsLinkedBy = (block: string) =>
	block.includes('settingHelpHref(') ? new Set([...settings].filter((name) => block.includes(`'${name}'`))) : new Set();
const settingsOf = (folder: string) => new Set(folder === 'plan-templates' ? ['care-plan', 'birth-plan'] : [folder]);

function isAPlace(answer: HelpAnswer): boolean {
	if (answer === 'list') return true;
	if ('none' in answer) return answer.none.trim() !== '';
	if ('shared' in answer) return shared.has(answer.shared);
	if ('section' in answer) return sections.has(answer.section);
	return settings.has(typeof answer.setting === 'function' ? answer.setting(screen) : answer.setting);
}

describe('the way from a screen to its Help page', () => {
	it('finds the screens, the nav and the settings it reads', () => {
		expect(screens.length).toBeGreaterThan(80);
		expect(nav).toContain('on-call');
		expect(settingPlaces).toContain('request-link');
	});

	it('has an answer for every screen of the Staff app: add a new one to HELP_PAGES in src/lib/helpPage.ts', () => {
		expect(screens.filter((route) => !Object.hasOwn(HELP_PAGES, route))).toEqual([]);
	});

	it('names no screen the app no longer has', () => {
		const have = new Set(screens);
		expect(Object.keys(HELP_PAGES).filter((route) => !have.has(route))).toEqual([]);
	});

	it('answers only with a page Help has, or a section or setting of the app it has still to write', () => {
		expect(Object.entries(HELP_PAGES).filter(([, answer]) => !isAPlace(answer))).toEqual([]);
	});

	it('refuses a misspelled page and a misspelled setting', () => {
		expect(isAPlace({ section: 'client' })).toBe(false);
		expect(isAPlace({ setting: 'request-lnik' as HelpSetting })).toBe(false);
	});

	it('links every help block in Settings to its own setting', () => {
		const blocks = globFiles('src/routes/practices/**/*.svelte', { cwd: appRoot }).flatMap((file) =>
			readFileSync(`${appRoot}${file}`, 'utf8')
				.matchAll(/<SettingHelp\b[\s\S]*?\/>/g)
				.map(([block]) => ({ folder: settingFolder(file), linked: settingsLinkedBy(block) }))
				.toArray()
		);
		expect(blocks.length).toBeGreaterThan(10);
		expect(blocks).toEqual(blocks.map(({ folder }) => ({ folder, linked: settingsOf(folder) })));
	});

	it('puts "Help signing in" on each screen the table sends to Signing in, and on no other signed-out one', () => {
		const linked = screens.filter((route) => readFileSync(`${appRoot}src/routes${route}/+page.svelte`, 'utf8').includes('href={SIGNING_IN_HELP} label="Help signing in"'));
		const signingIn = Object.entries(HELP_PAGES)
			.filter(([, answer]) => typeof answer === 'object' && 'shared' in answer && answer.shared === 'signing-in')
			.map(([route]) => route);
		expect(new Set(linked)).toEqual(new Set(signingIn));
	});

	it('names the four versions as Help does', () => {
		const versions = [
			helpReaderOf({ roles: ['owner'], isContractor: false, hasOtherStaff: false }),
			helpReaderOf({ roles: ['owner'], isContractor: false }),
			helpReaderOf({ roles: ['doula'], isContractor: false }),
			helpReaderOf({ roles: ['doula'], isContractor: true })
		];
		expect(versions).toEqual(READERS.map(({ key }) => key));
	});
});
