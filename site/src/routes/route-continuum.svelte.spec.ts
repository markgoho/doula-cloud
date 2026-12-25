/*
 * The continuum check over the marketing site (#746): every page the build
 * renders, given each width from 320px up, needs no more room than it has
 * (ADR-0024, ADR-0025).
 *
 * It is the app's own instrument. `mountInFrame`, `sweep` and
 * `overflowReport` come from `app/src/lib/continuum.ts`, and
 * the site already takes its stylesheet and atoms from there, so a break
 * means the same thing on both.
 *
 * ## How a page joins
 *
 * The list is a glob. A page whose address has no parameter renders with no
 * data and is swept as it is, inside the site's layout. A page with a
 * parameter needs an entry in `SCREENS`, because only a fixture can say what
 * its `load` hands it, and a page with neither fails the first test. `/ask`
 * and `/help` have entries too, since their `load` hands them every word they
 * show. A
 * screen that cannot pass yet goes in `KNOWN_BROKEN` with its ticket.
 *
 * A page's own words are fixed, so what can be hostile is data: a
 * Practice's, a legislature's, a state's. Those entries hold names with no
 * space in them, pasted addresses, and every optional field once present and
 * once missing (#720).
 *
 * A page with a calculator is swept twice, the second time with every field
 * filled past its limit, because the answer and the limit notes exist only
 * then.
 *
 * ## What the numbers mean
 *
 * This measures in headless Chromium with the shipped Figtree file, which
 * `mountInFrame` waits for: FreeType's glyph widths on Linux, CoreText's on
 * a Mac, a few pixels apart (#564). So a pass is "nothing overflows here",
 * and no content floor may be read off this file. The window is 414px wide
 * and the sweep stops there, for the reason `sweep` gives (#600).
 */
import { tick } from 'svelte';
import type { Component } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	findWrappedButtons,
	mountInFrame,
	overflowReport,
	sweep,
	type Mounted
} from '../../../app/src/lib/continuum.js';
import '../../../app/src/lib/styles/app.css';
import askMarkdown from '../../../docs/copy/ask-page.md?raw';
import { parseAskCopy } from '#lib/askCopy.js';
import { madeUpHelpWithSettings } from '#lib/help/fixture.js';
import { helpPages } from '#lib/help/pages.js';
import { PRIVACY, TERMS } from '#lib/legal.js';
import { versionsWithText } from '#lib/legalTexts.js';
import {
	billPage,
	hubPage,
	jurisdictionPage,
	jurisdictions,
	type ListedBill,
	type Snapshot,
	type Stage
} from '#lib/legislation.js';
import { hasCalculator, statePage, type StateFees } from '#lib/medicaidFees.js';
import { STATE_FEES } from '#lib/medicaidFeeStates.js';
import type { PracticePage } from '#lib/practicePage.js';
import RequestForm from '#lib/components/RequestForm.svelte';
import { fixtureSnapshot, trackedBill } from './doula-legislation/fixture.js';
import Hub from './doula-legislation/Hub.svelte';
import PageInLayout from './PageInLayout.svelte';
import type { StateData } from './tools/medicaid-doula-fees/stateData.js';

const location = vi.hoisted(() => ({ url: new URL('https://doula.cloud/') }));
vi.mock('$app/state', () => ({ page: location }));

type AnyComponent = Component<Record<string, unknown>>;

interface Screen {
	name: string;
	// What the route's `load` returns.
	data: unknown;
}

const pages = import.meta.glob<AnyComponent>('./**/+page.svelte', { import: 'default' });
const routes = Object.keys(pages)
	.map((file) => file.slice(2).replace(/\/?\+page\.svelte$/, ''))
	.toSorted((a, b) => a.localeCompare(b));

const UNBROKEN = 'RiverValleyBirthAndPostpartumDoulaCollectiveOfGreaterRochester';
const PASTED = `https://example.com/${'a-very-long-path-with-no-spaces/'.repeat(4)}?utm_source=${UNBROKEN}`;

const practice: PracticePage = {
	slug: 'river-birth',
	name: UNBROKEN,
	serviceDescription: `Birth support, day and night.\n${PASTED}\n${UNBROKEN}`,
	cancellationPolicy: `Tell us two weeks before.\n${PASTED}`,
	supportName: UNBROKEN,
	supportEmail: `${UNBROKEN.toLowerCase()}@${UNBROKEN.toLowerCase()}.example.com`,
	publishedAt: '2026-09-01T12:00:00.000Z'
};

const requestScreens: Screen[] = [true, false].map((hostedPage) => ({
	name: hostedPage ? 'with a page here' : 'with a website elsewhere',
	data: { link: { slug: practice.slug, name: practice.name, hostedPage } }
}));

const STAGES: Stage[] = [
	'prefiled',
	'introduced',
	'passed-one-chamber',
	'passed-both-chambers',
	'law',
	'adopted',
	'vetoed',
	'failed'
];

// One bill at each stage, all of it long, and one that only mentions doulas.
const longBills: Snapshot = {
	...fixtureSnapshot,
	bills: [
		...fixtureSnapshot.bills,
		...STAGES.map((stage, index) =>
			trackedBill({
				id: 9000 + index,
				number: `ASSEMBLYBILL${9000 + index}`,
				title: `Relates to doulas and ${UNBROKEN}`,
				description: `Relates to doulas. ${PASTED}`,
				stage,
				sponsors: Array.from({ length: 12 }, () => `${UNBROKEN} (D)`),
				lastAction: { date: '2026-12-04', action: `REFERRED TO ${UNBROKEN}` },
				history: [{ date: '2026-12-04', action: PASTED }],
				historyCount: 40,
				final: ['vetoed', 'failed'].includes(stage),
				summary: { text: `It would pay doulas. ${UNBROKEN}`, impact: `A doula would enroll at ${PASTED}` },
				companions: [
					{ kind: 'same-as', id: 9000 + ((index + 1) % STAGES.length), number: 'S1' },
					{ kind: 'replaces', id: 8622, number: 'S8622' }
				]
			})
		),
		trackedBill({ id: 9100, jurisdiction: 'WY', title: `Budget ${UNBROKEN}`, description: 'Makes appropriations.' })
	]
};
const places = jurisdictions(longBills.bills, {});

function billData(place: (typeof places)[number], bill: ListedBill) {
	return {
		place,
		bill,
		page: billPage(place, bill, longBills),
		placePage: jurisdictionPage(place, longBills),
		source: longBills.source
	};
}

const longState: StateFees = {
	code: 'WY',
	status: 'no-benefit',
	intro: [UNBROKEN, PASTED],
	notice: `A managed care plan may pay another rate. ${PASTED}`,
	caption: `Rates from ${UNBROKEN}`,
	regions: [{ id: 'all', label: 'Rate' }],
	services: [],
	sections: [{ heading: UNBROKEN, paragraphs: [PASTED] }],
	findLegislator: { url: PASTED, name: UNBROKEN },
	sources: [{ url: PASTED, title: UNBROKEN, checked: '2026-12-12' }],
	updated: '2026-12-12'
};

function stateScreens(isCalculator: boolean): Screen[] {
	const screen = (name: string, fees: StateFees, hasBills: boolean): Screen => {
		const data: StateData = {
			fees,
			page: statePage(fees),
			bills: hasBills
				? [true, false].map((isOpen, id) => ({
						id,
						number: 'ASSEMBLYBILL12345',
						title: `Covers doulas. ${UNBROKEN}`,
						stage: isOpen ? ('introduced' as const) : ('law' as const),
						path: '/doula-legislation/wyoming/hb-12-2026',
						isOpen,
						isAboutMedicaid: isOpen
					}))
				: [],
			hasBillData: true,
			legislationPath: hasBills ? '/doula-legislation/wyoming' : undefined,
			paying: ['NY', 'NJ', 'DC']
		};
		return { name, data };
	};
	const states = STATE_FEES.filter((fees) => hasCalculator(fees) === isCalculator);
	const shipped = states.map((fees) => screen(fees.code, fees, false));
	if (isCalculator) return shipped;
	return [...shipped, screen('long words and bills', longState, true), screen('long words, no bills', longState, false)];
}

// The pages with a plain address that draw nothing without their data.
const READS_ITS_COPY = new Set(['ask', 'help']);

// Help's own words change every day, so these are a made-up Help's (#4664).
const helpScreens = (depth: number): Screen[] =>
	helpPages(madeUpHelpWithSettings)
		.filter(({ path }) => path.split('/').length === depth + 2)
		.map((page) => ({ name: page.path, data: { page } }));

const SCREENS: Readonly<Record<string, Screen[]>> = {
	help: helpScreens(0),
	'help/[name]': helpScreens(1),
	'help/[name]/[section]': helpScreens(2),
	'help/[name]/[section]/[setting]': helpScreens(3),
	ask: [{ name: '', data: { copy: parseAskCopy(askMarkdown) } }],
	'p/[slug]': [{ name: 'long words', data: { page: practice } }],
	'p/[slug]/request': requestScreens,
	'p/[slug]/request/sent': requestScreens,
	'terms/[version]': versionsWithText(TERMS).map((version) => ({ name: version.effective, data: { version } })),
	'privacy/[version]': versionsWithText(PRIVACY).map((version) => ({ name: version.effective, data: { version } })),
	'doula-legislation/[place]': places.map((place) => ({
		name: place.name,
		data: {
			place,
			page: jurisdictionPage(place, longBills),
			source: longBills.source,
			checkedOn: longBills.checkedOn
		}
	})),
	'doula-legislation/[place]/[bill]': places.flatMap((place) =>
		place.bills.map((bill) => ({ name: `${place.name} ${bill.number}`, data: billData(place, bill) }))
	),
	'tools/medicaid-doula-fees/[state]': stateScreens(false),
	'tools/medicaid-doula-fees/[state=calculator]': stateScreens(true)
};

// Route path to the ticket that owes the fix. `it.fails` turns red once the
// fix lands, which is what takes the entry out.
const KNOWN_BROKEN: Readonly<Record<string, string>> = {};

function type(input: HTMLInputElement, value: string) {
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
}

/*
 * Fills in whatever the page asks: a number past any limit, a date, every
 * checkbox, and the last choice of each radio group. Twice, because a choice
 * can bring a new field. Answers how many fields there were.
 */
async function fillInEverything(frame: HTMLElement): Promise<number> {
	const find = (selector: string) => [...frame.querySelectorAll<HTMLInputElement>(`main input${selector}`)];
	const fill = async () => {
		for (const box of find('[type="checkbox"]:not(:checked)')) box.click();
		for (const radio of find('[type="radio"]:not(:checked)')) radio.click();
		for (const input of find('[type="number"]')) type(input, '99999');
		for (const input of find('[type="date"]')) type(input, '2027-09-10');
		await tick();
	};
	await fill();
	await fill();
	return find(':is([type="number"], [type="date"], [type="radio"], [type="checkbox"])').length;
}

function breaksOf(name: string, { run, frame }: Mounted): string[] {
	const found = sweep(frame, run.clientWidth);
	const wrapped = findWrappedButtons(frame).map((label) => `${name}: the button "${label}" wraps at 320px.`);
	return found ? [overflowReport(name, found), ...wrapped] : wrapped;
}

async function sweepPage<Properties extends object>(
	name: string,
	component: Component<Properties>,
	properties: Properties
): Promise<string[]> {
	const mounted = await mountInFrame(component, properties);
	try {
		if (mounted.frame.querySelector('h1') === null) return [`${name} drew no page: it has no h1.`];
		const breaks = breaksOf(name, mounted);
		return (await fillInEverything(mounted.frame)) > 0 ? [...breaks, ...breaksOf(`${name}, filled in`, mounted)] : breaks;
	} finally {
		mounted.remove();
	}
}

afterEach(() => {
	location.url = new URL('https://doula.cloud/');
});

describe('the continuum check, over the site', () => {
	it('has a screen for every page that needs data to draw, and for no other', () => {
		expect(routes.filter((route) => route.includes('[') || READS_ITS_COPY.has(route))).toEqual(
			Object.keys(SCREENS).toSorted((a, b) => a.localeCompare(b))
		);
		expect(Object.entries(SCREENS).filter(([, screens]) => screens.length === 0)).toEqual([]);
		expect(Object.keys(KNOWN_BROKEN).filter((route) => !routes.includes(route))).toEqual([]);
	});

	for (const route of routes) {
		const screens = SCREENS[route] ?? [{ name: '', data: undefined }];
		for (const screen of screens) {
			const name = `/${route} ${screen.name}`.trimEnd();
			const run = async () => {
				location.url = new URL(`https://doula.cloud/${route}`);
				const page = await pages[`./${route === '' ? '' : `${route}/`}+page.svelte`]!();
				return sweepPage(name, PageInLayout, { page, pageProperties: { data: screen.data, params: {} } });
			};
			const brokenOn = KNOWN_BROKEN[route];
			if (brokenOn === undefined) {
				it(`${name} never needs more room than it is given`, async () => {
					expect(await run()).toEqual([]);
				});
			} else {
				it.fails(`${name} (${brokenOn}) still needs more room than it is given`, async () => {
					expect(await run()).toEqual([]);
				});
			}
		}
	}

	// Two screens no address shows in a pull request's build: the list of
	// places once a snapshot exists, and the form after the BFF refused it.
	it('/doula-legislation with a snapshot never needs more room than it is given', async () => {
		const breaks = await sweepPage('/doula-legislation, with bills', Hub, {
			page: hubPage(longBills),
			snapshot: longBills,
			legislation: places
		});
		expect(breaks).toEqual([]);
	});

	it('the request form with an error on every field never needs more room than it is given', async () => {
		const details = { name: PASTED, email: PASTED, phone: PASTED, message: PASTED };
		const send = () => Promise.resolve(Response.json({ details }, { status: 422 }));
		const mounted = await mountInFrame(RequestForm, {
			slug: practice.slug,
			name: practice.name,
			navigate: vi.fn(),
			send: send as typeof fetch
		});
		try {
			mounted.frame.querySelector('form')!.requestSubmit();
			await expect.poll(() => mounted.frame.querySelectorAll('[aria-invalid="true"]').length).toBe(4);
			expect(breaksOf('The refused request form', mounted)).toEqual([]);
		} finally {
			mounted.remove();
		}
	});
});
