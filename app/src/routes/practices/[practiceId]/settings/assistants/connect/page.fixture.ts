/*
 * The page that asks before an AI assistant is connected (ADR-0086). An Admin
 * reads one line that differs from the Owner's; anyone who can't connect one
 * reads why.
 */
import { practiceSession, type RouteFixture } from '../../../../../routeFixture.js';
import { answering, connected, turnedOff, withAssistants } from '../page.fixture.js';
import Page from './+page.svelte';

export const search = '?assistant=claude&challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&state=x';

export const fixture: RouteFixture = {
	name: 'Approving an AI assistant, as an Owner',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: `https://example.test/practices/practice-1/settings/assistants/connect${search}`,
	pageData: practiceSession(['owner'], {
		...withAssistants,
		practiceName: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake'
	}),
	respond: answering(connected, []),
	readyText: 'Connect Claude',
	variants: [
		{ name: 'Approving an AI assistant, as an Admin', pageData: practiceSession(['admin'], withAssistants) },
		{ name: 'Approving an AI assistant, where they are off', respond: answering(turnedOff, []) },
		{ name: 'Approving an AI assistant, as a Doula', pageData: practiceSession(['doula'], withAssistants) }
	]
};
