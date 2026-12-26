import { defined } from '../src/testing/defined';
// The named starting states `bun run seed:scenario <name>` builds (#2686):
// each one a state a walk once built by hand through the UI. Every write
// goes through the BFF or the Auth emulator (seedThroughBff.ts), so the
// audit rows are the product's own. One does not, and says why:
// returning-postpartum-client's backdated Engagement start.
//
// A scenario on its own solo Practice can run again on the same stack: its
// Owner's address carries a fresh suffix. A scenario on Rooted Birth
// Collective changes the seeded Practice, so it runs once per dev:full
// start.
import type { APIRequestContext } from '@playwright/test';
import { sessionCookieFrom, signIn } from '../e2e/auth';
import { bffUrl } from '../e2e/bffUrl';
import { enrollSecondFactor } from '../e2e/mfa';
import { API_URL, DEV_SERVER_ORIGIN } from '../e2e/ports';
import {
	backdateEngagementStart,
	keptVisitIdsOf,
	MAILBOX_URL,
	readStaffInviteToken,
	seedClaimsBillingFacts,
	seedKeptVisit,
	seedPurchasedCredits,
	seedSignedHourlyContract,
	simulatedPracticeDateAfter
} from '../e2e/stack';
import { connectStripeAccount } from '../e2e/stripeAccount';
import { seedIssuedSuperbill } from '../e2e/superbill';
import { CAMILLE, CAMILLE_LISTED_NAME, daysBetween, DEMO_ACCOUNTS, PRACTICE_NAME, seedDemoPractice } from './demo-practice';
import {
	addClient,
	ClientAlreadyHeld,
	contractFor,
	dayAfter,
	DEMO_PASSWORD,
	demoAddress,
	instantAfter,
	invitePortal,
	portalSessionFor,
	SEED_DOMAIN,
	send,
	signInWithPassword,
	signUpPractice,
	startAndSavePlan,
	startWork,
	type FoundedPractice,
	type NamedClient,
	type NamedEngagement,
	type PracticeSession,
	type Session
} from './seedThroughBff';
import { fillSoloPractice } from './soloPractice';

/**
One account a walk signs in with.
*/
export interface ScenarioAccount {
	role: string;
	name: string;
	email: string;
	// Undefined for a Client, who signs in by a link from the mailbox, and
	// for someone who has only an Invitation so far.
	password?: string;
}

/**
What a scenario built: where the walk signs in and starts, and who with.
*/
export interface ScenarioResult {
	signInUrl: string;
	startUrl: string;
	practiceId: string;
	accounts: ScenarioAccount[];
	// The Owner's session, for a walk that drops it into a browser rather
	// than signing in.
	ownerCookie: string;
	// Set when a password alone does not sign the Owner in.
	signInNote?: string;
	// The one in an Invitation's link, where the scenario leaves one to accept.
	inviteToken?: string;
}

export interface Scenario {
	builds: string;
	flags?: Record<string, string>;
	run: (request: APIRequestContext, flags: ReadonlySet<string>) => Promise<ScenarioResult>;
}

const STAFF_SIGN_IN = `${DEV_SERVER_ORIGIN}/login`;
const PORTAL_SIGN_IN = `${DEV_SERVER_ORIGIN}/portal/login`;
const MAILBOX = `${MAILBOX_URL}/`;
const BIRTH_RATE_CENTS = 180_000;

function practiceUrl(practiceId: string): string {
	return `${DEV_SERVER_ORIGIN}/practices/${practiceId}`;
}

function cookieValue(session: Session): string {
	return session.Cookie.replace('__session=', '');
}

function suffix(): string {
	return Math.random().toString(36).slice(2, 8);
}

// Maya Okonkwo's solo Practice, signed up fresh: she is Owner, Admin and
// Doula at once.
async function signUpMaya(request: APIRequestContext): Promise<FoundedPractice & { account: ScenarioAccount }> {
	const email = `maya.okonkwo.${suffix()}@${SEED_DOMAIN}`;
	const practice = await signUpPractice(request, {
		email,
		practiceName: 'Okonkwo Birth Support',
		givenName: 'Maya',
		familyName: 'Okonkwo',
		workState: 'NY'
	});
	return { ...practice, account: { role: 'Owner, Admin and Doula', name: 'Maya Okonkwo', email, password: DEMO_PASSWORD } };
}

async function setBirthRate(request: APIRequestContext, practice: PracticeSession): Promise<void> {
	await send(request, 'PUT /api/practices/{practiceId}/rates/{kind}', { practiceId: practice.practiceId, kind: 'birth' }, practice.owner, { amountCents: BIRTH_RATE_CENTS });
}

// Stripe refuses a website on example.com as "Not a valid URL", so the
// address is a plausible one (connect-onboarding.md).
async function declareWebsite(request: APIRequestContext, practice: PracticeSession): Promise<void> {
	await send(request, 'PUT /api/practices/{practiceId}/website', { practiceId: practice.practiceId }, practice.owner, {
		mode: 'own',
		ownUrl: 'https://okonkwobirthsupport.com',
		serviceDescription: '',
		cancellationPolicy: ''
	});
}

async function scheduleVisit(
	request: APIRequestContext,
	practice: PracticeSession,
	engagement: NamedEngagement,
	staffId: string,
	scheduledAt: string
): Promise<void> {
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/visits', { practiceId: practice.practiceId, engagementId: engagement.engagementId }, practice.owner, {
		staffId,
		scheduledAt
	});
}

async function message(request: APIRequestContext, practice: PracticeSession, engagement: NamedEngagement, body: string): Promise<void> {
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/messages', { practiceId: practice.practiceId, engagementId: engagement.engagementId }, practice.owner, {
		body
	});
}

async function recordOutcome(
	request: APIRequestContext,
	practiceId: string,
	engagementId: string,
	headers: Record<string, string>,
	birthOutcome: 'live_birth' | 'loss',
	pregnancyEndedOn: string
): Promise<void> {
	await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/birth-outcome', { practiceId, engagementId }, headers, {
		birthOutcome,
		pregnancyEndedOn
	});
}

function clientAccount(engagement: NamedEngagement): ScenarioAccount {
	return {
		role: 'Client',
		name: `${engagement.client.givenName} ${engagement.client.familyName}`,
		email: engagement.email
	};
}

// Three of the starter Birth Plan's questions answered, by the template's
// own labels (api/internal/staffauth/signup.go).
const THREE_BIRTH_PLAN_ANSWERS = {
	'Planned birth location': 'Hospital',
	'Preferences for atmosphere (music, lighting, etc.)': 'Lights low and my own playlist on quietly.',
	'Preferred pain relief': 'Open to options in the moment'
};

// solo-birth-doula.md's stage 7 and connect-onboarding.md: a solo Practice
// that answered the website question with its own site and has not
// connected Stripe, so Getting paid shows Connect Stripe. Nadia Haddad has
// signed her Contract, so an Invoice can be raised once Stripe is on.
async function connectReady(request: APIRequestContext, flags: ReadonlySet<string>): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const maya = await signUpMaya(request);
	await setBirthRate(request, maya);
	await declareWebsite(request, maya);
	const accounts = [maya.account];
	if (!flags.has('--no-client')) {
		const nadia = await addClient(
			request,
			maya,
			today,
			{ givenName: 'Nadia', familyName: 'Haddad', kind: 'birth', dueInDays: 100 },
			{ doulaStaffId: maya.staffId }
		);
		await contractFor(request, maya, today, nadia, await portalSessionFor(request, maya, nadia));
		accounts.push(clientAccount(nadia));
	}
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: `${practiceUrl(maya.practiceId)}/settings/payments`,
		practiceId: maya.practiceId,
		accounts,
		ownerCookie: cookieValue(maya.owner)
	};
}

// evaluator-doula.md's walk 2 and solo-birth-doula.md's Practice B: a
// Practice a signup made minutes before, its email verified, with
// nothing in it yet.
async function freshPractice(request: APIRequestContext): Promise<ScenarioResult> {
	const maya = await signUpMaya(request);
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: practiceUrl(maya.practiceId),
		practiceId: maya.practiceId,
		accounts: [maya.account],
		ownerCookie: cookieValue(maya.owner)
	};
}

// first-time-client.md: Hannah Sorensen at Maya's Practice, birth work
// with Maya as her Doula, invited to the portal but not signed in yet, and
// a Birth Plan saved three times: three answers, one changed, then a save
// that changed nothing.
async function firstTimeClient(request: APIRequestContext): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const maya = await signUpMaya(request);
	const hannah = await addClient(
		request,
		maya,
		today,
		{ givenName: 'Hannah', familyName: 'Sorensen', kind: 'birth', dueInDays: 128 },
		{ doulaStaffId: maya.staffId }
	);
	await invitePortal(request, maya, hannah);
	await startAndSavePlan(request, maya, hannah, 'birth_plan', maya.owner, THREE_BIRTH_PLAN_ANSWERS, [
		{ 'Preferred pain relief': 'Unmedicated' },
		{}
	]);
	return {
		signInUrl: PORTAL_SIGN_IN,
		startUrl: MAILBOX,
		practiceId: maya.practiceId,
		accounts: [clientAccount(hannah), maya.account],
		ownerCookie: cookieValue(maya.owner)
	};
}

// Nadia's two Visits already held and her next one, in days from today and
// the hour UTC.
const NADIA_VISITS: readonly (readonly [number, number])[] = [
	[-26, 15],
	[-12, 16],
	[11, 15]
];

// loss-client.md: Nadia Haddad at Maya's Practice, before her loss: a
// signed Contract, a Birth Plan, two past Visits and one booked, and a
// message from Maya. Rana Saleh has a loss recorded and no Birth Plan.
// --after-loss goes on to the state after walk 1: the loss recorded, a
// condolence message, and the Contract voided.
async function lossClient(request: APIRequestContext, flags: ReadonlySet<string>): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const maya = await signUpMaya(request);
	await setBirthRate(request, maya);
	const nadia = await addClient(
		request,
		maya,
		today,
		{ givenName: 'Nadia', familyName: 'Haddad', kind: 'birth', dueInDays: 104 },
		{ doulaStaffId: maya.staffId }
	);
	await contractFor(request, maya, today, nadia, await portalSessionFor(request, maya, nadia));
	await startAndSavePlan(request, maya, nadia, 'birth_plan', maya.owner, THREE_BIRTH_PLAN_ANSWERS);
	for (const [days, hour] of NADIA_VISITS) {
		await scheduleVisit(request, maya, nadia, maya.staffId, instantAfter(today, days, hour));
	}
	await message(request, maya, nadia, 'Hi Nadia, I have your next visit in the calendar. Message me here any time.');

	const rana = await addClient(
		request,
		maya,
		today,
		{ givenName: 'Rana', familyName: 'Saleh', kind: 'birth', dueInDays: 90 },
		{ doulaStaffId: maya.staffId }
	);
	await scheduleVisit(request, maya, rana, maya.staffId, instantAfter(today, -9, 15));
	await recordOutcome(request, maya.practiceId, rana.engagementId, maya.owner, 'loss', dayAfter(today, -4));

	if (flags.has('--after-loss')) {
		await recordOutcome(request, maya.practiceId, nadia.engagementId, maya.owner, 'loss', dayAfter(today, -7));
		await message(request, maya, nadia, 'Nadia, I am so sorry. I am here whenever you want to talk.');
		await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void', { practiceId: maya.practiceId, engagementId: nadia.engagementId }, maya.owner);
	}
	return {
		signInUrl: PORTAL_SIGN_IN,
		startUrl: PORTAL_SIGN_IN,
		practiceId: maya.practiceId,
		accounts: [clientAccount(nadia), maya.account],
		ownerCookie: cookieValue(maya.owner)
	};
}

const RENATA = demoAddress('Renata', 'Alvarez');
const PRIYA = demoAddress('Priya', 'Raman');
const LENA = demoAddress('Lena', 'Vasquez');
const DEE = demoAddress('Dee', 'Whitlock');
const JOSS = demoAddress('Joss', 'Adeyemi');
const MARISOL = demoAddress('Marisol', 'Terrazas');
const ADITI = demoAddress('Aditi', 'Sundaram');
// Rooted's birth rate is $1,500, so this leaves the $1,200 card 2 names.
const ADA_DEPOSIT_CENTS = 30_000;

async function sessionFor(request: APIRequestContext, email: string): Promise<Session> {
	const idToken = await signInWithPassword(request, email);
	if (idToken === undefined) {
		throw new Error(`seed: ${email} has no account on this stack`);
	}
	return signIn(request, API_URL, idToken);
}

// Rooted Birth Collective, seeded now or found, with Renata's session.
async function rooted(request: APIRequestContext): Promise<PracticeSession> {
	const { practiceId } = await seedDemoPractice(request);
	return { practiceId, owner: await sessionFor(request, RENATA) };
}

function rootedAccount(email: string): ScenarioAccount {
	const account = DEMO_ACCOUNTS.find((candidate) => candidate.email === email);
	return { role: account?.role ?? 'Staff', name: account?.name ?? email, email, password: DEMO_PASSWORD };
}

interface ClientListItem {
	clientId: string;
	name: string;
	openEngagements?: { engagementId: string; kind: string }[];
}

// Every Client on the Practice's list, page by page.
async function listClients(request: APIRequestContext, practice: PracticeSession): Promise<ClientListItem[]> {
	const clients: ClientListItem[] = [];
	let cursor = '';
	for (;;) {
		const page = await send(
			request,
			'POST /api/practices/{practiceId}/clients/list',
			{ practiceId: practice.practiceId },
			practice.owner,
			{ cursor }
		);
		clients.push(...page.items);
		if (!page.hasMore || page.nextCursor === undefined) return clients;
		cursor = page.nextCursor;
	}
}

// A pending Staff Invitation at Rooted, which the walk accepts from the
// mailbox: employed-doula.md's and non-doula-admin.md's stage 1.
function invitedStaff(slug: string, name: string, roles: string[]): Scenario['run'] {
	return async (request) => {
		const renata = await rooted(request);
		const email = `${slug}.${suffix()}@${SEED_DOMAIN}`;
		await send(request, 'POST /api/practices/{practiceId}/staff/invitations', { practiceId: renata.practiceId }, renata.owner, {
			email,
			roles,
			employmentType: 'employee'
		});
		return {
			signInUrl: STAFF_SIGN_IN,
			startUrl: MAILBOX,
			practiceId: renata.practiceId,
			accounts: [{ role: `Invited: ${roles.join(', ')}, Employee`, name, email }, rootedAccount(RENATA)],
			ownerCookie: cookieValue(renata.owner)
		};
	};
}

// An Invitation at a Practice of its own, so Help can show the screen that
// accepts it and the demo Practice's Staff list stays as it was.
async function invitedDoula(request: APIRequestContext): Promise<ScenarioResult> {
	const ownerEmail = `renata.alvarez.${suffix()}@${SEED_DOMAIN}`;
	const practice = await signUpPractice(request, {
		email: ownerEmail,
		practiceName: PRACTICE_NAME,
		givenName: 'Renata',
		familyName: 'Alvarez',
		workState: 'NY'
	});
	const email = `noor.haidari.${suffix()}@${SEED_DOMAIN}`;
	const { invitationId } = await send(request, 'POST /api/practices/{practiceId}/staff/invitations', { practiceId: practice.practiceId }, practice.owner, {
		email,
		roles: ['doula'],
		employmentType: 'employee'
	});
	const inviteToken = await readStaffInviteToken(request, invitationId);
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: `${DEV_SERVER_ORIGIN}/accept-invite#token=${inviteToken}`,
		practiceId: practice.practiceId,
		accounts: [
			{ role: 'Invited: Doula, Employee', name: 'Noor Haidari', email },
			{ role: 'Owner, Admin and Doula', name: 'Renata Alvarez', email: ownerEmail, password: DEMO_PASSWORD }
		],
		ownerCookie: cookieValue(practice.owner),
		inviteToken
	};
}

// The fee Lena accepted on the seed's Offer, found the way Renata finds it:
// on the Engagement it belongs to.
async function lenasFee(request: APIRequestContext, renata: PracticeSession): Promise<{ engagementId: string; attachmentId: string }> {
	const clients = await listClients(request, renata);
	const engagementIds = clients.flatMap((client) => client.openEngagements ?? []).map(({ engagementId }) => engagementId);
	for (const engagementId of engagementIds) {
		const { items } = await send(
			request,
			'GET /api/practices/{practiceId}/engagements/{engagementId}/doula-fees',
			{ practiceId: renata.practiceId, engagementId },
			renata.owner
		);
		const fee = items.find((item) => item.doulaName === 'Lena Vasquez' && item.paid === undefined);
		if (fee) return { engagementId, attachmentId: fee.attachmentId };
	}
	throw new Error('seed: Rooted holds no unpaid fee for Lena Vasquez');
}

// contractor-doula.md: Ridgeline Doulas, a second agency, has invited Lena
// Vasquez as a contractor Doula, and she accepts from the mailbox. At
// Rooted, Adaeze Nwosu's birth has no Doula yet and three Birth Plan
// answers, ready for an Offer, and Renata has recorded paying Lena's fee
// on the work Lena already holds there.
async function contractorSecondPractice(request: APIRequestContext): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const renata = await rooted(request);

	const ridgelineEmail = `ridgeline.owner.${suffix()}@${SEED_DOMAIN}`;
	const ridgeline = await signUpPractice(request, {
		email: ridgelineEmail,
		practiceName: 'Ridgeline Doulas',
		givenName: 'Beth',
		familyName: 'Alvarado',
		workState: 'NY'
	});
	await send(request, 'POST /api/practices/{practiceId}/staff/invitations', { practiceId: ridgeline.practiceId }, ridgeline.owner, {
		email: LENA,
		roles: ['doula'],
		employmentType: 'contractor'
	});

	seedPurchasedCredits(renata.practiceId, 1);
	const adaeze = await addClient(request, renata, today, { givenName: 'Adaeze', familyName: 'Nwosu', kind: 'birth', dueInDays: 99 });
	await startAndSavePlan(request, renata, adaeze, 'birth_plan', renata.owner, THREE_BIRTH_PLAN_ANSWERS);

	const fee = await lenasFee(request, renata);
	await send(
		request,
		'POST /api/practices/{practiceId}/engagements/{engagementId}/doula-fees/{attachmentId}/payments',
		{ practiceId: renata.practiceId, engagementId: fee.engagementId, attachmentId: fee.attachmentId },
		renata.owner,
		{ method: 'bank_transfer', paidOn: today }
	);
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: MAILBOX,
		practiceId: renata.practiceId,
		accounts: [
			rootedAccount(LENA),
			rootedAccount(RENATA),
			{ role: 'Ridgeline Doulas Owner', name: 'Beth Alvarado', email: ridgelineEmail, password: DEMO_PASSWORD }
		],
		ownerCookie: cookieValue(renata.owner)
	};
}

// returning-postpartum-client.md: Camille Boyd's seeded birth Engagement
// ended -- a live birth recorded and care marked complete, with its booked
// Visit left on -- and started months ago. A second "Camille Boyd" with the
// same address, a different person, has birth work changed to postpartum,
// a Birth Plan started, a Draft Contract and a portal invitation.
//
// The one write here that is not the product's: the first Engagement's
// start, moved back by SQL (stack.ts's backdateEngagementStart). The clock
// cannot move, and without it both Engagements read as started today.
async function returningPostpartumClient(request: APIRequestContext): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const renata = await rooted(request);
	const priya = await sessionFor(request, PRIYA);
	const { members } = await send(
		request,
		'GET /api/practices/{practiceId}/staff',
		{ practiceId: renata.practiceId },
		renata.owner
	);
	const priyaStaffId = members.find((member) => member.email === PRIYA)?.staffId;
	if (priyaStaffId === undefined) throw new Error('seed: Rooted has no Priya Raman');

	const clients = await listClients(request, renata);
	const first = clients.find((client) => client.name === CAMILLE_LISTED_NAME)?.openEngagements?.[0];
	if (!first) throw new Error(`seed: Rooted has no ${CAMILLE_LISTED_NAME} with open work`);
	await recordOutcome(request, renata.practiceId, first.engagementId, priya, 'live_birth', dayAfter(today, -8));
	await send(request, 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/status', { practiceId: renata.practiceId, engagementId: first.engagementId }, priya, {
		status: 'completed',
		endingReason: 'care_complete'
	});
	backdateEngagementStart(first.engagementId, 250);

	seedPurchasedCredits(renata.practiceId, 1);
	const second = await addClient(
		request,
		renata,
		today,
		{ givenName: CAMILLE.givenName, familyName: CAMILLE.familyName, kind: 'birth', dueInDays: 74 },
		{ doulaStaffId: priyaStaffId, override: true }
	);
	await startAndSavePlan(request, renata, second, 'birth_plan', renata.owner, { 'Planned birth location': 'Home' });
	await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/kind', { practiceId: renata.practiceId, engagementId: second.engagementId }, renata.owner, {
		kind: 'postpartum'
	});
	const postpartum = { ...second, client: { ...second.client, kind: 'postpartum' as const } };
	await contractFor(request, renata, today, postpartum, undefined, { send: false });
	await invitePortal(request, renata, second);
	return {
		signInUrl: PORTAL_SIGN_IN,
		startUrl: PORTAL_SIGN_IN,
		practiceId: renata.practiceId,
		accounts: [clientAccount(second), rootedAccount(PRIYA), rootedAccount(RENATA)],
		ownerCookie: cookieValue(renata.owner)
	};
}

// The On call screen at the load #3669 promised it: Rooted's fourteen Doulas
// with thirty births in the thirty days (the demo's own six and twenty-four
// more, spread across every Doula who works births), three of them with a
// day away, one of those with a backup, and two with nobody yet.
const BUSY_GIVEN = [
	'Odalys', 'Wren', 'Thandi', 'Soledad', 'Mireille', 'Ximena', 'Delphine', 'Ingrid', 'Noor', 'Calla', 'Esperanza', 'Briar',
	'Anneliese', 'Marisela', 'Tamar', 'Ottilie', 'Yasmin', 'Greta', 'Lourdes', 'Philippa', 'Rosalind', 'Saoirse', 'Tallulah', 'Ysolde'
];
const BUSY_FAMILY = [
	'Abernathy', 'Baptiste', 'Cardenas', 'Dunleavy', 'Echeverria', 'Fairbanks', 'Gallagher', 'Haverford', 'Ibarra', 'Jankowski', 'Kowalczyk',
	'Lindqvist', 'Montgomery-Ellis', 'Nakamura', 'Oyelaran', 'Prendergast', 'Quintanilla', 'Rutherford', 'Sandoval', 'Thibodeaux', 'Underhill',
	'Vanterpool', 'Whitcombe', 'Zabrowski'
];

// The Engagement of a Client an earlier run that stopped part way may have
// left, with or without work, or of a new one.
async function addOrResumeClient(
	request: APIRequestContext,
	practice: PracticeSession,
	today: string,
	client: NamedClient,
	doulaStaffId: string | undefined
): Promise<string> {
	try {
		const added = await addClient(request, practice, today, client, { doulaStaffId });
		return added.engagementId;
	} catch (error) {
		if (!(error instanceof ClientAlreadyHeld)) throw error;
		const match = defined(error.matches[0]);
		return match.engagements[0]?.engagementId ?? (await startWork(request, practice, today, match.id, client, doulaStaffId));
	}
}

async function onCallBusy(request: APIRequestContext): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const renata = await rooted(request);
	seedPurchasedCredits(renata.practiceId, BUSY_GIVEN.length);
	const { members } = await send(
		request,
		'GET /api/practices/{practiceId}/staff',
		{ practiceId: renata.practiceId },
		renata.owner
	);
	const doulas = members.filter((member) => member.roles.includes('doula') && member.employmentType === 'employee');
	const engagementIds: string[] = [];
	for (const [index, given] of BUSY_GIVEN.entries()) {
		const isUnstaffed = index === 5 || index === 17;
		const client = {
			givenName: given,
			familyName: defined(BUSY_FAMILY[index]),
			kind: 'birth' as const,
			dueInDays: -12 + Math.round(index * 2.4)
		};
		engagementIds.push(await addOrResumeClient(request, renata, today, client, isUnstaffed ? undefined : defined(doulas[index % doulas.length]).staffId));
	}
	const away = async (index: number, fromDay: number, toDay: number, covering?: number) => {
		const doula = defined(doulas[index % doulas.length]);
		const engagement = { practiceId: renata.practiceId, engagementId: defined(engagementIds[index]) };
		if (covering !== undefined) {
			await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}', { ...engagement, staffId: defined(doulas[covering % doulas.length]).staffId }, renata.owner);
		}
		await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/coverage-gaps', engagement, renata.owner, {
			staffId: doula.staffId,
			startsAt: instantAfter(today, fromDay, 14),
			endsAt: instantAfter(today, toDay, 14),
			reason: 'Away',
			...(covering !== undefined && { coveringStaffId: defined(doulas[covering % doulas.length]).staffId })
		});
	};
	await away(2, 4, 6);
	await away(9, 10, 13, 3);
	await away(14, 6, 8);
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: `${practiceUrl(renata.practiceId)}/on-call`,
		practiceId: renata.practiceId,
		accounts: [rootedAccount(RENATA), rootedAccount(PRIYA), rootedAccount(LENA)],
		ownerCookie: cookieValue(renata.owner)
	};
}

const SOLO_BIRTHS = [
	{ given: 'Marguerite', family: 'Ashworth', dueInDays: -8 },
	{ given: 'Philomena', family: 'Okafor-Reyes', dueInDays: 4 },
	{ given: 'Tallulah', family: 'Brightwater', dueInDays: 13 },
	{ given: 'Ines', family: 'Calderon', dueInDays: 22 },
	{ given: 'Wilhelmina', family: 'Featherstonehaugh', dueInDays: 41 }
];

// Maya's solo Practice with five births around today, one day away with no
// backup: the One Doula state of the On call screen. "Find a backup".
async function onCallOneDoula(request: APIRequestContext): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const maya = await signUpMaya(request);
	seedPurchasedCredits(maya.practiceId, SOLO_BIRTHS.length);
	await setBirthRate(request, maya);
	const engagements: NamedEngagement[] = [];
	for (const birth of SOLO_BIRTHS) {
		engagements.push(
			await addClient(
				request,
				maya,
				today,
				{ givenName: birth.given, familyName: birth.family, kind: 'birth', dueInDays: birth.dueInDays },
				{ doulaStaffId: maya.staffId }
			)
		);
	}
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/coverage-gaps', { practiceId: maya.practiceId, engagementId: defined(engagements[1]).engagementId }, maya.owner, {
		staffId: maya.staffId,
		startsAt: instantAfter(today, 9, 14),
		endsAt: instantAfter(today, 11, 14),
		reason: 'Away'
	});
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: `${practiceUrl(maya.practiceId)}/on-call`,
		practiceId: maya.practiceId,
		accounts: [maya.account],
		ownerCookie: cookieValue(maya.owner)
	};
}

// Maya's solo Practice with no birth for months: the only birth is due in
// two hundred days, so no day in the 92 the screen can show has one, and the
// empty range offers the link to it.
async function onCallQuiet(request: APIRequestContext): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const maya = await signUpMaya(request);
	await setBirthRate(request, maya);
	await addClient(
		request,
		maya,
		today,
		{ givenName: 'Testa', familyName: 'Moreau-Featherstonehaugh', kind: 'birth', dueInDays: 200 },
		{ doulaStaffId: maya.staffId }
	);
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: `${practiceUrl(maya.practiceId)}/on-call`,
		practiceId: maya.practiceId,
		accounts: [maya.account],
		ownerCookie: cookieValue(maya.owner)
	};
}

// Rooted with the states no seed reaches: Zainab Okafor, a Medicaid Client
// whose Doula (Renata) can bill, with four kept Visits, two of them on a
// drafted Claim, two still claimable, and a booked one that cannot be yet; a
// Client with a Contract sent and not signed, who can open the portal; two
// births due around today with no Doula, so Tonight shows two "Nobody"
// cards; and Ines Carraway, whose postpartum hours are sold by the hour, with
// one Visit to bill, one past Visit with no length, and an issued Superbill
// (#4559). Runs once per dev:full start.
async function unseenScreens(request: APIRequestContext): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const renata = await rooted(request);
	seedPurchasedCredits(renata.practiceId, 5);
	const { members } = await send(
		request,
		'GET /api/practices/{practiceId}/staff',
		{ practiceId: renata.practiceId },
		renata.owner
	);
	const renataStaffId = members.find((member) => member.email === RENATA)?.staffId;
	if (renataStaffId === undefined) throw new Error('seed: Rooted has no Renata Alvarez');

	const zainab = await addClient(
		request,
		renata,
		today,
		{ givenName: 'Zainab', familyName: 'Okafor', kind: 'birth', dueInDays: 60 },
		{ doulaStaffId: renataStaffId }
	);
	seedClaimsBillingFacts(renata.practiceId, renataStaffId, zainab.clientId);
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/payer-periods', { practiceId: renata.practiceId, engagementId: zainab.engagementId }, renata.owner, {
		kind: 'medicaid_ffs',
		jurisdiction: 'NY',
		plan: '',
		memberId: 'AB12345C',
		sex: 'F',
		effectiveFrom: dayAfter(today, -60)
	});
	for (const [daysAgo, minutes] of [
		[24, 90],
		[17, 60],
		[10, 45],
		[3, 120]
	] as const) {
		seedKeptVisit(zainab.engagementId, renataStaffId, daysAgo, minutes);
	}
	await scheduleVisit(request, renata, zainab, renataStaffId, instantAfter(today, 6, 15));
	const kept = keptVisitIdsOf(zainab.engagementId);
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims', { practiceId: renata.practiceId, engagementId: zainab.engagementId }, renata.owner, {
		visitIds: kept.slice(-2)
	});

	const unsigned = await addClient(
		request,
		renata,
		today,
		{ givenName: 'Philippa', familyName: 'Montgomery-Whitcombe', kind: 'birth', dueInDays: 75 },
		{ doulaStaffId: renataStaffId }
	);
	await invitePortal(request, renata, unsigned);
	await contractFor(request, renata, today, unsigned, undefined);

	for (const [given, family, dueInDays] of [
		['Odalys', 'Fairweather-Reyes', -2],
		['Calla', 'Baptiste-Nakamura', 4]
	] as const) {
		await addClient(request, renata, today, { givenName: given, familyName: family, kind: 'birth', dueInDays });
	}

	const ines = await addClient(request, renata, today, { givenName: 'Ines', familyName: 'Carraway', kind: 'postpartum' }, { doulaStaffId: renataStaffId });
	await invitePortal(request, renata, ines);
	seedSignedHourlyContract(ines.engagementId);
	seedKeptVisit(ines.engagementId, renataStaffId, 8, 180);
	await scheduleVisit(request, renata, ines, renataStaffId, instantAfter(today, -5, 15));
	await seedIssuedSuperbill(request, { practiceId: renata.practiceId, engagementId: ines.engagementId, staffHeaders: renata.owner }, 'INV-HOURS');
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: practiceUrl(renata.practiceId),
		practiceId: renata.practiceId,
		accounts: [rootedAccount(RENATA), clientAccount(unsigned), clientAccount(zainab), clientAccount(ines)],
		ownerCookie: cookieValue(renata.owner)
	};
}

const LONG_REQUEST_NOTE =
	'We would love to meet before the baby comes: to go over the birth plan again, talk through the hospital bag, and decide who will be in the room. ' +
	'My mother flies in on the 22nd and my sister the week after, and neither has met you. Any morning works best, but an evening is fine if that is all there is. ' +
	'Please call my partner first if I do not pick up.\nThank you so much for everything you have done for us so far, it has meant a great deal to both of us.';

interface RequestAsked {
	given: string;
	family: string;
	dueInDays: number;
	dayOffsets: number[] | 'all';
	timesOfDay: ('morning' | 'afternoon' | 'evening')[];
	note: string;
}

const RUN_OF_FOURTEEN = Array.from({ length: 14 }, (_, offset) => offset);

const REQUESTS_ASKED: RequestAsked[] = [
	{ given: 'Oluwaseun', family: 'Adeyemi-Featherstonehaugh', dueInDays: 30, dayOffsets: 'all', timesOfDay: ['morning', 'evening'], note: LONG_REQUEST_NOTE },
	{ given: 'Ruth', family: 'Ng', dueInDays: 20, dayOffsets: [2], timesOfDay: [], note: '' },
	{ given: 'Marisol', family: 'Quintanilla', dueInDays: 41, dayOffsets: [2, 3, 5], timesOfDay: ['afternoon'], note: 'Could we go over the birth plan again?' },
	{ given: 'Brigid', family: 'Haverford', dueInDays: 12, dayOffsets: [8, 9, 10, 11, 13], timesOfDay: ['morning', 'afternoon', 'evening'], note: 'After work only.' },
	{ given: 'Tamar', family: 'Adebayo-Lindgren', dueInDays: 55, dayOffsets: [0, 1], timesOfDay: ['evening'], note: 'x'.repeat(200) }
];

async function askForVisits(
	request: APIRequestContext,
	practice: PracticeSession,
	today: string,
	asked: RequestAsked[],
	doulaFor: (index: number) => string | undefined
): Promise<NamedEngagement[]> {
	const engagements: NamedEngagement[] = [];
	for (const [index, ask] of asked.entries()) {
		const engagement = await addClient(
			request,
			practice,
			today,
			{ givenName: ask.given, familyName: ask.family, kind: 'birth', dueInDays: ask.dueInDays },
			{ doulaStaffId: doulaFor(index) }
		);
		engagements.push(engagement);
		const portal = await portalSessionFor(request, practice, engagement);
		const { askableDays } = await send(request, 'GET /api/portal/engagements/{engagementId}/visit-request', { engagementId: engagement.engagementId }, portal);
		const offsets = ask.dayOffsets === 'all' ? RUN_OF_FOURTEEN : ask.dayOffsets;
		await send(request, 'POST /api/portal/engagements/{engagementId}/visit-request', { engagementId: engagement.engagementId }, portal, {
			days: offsets.map((offset) => askableDays[offset]),
			timesOfDay: ask.timesOfDay,
			note: ask.note
		});
	}
	return engagements;
}

// Maya's solo Practice with five Clients each waiting on a Visit request, one
// the whole 14 days with a long note, and two real Visits: the Schedule and
// the Overview with one Doula.
async function visitRequestsOneDoula(request: APIRequestContext): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const maya = await signUpMaya(request);
	seedPurchasedCredits(maya.practiceId, REQUESTS_ASKED.length + 2);
	await setBirthRate(request, maya);
	const engagements = await askForVisits(request, maya, today, REQUESTS_ASKED, () => maya.staffId);
	for (const [index, engagement] of engagements.slice(1, 3).entries()) {
		await scheduleVisit(request, maya, engagement, maya.staffId, instantAfter(today, 3 + index, 15));
	}
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: `${practiceUrl(maya.practiceId)}/schedule`,
		practiceId: maya.practiceId,
		accounts: [maya.account],
		ownerCookie: cookieValue(maya.owner)
	};
}

// Rooted with the same five requests across its Doulas: the Schedule and the
// Overview with several Doulas, where each card names who is on the care.
async function visitRequestsManyDoulas(request: APIRequestContext): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const renata = await rooted(request);
	seedPurchasedCredits(renata.practiceId, REQUESTS_ASKED.length);
	const { members } = await send(
		request,
		'GET /api/practices/{practiceId}/staff',
		{ practiceId: renata.practiceId },
		renata.owner
	);
	const doulas = members.filter((member) => member.roles.includes('doula') && member.employmentType === 'employee');
	await askForVisits(request, renata, today, REQUESTS_ASKED, (index) => defined(doulas[index % doulas.length]).staffId);
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: `${practiceUrl(renata.practiceId)}/schedule`,
		practiceId: renata.practiceId,
		accounts: [rootedAccount(RENATA)],
		ownerCookie: cookieValue(renata.owner)
	};
}

function soloResult(maya: FoundedPractice & { account: ScenarioAccount }, screen = ''): ScenarioResult {
	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: `${practiceUrl(maya.practiceId)}${screen}`,
		practiceId: maya.practiceId,
		accounts: [maya.account],
		ownerCookie: cookieValue(maya.owner)
	};
}

// Maya's solo Practice at work (soloPractice.ts).
async function soloPractice(request: APIRequestContext): Promise<ScenarioResult> {
	const maya = await signUpMaya(request);
	await fillSoloPractice(request, maya, simulatedPracticeDateAfter(0));
	return soloResult(maya);
}

// The same Practice, and Maya has turned on two-factor authentication. The
// Auth emulator knows no authenticator app, so the factor behind it is a
// phone's, which the sign-in screen cannot ask for: the session is the way in.
async function twoFactorOwner(request: APIRequestContext): Promise<ScenarioResult> {
	const maya = await signUpMaya(request);
	await fillSoloPractice(request, maya, simulatedPracticeDateAfter(0));
	const idToken = await enrollSecondFactor(request, defined(await signInWithPassword(request, maya.account.email)));
	const enrolled = await request.post(bffUrl('POST /api/staff/mfa', {}), { headers: { Authorization: `Bearer ${idToken}` } });
	const owner = sessionCookieFrom(enrolled, 'finishing two-factor enrollment');
	return {
		...soloResult({ ...maya, owner }),
		signInNote: 'a password alone does not sign in here. Set a cookie named __session to the ownerCookie in the credentials file.'
	};
}

// The same Practice, connected to Stripe: its open Invoices are for Clients
// to pay by card. No call reaches Stripe (stripeAccount.ts).
async function cardPayments(request: APIRequestContext): Promise<ScenarioResult> {
	const maya = await signUpMaya(request);
	await fillSoloPractice(request, maya, simulatedPracticeDateAfter(0), async () => {
		await declareWebsite(request, maya);
		await connectStripeAccount(request, maya.practiceId);
		await send(request, 'PUT /api/practices/{practiceId}/payments/billing-mode', { practiceId: maya.practiceId }, maya.owner, { billingMode: 'stripe' });
	});
	return soloResult(maya, '/settings/payments');
}

// The first 15 February at least three weeks after `today`, so the birth
// card 5 offers is "in February" whenever the sessions run.
function nextFebruary(today: string): string {
	const year = Number(today.slice(0, 4));
	return [year, year + 1].map((each) => `${each}-02-15`).find((day) => day >= dayAfter(today, 21))!;
}

// docs/research/usability-sessions.md (#1729): Rooted with the records its
// five task cards name, dated to the day it runs. Each card's records are its
// own, so one session leaves the next one's as they were. The Client names
// are the cards', and a card and this function change together.
async function usabilitySessions(request: APIRequestContext): Promise<ScenarioResult> {
	const today = simulatedPracticeDateAfter(0);
	const renata = await rooted(request);
	const { practiceId, owner } = renata;
	const { members } = await send(request, 'GET /api/practices/{practiceId}/staff', { practiceId }, owner);
	const staffIdOf = (email: string) => defined(members.find((member) => member.email === email), email).staffId;
	const birth = (givenName: string, familyName: string, dueInDays: number, doulaEmail?: string) =>
		addClient(request, renata, today, { givenName, familyName, kind: 'birth', dueInDays }, {
			doulaStaffId: doulaEmail === undefined ? undefined : staffIdOf(doulaEmail)
		});
	seedPurchasedCredits(practiceId, 6);

	// Card 1: Marisol is on both births, and Aditi is on Rosa's as well, so
	// Rosa's birth names one other Doula who can go.
	await birth('June', 'Ferris', 0, MARISOL);
	const rosa = await birth('Rosa', 'Lindqvist', 0, MARISOL);
	await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}', { practiceId, engagementId: rosa.engagementId, staffId: staffIdOf(ADITI) }, owner);

	// Card 2: a signed Contract with its deposit paid and $1,200 left.
	const ada = await birth('Ada', 'Walker', 45, JOSS);
	await contractFor(request, renata, today, ada, await portalSessionFor(request, renata, ada));
	const invoice = (terms: { amountCents?: number }) =>
		send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices', { practiceId, engagementId: ada.engagementId }, owner, { billingMode: 'by_hand', ...terms });
	const deposit = await invoice({ amountCents: ADA_DEPOSIT_CENTS });
	await send(request, 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments', { practiceId, invoiceId: deposit.id }, owner, {
		amountCents: ADA_DEPOSIT_CENTS,
		method: 'check',
		note: 'Deposit',
		paidOn: today
	});
	await invoice({});

	// Cards 3 and 4: one birth and one Birth Plan for each Doula.
	const maria = await birth('Maria', 'Esposito', 1, PRIYA);
	await startAndSavePlan(request, renata, maria, 'birth_plan', owner, {
		'Planned birth location': 'Hospital',
		'Who will be with you': 'My husband Paolo.',
		'What helps you when you are in pain': 'A warm shower, and someone pressing on my hips.',
		'Preferred pain relief': 'Epidural',
		'Anything else about pain relief': 'As soon as they will give it to me. Nitrous while I wait.',
		'Skin to skin': 'Yes',
		'Feeding plan': 'Both'
	});
	const nia = await birth('Nia', 'Thompson', 1, JOSS);
	await startAndSavePlan(request, renata, nia, 'birth_plan', owner, {
		'Planned birth location': 'Hospital',
		'Who will be with you': 'My sister Simone and my doula. Nobody else, and no students.',
		'What helps you when you are in pain': 'Quiet, and being told what is happening.',
		'Preferred pain relief': 'Unmedicated',
		'Skin to skin': 'Yes',
		'Feeding plan': 'Breast'
	});

	// Card 5: an Offer Lena has not answered.
	const february = nextFebruary(today);
	const grace = await birth('Grace', 'Okafor', daysBetween(today, february));
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/offers', { practiceId, engagementId: grace.engagementId }, owner, {
		staffId: staffIdOf(LENA),
		amountCents: 90_000,
		terms: 'The birth and two prenatal Visits, on call from 37 weeks until the baby is born.',
		clientFirstInitial: 'G',
		clientArea: 'South Wedge',
		dueDate: february,
		getsWork: 'first_yes'
	});

	return {
		signInUrl: STAFF_SIGN_IN,
		startUrl: practiceUrl(practiceId),
		practiceId,
		accounts: [
			{ ...rootedAccount(RENATA), role: 'Card 1, the Owner' },
			{ ...rootedAccount(DEE), role: 'Card 2, the Admin' },
			{ ...rootedAccount(PRIYA), role: 'Card 3, a Doula' },
			{ ...rootedAccount(JOSS), name: 'Joss Adeyemi', role: 'Card 4, a Doula' },
			{ ...rootedAccount(LENA), role: 'Card 5, the contractor Doula' }
		],
		ownerCookie: cookieValue(owner)
	};
}

export const SCENARIOS: Record<string, Scenario> = {
	'solo-practice': {
		builds:
			"Maya's solo Practice at work: five Clients, with Contracts signed, sent and not started, Invoices paid and open, and Visits behind and ahead. No Offers in the nav.",
		run: soloPractice
	},
	'two-factor-owner': {
		builds: 'The same solo Practice, with two-factor authentication on for Maya, so no screen asks to set it up.',
		run: twoFactorOwner
	},
	'card-payments': {
		builds: 'The same solo Practice connected to Stripe, so Clients can pay its open Invoices by card. Nothing calls Stripe.',
		run: cardPayments
	},
	'visit-requests-one-doula': {
		builds:
			"Maya's solo Practice with five Clients waiting on a Visit request (one the whole 14 days with a long note, a single day, a run with a gap) and two booked Visits: the Schedule and Overview with one Doula.",
		run: visitRequestsOneDoula
	},
	'visit-requests-many-doulas': {
		builds: 'Rooted Birth Collective with the same five Visit requests across its Doulas. Runs once per dev:full start.',
		run: visitRequestsManyDoulas
	},
	'unseen-screens': {
		builds:
			'Rooted with Zainab Okafor billing Medicaid (four kept Visits, two on a drafted Claim, two claimable, one booked), Philippa Montgomery-Whitcombe with a Contract sent and unsigned, two births due around today with no Doula, and Ines Carraway with hours to bill, a Visit with no length and an issued Superbill. Runs once per dev:full start.',
		run: unseenScreens
	},
	'connect-ready': {
		builds:
			'A fresh solo Practice (Maya Okonkwo, Owner, Admin and Doula) with its own website declared and Stripe not connected, so Getting paid shows Connect Stripe, and Nadia Haddad with a signed Contract.',
		flags: { '--no-client': 'leave Nadia out' },
		run: connectReady
	},
	'fresh-practice': {
		builds: 'A solo Practice a signup made just now, its email verified, with nothing in it.',
		run: freshPractice
	},
	'first-time-client': {
		builds:
			"Hannah Sorensen at Maya's solo Practice: birth work with Maya as Doula, a portal invitation in the mailbox, and a Birth Plan saved three times.",
		run: firstTimeClient
	},
	'loss-client': {
		builds:
			"Nadia Haddad at Maya's solo Practice before her loss: signed Contract, Birth Plan, two past Visits and one booked, a message; and Rana Saleh with a loss recorded and no Birth Plan.",
		flags: { '--after-loss': "go on to Nadia's loss recorded, a condolence message and her Contract voided" },
		run: lossClient
	},
	'doula-invited': {
		builds: 'Rooted Birth Collective with a pending Invitation for a new employed Doula, to accept from the mailbox.',
		run: invitedStaff('priya.rewalk', 'Priya Ramanathan', ['doula'])
	},
	'admin-invited': {
		builds: 'Rooted Birth Collective with a pending Invitation for a new employed Admin who is not a Doula, to accept from the mailbox.',
		run: invitedStaff('dee.rewalk', 'Dee Whitlock', ['admin'])
	},
	'contractor-second-practice': {
		builds:
			"Rooted, plus Ridgeline Doulas inviting Lena Vasquez as a contractor; at Rooted, Adaeze Nwosu's birth with no Doula and three Birth Plan answers, and Lena's seeded fee recorded as paid.",
		run: contractorSecondPractice
	},
	'returning-postpartum-client': {
		builds:
			"Rooted, with Camille Boyd's birth care complete and started months ago, and a second Camille Boyd (same address) with postpartum work, a started Birth Plan, a Draft Contract and a portal invitation.",
		run: returningPostpartumClient
	},
	'on-call-busy': {
		builds:
			'Rooted with thirty births in the next thirty days across its fourteen Doulas, three with a day away (one with a backup) and two with no Doula yet: the On call screen under real load. Runs once per dev:full start.',
		run: onCallBusy
	},
	'on-call-one-doula': {
		builds: "Maya's solo Practice with five births around today and one day away with no backup: the On call screen with one Doula.",
		run: onCallOneDoula
	},
	'on-call-quiet': {
		builds: "Maya's solo Practice whose only birth is due in two hundred days: the On call screen's empty range and its link to the next birth.",
		run: onCallQuiet
	},
	'usability-sessions': {
		builds:
			"Rooted with what the five task cards of docs/research/usability-sessions.md name, dated to the day it runs: June Ferris's and Rosa Lindqvist's births due today, Ada Walker's $1,200 balance, Maria Esposito's and Nia Thompson's Birth Plans, and Lena's Offer of Grace Okafor's birth. Runs once per dev:full start.",
		run: usabilitySessions
	},
	'new-doula-invited': {
		builds: 'A new Practice of its own with one pending Invitation, for an employed Doula with no account yet. The start address is its link.',
		run: invitedDoula
	}
};
