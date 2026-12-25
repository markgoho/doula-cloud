/*
 * The Contract Template editor, as the continuum check sees it (#595).
 *
 * `prose` is the one Practice-typed field this screen has -- long-form,
 * so its own realistic length matters more than #537's URL, which is
 * still included as one line since a Practice could paste a referral
 * link into its own contract terms.
 *
 * Two subjects (#913): the base fixture is an Owner, whose screen is an
 * Admin's too (#4605), and the variant below is a Doula, who reads who set
 * the terms and the terms as text with no field (#2244).
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { ContractTemplate } from '#lib/contractTemplate.js';
import type { RatesResponse } from '#lib/rates.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

const template: ContractTemplate = {
	prose: [
		'This Contract is between {{practice_name}} and {{client_name}} for {{scope_of_service}}.',
		'## Dates of care',
		'{{engagement_start_date}} through {{engagement_end_date}}',
		'## What a doula from our Practice does and does not do for you during labor and afterward',
		'Your doula stays with you:',
		'• At home',
		'• At https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake'
	].join('\n\n'),
	isStarting: false
};

/*
 * #4625: the Rates say which care the Practice sells.
 */
const rates: RatesResponse = {
	rates: [{ kind: 'birth', amountCents: 240_000 }, { kind: 'postpartum' }],
	postpartumHours: {}
};

export const respondWith = (answer: ContractTemplate) => (path: string) => jsonResponse(path.endsWith('/rates') ? rates : answer);

export const asDoula: RouteVariant = {
	name: 'The Contract Template editor, as a Doula',
	pageData: practiceSession(['doula'])
};

/*
 * #2194 (MO-G13): an Owner whose Practice holds no Client yet is linked
 * on to her first one under Save, the next stage of a new Practice's
 * journey. From the first Client on, the search is the door again
 * (ADR-0017's amendment for #1516), so the base session draws no link.
 */
export const noClientYet: RouteVariant = {
	name: 'The Contract Template editor, at a Practice with no Client yet',
	pageData: { session: { ...practiceSession(['owner']).session, hasClients: false } }
};

/*
 * #4591: an Owner who has not written terms yet is first asked what
 * care they offer, then what the Contract should cover.
 */
export const starting: RouteVariant = {
	name: 'The Contract Template editor, before the Practice has its own terms',
	respond: respondWith({ ...template, isStarting: true })
};

export const fixture: RouteFixture = {
	name: 'The Contract Template editor',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/contract-template',
	respond: respondWith(template),
	pageData: practiceSession(['owner']),
	readyText: 'Contract',
	variants: [asDoula, noClientYet, starting]
};
