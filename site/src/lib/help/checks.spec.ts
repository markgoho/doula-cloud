import { describe, expect, it } from 'vitest';
import { checked, helpProblems } from './checks.js';
import { madeUpHelp } from './fixture.js';
import type { HelpSection, Part } from './section.js';
import type { HelpSource } from './source.js';

const [clients, staff, signingIn, ...others] = madeUpHelp.written as [HelpSection, HelpSection, HelpSection, ...HelpSection[]];
const problems = (change: Partial<HelpSource>) => helpProblems({ ...madeUpHelp, ...change });
const withClients = (change: Partial<HelpSection>) =>
	problems({ written: [{ ...clients, ...change }, staff, signingIn, ...others] });
const withStaff = (change: Partial<HelpSection>) => problems({ written: [clients, { ...staff, ...change }, signingIn, ...others] });
const linking = (words: string) => withStaff({ parts: [part({ words })] });
const part = (change: Partial<Part>): Part => ({ key: 'roles', heading: 'Roles', words: 'Each person has one.', ...change });

describe('helpProblems', () => {
	it('finds nothing in a good source', () => {
		expect(helpProblems(madeUpHelp)).toEqual([]);
		expect(checked(madeUpHelp)).toBe(madeUpHelp);
	});

	it('stops the build with all that is wrong', () => {
		expect(() => checked({ ...madeUpHelp, written: [{ ...staff, purpose: '' }] })).toThrow(
			"Help can't be built (site/src/lib/help):\nstaff, run-a-team, has 0 lines where its purpose takes one."
		);
	});

	it.each([
		['a reader and a section', { sharedPages: [{ key: 'contractor', name: 'X' }] }, 'contractor'],
		['a section and a shared page', { sharedPages: [...madeUpHelp.sharedPages, { key: 'staff', name: 'X' }] }, 'staff'],
		["Help's pictures and a shared page", { sharedPages: [...madeUpHelp.sharedPages, { key: 'pictures', name: 'X' }] }, 'pictures']
	])('refuses a name on two lists: %s', (_, change, name) => {
		expect(problems(change)).toContain(`"${name}" is on Help's page lists twice, so its address would mean two pages.`);
	});

	it('refuses a section the canonical reader lacks, and a menu with a section that is not one', () => {
		expect(problems({ menus: { ...madeUpHelp.menus, 'run-a-team': ['getting-started', 'clients', 'a-clients-page'] } })).toContain(
			"staff: run-a-team doesn't have it, and search engines are given that reader's version."
		);
		expect(problems({ menus: { ...madeUpHelp.menus, contractor: ['clients', 'nowhere'] } })).toContain(
			'contractor\'s menu has "nowhere", which is not a section.'
		);
		expect(problems({ menus: {} })).toHaveLength(4 + 3);
	});

	it('refuses two files for one section, a file for no section, and two parts with one key', () => {
		expect(problems({ written: [...madeUpHelp.written, signingIn] })).toEqual(['signing-in: has two files.']);
		expect(problems({ written: [...madeUpHelp.written, { ...staff, page: 'offers' }] })).toEqual([
			"offers: has a file, and is not on Help's page list."
		]);
		expect(withStaff({ parts: [part({}), part({})] })).toEqual(['staff: two parts have the key "roles".']);
	});
});

describe('a section one reader has', () => {
	it('needs parts, and one line where one goes', () => {
		expect(withStaff({ parts: [part({ readers: ['contractor'] })] })).toContain('staff, run-a-team, has no parts.');
		expect(withStaff({ purpose: ['One.', 'Two.'] })).toEqual(['staff, run-a-team, has 2 lines where its purpose takes one.']);
		expect(withStaff({ parts: [part({ heading: '', notes: [{ question: 'Why?', answer: [] }] })] })).toEqual([
			'staff, run-a-team, "roles" has 0 lines where its heading takes one.',
			'staff, run-a-team, "roles" has 0 lines where its answer takes one.'
		]);
	});

	it('needs words, steps or pages in each part', () => {
		expect(withStaff({ parts: [part({ words: undefined })] })).toEqual(['staff, run-a-team, "roles" has no words, no steps and no pages.']);
		expect(withStaff({ parts: [part({ words: undefined, pages: ['clients', 'signing-in'] })] })).toEqual([]);
	});

	it('lists each page the menu folds away', () => {
		const sections = madeUpHelp.sections.map((section) => (section.key === 'a-clients-page' ? { ...section, isFolded: true as const } : section));
		expect(problems({ sections })).toEqual(['a-clients-page: is folded in the menu, and "clients" doesn\'t list it.']);
		const [first, ...rest] = clients.parts as [Part, ...Part[]];
		expect(problems({ sections, written: [{ ...clients, parts: [{ ...first, pages: ['a-clients-page'] }, ...rest] }, staff, signingIn, ...others] })).toEqual([]);
	});

	it('takes three related pages at most', () => {
		const related = (['clients', 'clients', 'clients', 'signing-in'] as const).map((to) => ({ to }));
		expect(withStaff({ related: related.slice(1) })).toEqual([]);
		expect(withStaff({ related })).toEqual(['staff, run-a-team, has 4 related pages, and 3 is the most.']);
	});
});

describe('a section one reader lacks', () => {
	it('needs a line that says so', () => {
		expect(withStaff({ notInMenu: undefined })).toEqual([
			"staff, contractor, isn't in the menu, and notInMenu has no line that says so."
		]);
	});
});

describe('pictures', () => {
	it('are each needed, and so is a marker for each part', () => {
		expect(problems({ pictures: {} })).toEqual([
			'clients, run-a-team, has no picture "screen-team".',
			'clients, run-a-team and contractor, "a-card" has no picture "card".',
			'clients, run-a-team and contractor, "a-card" has no marker on the whole screen. Say isOnScreen: false if none should point at it.',
			'clients, run-a-team, "add" has no marker on the whole screen. Say isOnScreen: false if none should point at it.',
			'clients, contractor, has no picture "screen-contractor".'
		]);
	});

	it('needs one whole screen for each reader, but for a page with none', () => {
		expect(withClients({ screens: undefined })).toEqual([
			'clients, run-a-team and contractor, has no picture of the whole screen.'
		]);
		const both = [...(clients.screens ?? []), { name: 'card', alt: 'Both.' }];
		expect(withClients({ screens: both })).toContain('clients, run-a-team and contractor, has two whole screens.');
	});

	it('needs a text alternative for each reader', () => {
		const pictures = [{ name: 'card', alt: { readers: ['contractor' as const], text: 'One.' } }];
		expect(withStaff({ parts: [part({ pictures })] })).toEqual([
			'staff, run-a-team, "roles" has 0 lines where its text alternative for the picture "card" takes one.'
		]);
	});

	it('refuses a marker that points at no part', () => {
		expect(withClients({ parts: clients.parts.filter(({ key }) => key !== 'add') })).toEqual([
			'clients, run-a-team, has a marker for "add", and no part with that key.'
		]);
	});
});

describe('links', () => {
	it('refuses one that goes nowhere, in the words, the related pages or a short page', () => {
		expect(linking('See [this](nowhere).')).toEqual(['staff, run-a-team, Help has no page "nowhere". In: "See [this](nowhere)."']);
		expect(linking('See [this](/nowhere).')).toEqual([
			'staff, run-a-team, the site has no page at /nowhere. In: "See [this](/nowhere)."'
		]);
		expect(linking('See [this](clients#nowhere).')).toEqual([
			'staff, run-a-team, "clients" has no part "nowhere" for this reader. In: "See [this](clients#nowhere)."'
		]);
		expect(withStaff({ notInMenu: 'See [this](nowhere).' })).toEqual([
			'staff, contractor, Help has no page "nowhere". In: "See [this](nowhere)."'
		]);
		expect(withClients({ related: [{ to: 'staff' }] })).toEqual(['clients, contractor, related pages: this reader doesn\'t have "staff".']);
	});

	it('refuses one to a page that is not written, and says each page that is missing', () => {
		const words = 'See [this](a-clients-page).';
		const written = [clients, { ...staff, parts: [part({ words })] }, signingIn];
		expect(problems({ written })).toEqual([
			`staff, run-a-team, "a-clients-page" isn't written yet. In: "${words}"`,
			'getting-started: not written yet.',
			'a-clients-page: not written yet.'
		]);
	});

	it('lets a shared page link to a section, and not to a part of one', () => {
		const words = 'See [this](clients#a-card) and [that](signing-in#password).';
		const written = [clients, staff, { ...signingIn, parts: [part({ words })] }, ...others];
		expect(problems({ written })).toEqual([
			`signing-in, a page that is the same for everyone can link to "clients", and not to a part of it. In: "${words}"`,
			`signing-in, "signing-in" has no part "password" for this reader. In: "${words}"`
		]);
	});
});
