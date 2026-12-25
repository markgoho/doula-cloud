import { describe, expect, it, vi } from 'vitest';
import { HELP_PAGES, SIGNING_IN_HELP, helpHref, helpReaderOf, settingHelpHref, type HelpSession } from './helpPage.js';

const HELP = 'https://doula.cloud/help';

const solo: HelpSession = { roles: ['owner', 'admin', 'doula'], isContractor: false, hasOtherStaff: false };
const owner: HelpSession = { roles: ['owner'], isContractor: false, hasOtherStaff: true };
const admin: HelpSession = { roles: ['admin'], isContractor: false, hasOtherStaff: true };
const employee: HelpSession = { roles: ['doula'], isContractor: false, hasOtherStaff: true };
const contractor: HelpSession = { roles: ['doula'], isContractor: true, hasOtherStaff: true };

const SESSIONS = { solo, owner, admin, employee, contractor };

function on(id: string, { plan, planType }: { plan?: string; planType?: string } = {}) {
	return { route: { id }, params: { planType }, url: new URL(`http://localhost/x${plan === undefined ? '' : `?plan=${plan}`}`) };
}

describe('helpReaderOf', () => {
	it.each([
		{ who: 'solo', reader: 'work-alone' },
		{ who: 'owner', reader: 'run-a-team' },
		{ who: 'admin', reader: 'run-a-team' },
		{ who: 'employee', reader: 'on-a-team' },
		{ who: 'contractor', reader: 'contractor' }
	] as const)('gives the $who the $reader version', ({ who, reader }) => {
		expect(helpReaderOf(SESSIONS[who])).toBe(reader);
		expect(helpHref(on('/practices/[practiceId]/clients'), SESSIONS[who])).toBe(`${HELP}/${reader}/clients`);
	});

	it('goes by the role before the employment, so an Admin who is a contractor runs a team', () => {
		expect(helpReaderOf({ roles: ['admin', 'doula'], isContractor: true })).toBe('run-a-team');
	});
});

describe('helpHref', () => {
	it.each([
		{ id: '/practices/[practiceId]', address: 'overview' },
		{ id: '/practices/[practiceId]/clients/[clientId]/details/name', address: 'a-clients-page' },
		{ id: '/practices/[practiceId]/engagements/[engagementId]/handoff', address: 'a-clients-care' },
		{ id: '/practices/[practiceId]/settings/request-link', address: 'settings/request-link' },
		{ id: '/practices/[practiceId]/activity', address: 'settings/activity' },
		{ id: '/practices/[practiceId]/settings/assistants', address: 'settings' },
		{ id: '/practices/[practiceId]/settings', address: 'settings' }
	])('opens $address from $id', ({ id, address }) => {
		expect(helpHref(on(id), owner)).toBe(`${HELP}/run-a-team/${address}`);
	});

	it.each([
		{ how: {}, at: 'care-plan' },
		{ how: { plan: 'birth_plan' }, at: 'birth-plan' },
		{ how: { planType: 'birth_plan' }, at: 'birth-plan' },
		{ how: { planType: 'care_plan', plan: 'birth_plan' }, at: 'care-plan' }
	])('opens $at for the plan the address names: $how', ({ how, at }) => {
		expect(helpHref(on('/practices/[practiceId]/settings/plan-templates', how), solo)).toBe(`${HELP}/work-alone/settings/${at}`);
	});

	it.each([{ id: '/practices/[practiceId]/agreement' }, { id: '/practices/[practiceId]/not-built-yet' }])(
		"opens the reader's list from a screen with no page of its own: $id",
		({ id }) => {
			expect(helpHref(on(id), contractor)).toBe(`${HELP}/contractor`);
		}
	);

	it("opens the reader's list until Help has written the section", () => {
		vi.stubGlobal('__HELP_SECTIONS__', ['clients']);
		expect(helpHref(on('/practices/[practiceId]/clients'), employee)).toBe(`${HELP}/on-a-team/clients`);
		expect(helpHref(on('/practices/[practiceId]/offers'), employee)).toBe(`${HELP}/on-a-team`);
		vi.unstubAllGlobals();
	});

	it('asks how the reader works while nothing says it', () => {
		expect(helpHref(on('/practices/[practiceId]/clients'))).toBe(HELP);
	});

	it('needs no version for Your account and Signing in', () => {
		expect(helpHref(on('/(person)/account/name'))).toBe(`${HELP}/your-account`);
		expect(helpHref(on('/(signed-out)/login'))).toBe(`${HELP}/signing-in`);
	});

	it('has no link from signing up and accepting an invitation, and says why', () => {
		for (const id of ['/(signed-out)/signup', '/(signed-out)/accept-invite']) {
			expect(helpHref(on(id))).toBeUndefined();
			expect(HELP_PAGES[id]).toHaveProperty('none');
		}
	});

	it('says nothing about anyone but how they work, from any screen', () => {
		const addresses = Object.keys(HELP_PAGES).flatMap((id) => Object.values(SESSIONS).map((session) => helpHref(on(id), session) ?? HELP));
		for (const address of addresses) {
			expect(address).toMatch(/^https:\/\/doula\.cloud\/help(?:\/[a-z-]+){0,3}$/);
		}
	});
});

describe('settingHelpHref', () => {
	it.each([
		{ who: 'solo', reader: 'work-alone' },
		{ who: 'admin', reader: 'run-a-team' },
		{ who: 'employee', reader: 'on-a-team' },
		{ who: 'contractor', reader: 'contractor' }
	] as const)("opens the setting in the $who's own version", ({ who, reader }) => {
		expect(settingHelpHref('request-link', SESSIONS[who])).toBe(`${HELP}/${reader}/settings/request-link`);
	});

	it('links nowhere while Help has no page for the setting, and asks how the reader works while nothing says it', () => {
		expect(settingHelpHref('assistants', solo)).toBeUndefined();
		expect(settingHelpHref('credits', undefined)).toBe(HELP);
	});

	it('gives the same address as the Help row on that screen', () => {
		expect(settingHelpHref('credits', solo)).toBe(helpHref(on('/practices/[practiceId]/settings/credits'), solo));
	});
});

it('opens Signing in for a person who is not signed in', () => {
	expect(SIGNING_IN_HELP).toBe(`${HELP}/signing-in`);
});
