import { hasOtherStaff, isOwnerOrAdmin, type RoleSession } from './roles.js';

/**
 * From the Staff app to Help (ADR-0087): the one table of which Help page
 * each screen has, and the one function that turns a screen and a session
 * into its address. How the reader works is all the address may say about
 * anyone.
 */

const HELP_URL = 'https://doula.cloud/help';

export type HelpReader = 'work-alone' | 'run-a-team' | 'on-a-team' | 'contractor';

export interface HelpScreen {
	readonly route: { readonly id: string | null };
	readonly params: { readonly planType?: string };
	readonly url: { readonly searchParams: Pick<URLSearchParams, 'get'> };
}

/**
 * A page of Help: a section, one setting's own page, a page that is the same
 * for everyone (`shared`), or the reader's own list. `none` is a screen that
 * links nowhere, with the reason.
 */
export type HelpAnswer =
	| 'list'
	| { readonly section: string }
	| { readonly setting: HelpSetting | ((screen: HelpScreen) => HelpSetting) }
	| { readonly shared: 'your-account' | 'signing-in' }
	| { readonly none: string };

const CLIENTS: HelpAnswer = { section: 'clients' };
const CLIENT_PAGE: HelpAnswer = { section: 'a-clients-page' };
const CLIENT_CARE: HelpAnswer = { section: 'a-clients-care' };
const ON_CALL: HelpAnswer = { section: 'on-call' };
const STAFF: HelpAnswer = { section: 'staff' };
const ACCOUNT: HelpAnswer = { shared: 'your-account' };
const SIGNING_IN = { shared: 'signing-in' } as const;

export type HelpSetting =
	| 'name'
	| 'website'
	| 'request-link'
	| 'timezone'
	| 'client-fields'
	| 'care-plan'
	| 'birth-plan'
	| 'contract-template'
	| 'on-call'
	| 'urgent-calls'
	| 'care-length'
	| 'payments'
	| 'rates'
	| 'billing-details'
	| 'claim-charges'
	| 'billing-setup'
	| 'mfa'
	| 'blocked-addresses'
	| 'assistants'
	| 'credits'
	| 'activity'
	| 'export'
	| 'delete';

const setting = (name: HelpSetting): HelpAnswer => ({ setting: name });

// Care Plan and Birth Plan are two settings at one address in the app.
const PLAN: HelpAnswer = {
	setting: ({ params, url }: HelpScreen): HelpSetting =>
		(params.planType ?? url.searchParams.get('plan')) === 'birth_plan' ? 'birth-plan' : 'care-plan'
};

const JOINING: HelpAnswer = { none: 'Someone new to DoulaCloud has one question at a time to answer here, and no account yet to read about.' };
const PASSING: HelpAnswer = { none: 'It only sends a person on, or finishes what an emailed link began.' };

/**
Every screen a Staff member can open, by its route. A new screen is added here, and a test fails until it is.
*/
export const HELP_PAGES: Readonly<Record<string, HelpAnswer>> = {
	'/(signed-out)': { none: 'It has two doors, each named. Signing in has its own link.' },
	'/(signed-out)/login': SIGNING_IN,
	'/(signed-out)/recovery-code': SIGNING_IN,
	'/(signed-out)/forgot-password': SIGNING_IN,
	'/(signed-out)/reset-password': SIGNING_IN,
	'/(signed-out)/mfa/enroll': { none: 'It sets two-factor authentication up step by step, and nobody is locked out of anything yet.' },
	'/(signed-out)/verify-email': PASSING,
	'/(signed-out)/signup': JOINING,
	'/(signed-out)/signup/practice': JOINING,
	'/(signed-out)/signup/where': JOINING,
	'/(signed-out)/signup/check': JOINING,
	'/(signed-out)/accept-invite': JOINING,
	'/(signed-out)/offers/[offerId]': JOINING,
	'/(signed-out)/no-practice': { none: 'It says both ways on from here itself.' },
	'/(signed-out)/connect-assistant': { none: 'AI assistants are behind a Flag, and Help leaves those out.' },

	'/(person)/account': ACCOUNT,
	'/(person)/account/email': ACCOUNT,
	'/(person)/account/name': ACCOUNT,
	'/(person)/account/phone': ACCOUNT,
	'/(person)/account/work-state': ACCOUNT,
	'/(person)/account/credentials': ACCOUNT,

	'/practices/[practiceId]': { section: 'overview' },
	'/practices/[practiceId]/agreement': 'list',
	'/practices/[practiceId]/not-sent': 'list',
	'/practices/[practiceId]/enrollment-tasks/[taskId]': 'list',

	'/practices/[practiceId]/clients': CLIENTS,
	'/practices/[practiceId]/clients/search': CLIENTS,
	'/practices/[practiceId]/clients/new/name': CLIENTS,
	'/practices/[practiceId]/clients/new/duplicate': CLIENTS,
	'/practices/[practiceId]/consultation-requests': CLIENTS,
	'/practices/[practiceId]/consultation-requests/[requestId]': CLIENTS,
	'/practices/[practiceId]/engagement-requests': CLIENTS,
	'/practices/[practiceId]/engagement-requests/[requestId]': CLIENTS,

	'/practices/[practiceId]/clients/[clientId]': CLIENT_PAGE,
	'/practices/[practiceId]/clients/[clientId]/details/name': CLIENT_PAGE,
	'/practices/[practiceId]/clients/[clientId]/details/email': CLIENT_PAGE,
	'/practices/[practiceId]/clients/[clientId]/details/phone': CLIENT_PAGE,
	'/practices/[practiceId]/clients/[clientId]/details/address': CLIENT_PAGE,
	'/practices/[practiceId]/clients/[clientId]/details/date-of-birth': CLIENT_PAGE,
	'/practices/[practiceId]/clients/[clientId]/details/sections/[sectionIndex]': CLIENT_PAGE,
	'/practices/[practiceId]/clients/[clientId]/details/duplicate': CLIENT_PAGE,
	'/practices/[practiceId]/clients/[clientId]/details/check': CLIENT_PAGE,
	'/practices/[practiceId]/clients/[clientId]/engagement-requests/new': CLIENT_PAGE,

	'/practices/[practiceId]/engagements/[engagementId]': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/add-visits': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/add-visits/check': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/birth-plan': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/claims/[claimId]': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/handoff': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/on-call-days': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/payment-schedule': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/payment-schedule/check': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/superbills/[superbillId]': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/superbills/[superbillId]/check': CLIENT_CARE,
	'/practices/[practiceId]/engagements/[engagementId]/void-contract': CLIENT_CARE,

	'/practices/[practiceId]/on-call': ON_CALL,
	'/practices/[practiceId]/on-call/cannot-be-reached': ON_CALL,
	'/practices/[practiceId]/on-call/cannot-be-reached/when': ON_CALL,
	'/practices/[practiceId]/on-call/cannot-be-reached/cover': ON_CALL,
	'/practices/[practiceId]/on-call/cannot-be-reached/check': ON_CALL,

	'/practices/[practiceId]/schedule': { section: 'schedule' },
	'/practices/[practiceId]/invoices': { section: 'invoices' },
	'/practices/[practiceId]/claim-payments': { section: 'invoices' },
	'/practices/[practiceId]/contracts': { section: 'contracts' },
	'/practices/[practiceId]/offers': { section: 'offers' },

	'/practices/[practiceId]/staff': STAFF,
	'/practices/[practiceId]/invite': STAFF,
	'/practices/[practiceId]/staff/invitations/[invitationId]': STAFF,
	'/practices/[practiceId]/staff/[staffId]': STAFF,
	'/practices/[practiceId]/staff/[staffId]/color': STAFF,
	'/practices/[practiceId]/staff/[staffId]/employment-type': STAFF,
	'/practices/[practiceId]/staff/[staffId]/mfa-recovery': STAFF,
	'/practices/[practiceId]/staff/[staffId]/program-enrollments': STAFF,
	'/practices/[practiceId]/staff/[staffId]/roles': STAFF,

	'/practices/[practiceId]/settings': { section: 'settings' },
	'/practices/[practiceId]/settings/name': setting('name'),
	'/practices/[practiceId]/settings/website': setting('website'),
	'/practices/[practiceId]/settings/request-link': setting('request-link'),
	'/practices/[practiceId]/settings/timezone': setting('timezone'),
	'/practices/[practiceId]/settings/client-fields': setting('client-fields'),
	'/practices/[practiceId]/settings/client-fields/kind': setting('client-fields'),
	'/practices/[practiceId]/settings/client-fields/[questionId]': setting('client-fields'),
	'/practices/[practiceId]/settings/plan-templates': PLAN,
	'/practices/[practiceId]/settings/plan-templates/[planType]/kind': PLAN,
	'/practices/[practiceId]/settings/plan-templates/[planType]/[questionId]': PLAN,
	'/practices/[practiceId]/settings/contract-template': setting('contract-template'),
	'/practices/[practiceId]/settings/on-call': setting('on-call'),
	'/practices/[practiceId]/settings/urgent-calls': setting('urgent-calls'),
	'/practices/[practiceId]/settings/care-length': setting('care-length'),
	'/practices/[practiceId]/settings/payments': setting('payments'),
	'/practices/[practiceId]/settings/payments/payment-terms': setting('payments'),
	'/practices/[practiceId]/settings/rates': setting('rates'),
	'/practices/[practiceId]/settings/billing-details': setting('billing-details'),
	'/practices/[practiceId]/settings/claim-charges': setting('claim-charges'),
	'/practices/[practiceId]/settings/billing-setup': setting('billing-setup'),
	'/practices/[practiceId]/settings/mfa': setting('mfa'),
	'/practices/[practiceId]/settings/blocked-addresses': setting('blocked-addresses'),
	'/practices/[practiceId]/settings/assistants': setting('assistants'),
	'/practices/[practiceId]/settings/assistants/connect': setting('assistants'),
	'/practices/[practiceId]/settings/suggestions/[target]': setting('assistants'),
	'/practices/[practiceId]/settings/credits': setting('credits'),
	'/practices/[practiceId]/billing': setting('credits'),
	'/practices/[practiceId]/activity': setting('activity'),
	'/practices/[practiceId]/settings/export': setting('export'),
	'/practices/[practiceId]/settings/delete': setting('delete')
};

export interface HelpSession extends RoleSession {
	readonly hasOtherStaff?: boolean;
}

/**
Which of Help's four versions is written for this person at this Practice.
*/
export function helpReaderOf(session: HelpSession): HelpReader {
	if (isOwnerOrAdmin(session)) return hasOtherStaff(session) ? 'run-a-team' : 'work-alone';
	return session.isContractor ? 'contractor' : 'on-a-team';
}

const isWritten = (page: string) => __HELP_SECTIONS__.includes(page);

const pageOf = (name: HelpSetting) => `settings/${name}`;

function listOf(session: HelpSession | undefined): string {
	return session === undefined ? HELP_URL : `${HELP_URL}/${helpReaderOf(session)}`;
}

/**
 * The address of Help for `screen`, or nothing where the table says it has
 * none. `session` is what the person is at the screen's Practice; a screen of
 * no Practice has none. A setting Help has no page for, such as one behind a
 * Flag, answers with Settings, and a section with the reader's list.
 */
export function helpHref(screen: HelpScreen, session?: HelpSession): string | undefined {
	const answer = HELP_PAGES[String(screen.route.id)] ?? 'list';
	const list = listOf(session);
	if (answer === 'list') return list;
	if ('none' in answer) return undefined;
	if ('shared' in answer) return `${HELP_URL}/${answer.shared}`;
	if (session === undefined) return list;
	const pages = 'section' in answer ? [answer.section] : [pageOf(typeof answer.setting === 'function' ? answer.setting(screen) : answer.setting), 'settings'];
	return [list, ...pages.filter((page) => isWritten(page)).slice(0, 1)].join('/');
}

/**
Help for one setting: where the help block that ends its panel links, or nothing while Help has no page for it.
*/
export function settingHelpHref(name: HelpSetting, session: HelpSession | undefined): string | undefined {
	return isWritten(pageOf(name)) ? [listOf(session), ...(session === undefined ? [] : [pageOf(name)])].join('/') : undefined;
}

/**
Where "Help signing in" links. It is the same page for everyone, so it needs no session.
*/
export const SIGNING_IN_HELP: string = `${HELP_URL}/${SIGNING_IN.shared}`;
