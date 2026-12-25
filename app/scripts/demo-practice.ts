// The local demo Practice (#1994): Rooted Birth Collective, seeded on every
// `bun run dev:full` start and by `bun run seed:demo`, with fixed sign-in
// accounts a person can use from the real `/login` form.
//
// It is the simulation's own World, not a second one: the roster is
// typicalAgency.ts's fifteen Rooted Staff (the World doc's cast), the
// anonymous book is world.ts's describeWorld tail, provisioned by
// provision.ts's provisionTail, and every Staff member joins through a real
// Invitation and acceptance. Each write goes through the BFF and the Auth
// emulator, the way the e2e helpers do, so the rows are what the product
// itself makes. One write cannot: an Invoice raised weeks ago, overdue or
// paid, because no endpoint raises an Invoice in the past (stack.ts's
// backdateInvoice says why).
//
// Two things the World leaves open, decided here for a demo:
//
// - Due dates are the World's, moved to start today. world.ts dates them
//   from the run's own day zero (2027-01-04); the demo moves that day to
//   the stack's current day, so the month-one births are inside an on-call
//   window now and the Schedule and On-call screens have something to show.
// - The book is two thirds of the World's tail, plus four named Clients for
//   Priya. Every approval spends a Credit, and the founding grant and the
//   signup bonus come to 48; the full tail would leave one.
//
// Local only. The BFF this talks to is the one e2e/stack.ts starts, against
// the Auth emulator and the sandbox mailbox; nothing here can reach the
// deployed app or Identity Platform, because every URL below is a loopback
// port from e2e/ports.ts.
import { parseJson } from '../src/lib/readJson';
import type { APIRequestContext } from '@playwright/test';
import { sessionCookieFrom, signIn } from '../e2e/auth';
import { drainOutbox, readMailbox } from '../e2e/outboxMail';
import { API_URL, DEV_SERVER_ORIGIN } from '../e2e/ports';
import { provisionTail, type DoulaSession, type ProvisionedClient } from '../e2e/simulation/provision';
import { describeWorld, type SeededClient } from '../e2e/simulation/world';
import { backdateClientNotes, backdateClients, backdateClientsToTheirCare, backdateContractNotices, backdateContracts, backdateDoulaAttached, backdateEngagementActivityToTheirCare, backdateEngagementEnd, backdateEngagementHistory, backdateEngagementRequests, backdateInvoice, backdateInvoices, backdateVoidRequests, clearDueDate, countPracticesNamed, eraseClientRecord, holdQueuedReminders, lapseOffers, losePortalAccess, MAILBOX_URL, readSimulatedNow, readStaffInviteToken, seedConsultationRequest, seedFoundingGrant, seedStartNotes, seedStripeRail, seedWorkStarted, setPortalInviteDelivery, simulatedPracticeDateAfter, suppressEmail, type EngagementHistory, type ThenInPracticeZone } from '../e2e/stack';
import { signInEnrolled } from '../e2e/mfa';
import { acceptStaffInvite } from '../e2e/staffSignup';
import type { ClientDetail } from '../src/lib/clientDetail';
import { CLIENT_AFTER_A_LOSS } from '../src/copy/neverPublic';
import { defined } from '../src/testing/defined';
import { nth, TYPICAL_PRACTICE_NAME, TYPICAL_STAFF, type TypicalStaff } from '../src/routes/typicalAgency';
import { seedStaffPictures } from './demoPictures';
import {
	addClient,
	contractFor,
	createIdentity,
	dayAfter,
	DEMO_PASSWORD,
	demoAddress,
	instantAfter,
	invitePortal,
	localIdOf,
	portalSessionFor,
	readOk,
	SEED_DOMAIN,
	send,
	signInWithPassword,
	signUpPractice,
	startAndSavePlan,
	type NamedClient,
	type NamedEngagement,
	type Session
} from './seedThroughBff';

// The picture command names the Practice something no real group is called.
export const PRACTICE_NAME = process.env.SEED_PRACTICE_NAME ?? TYPICAL_PRACTICE_NAME;

// The seed for describeWorld: the simulation's own, so the demo's tail is
// the same book a rehearsal run provisions.
const WORLD_SEED = 4_102_027;
// world.ts's day zero, which the demo moves to today.
const WORLD_DAY_ZERO = '2027-01-04';

function nameParts(member: TypicalStaff): { givenName: string; familyName: string } {
	const parts = member.name.split(' ', 2);
	return { givenName: defined(parts[0]), familyName: defined(parts[1]) };
}

// The slug world.ts and provisionTail key a Doula by: her given name.
function slugOf(member: TypicalStaff): string {
	return nameParts(member).givenName.toLowerCase();
}

function addressOf(member: TypicalStaff): string {
	const { givenName, familyName } = nameParts(member);
	return demoAddress(givenName, familyName);
}

const OWNER = nth(TYPICAL_STAFF, 0);
const ADMIN = nth(TYPICAL_STAFF, 1);
const EMPLOYEE_DOULA = nth(TYPICAL_STAFF, 2);
const CONTRACTOR_DOULA = nth(TYPICAL_STAFF, 3);
const INVITED = TYPICAL_STAFF.slice(1);

// Priya's book: the World gives her four Clients. Camille Boyd is Rooted's
// Client Persona and the demo's portal account.
export const CAMILLE: NamedClient = { givenName: 'Camille', familyName: 'Boyd', kind: 'birth', dueInDays: 20, phone: '(585) 555-0142' };
const CAMILLE_PREFERRED_NAME = 'Millie';

/**
Camille Boyd as every Staff screen and the Clients list name her: by the preferred name her record holds.
*/
export const CAMILLE_LISTED_NAME = `${CAMILLE_PREFERRED_NAME} ${CAMILLE.familyName}`;
const PRIYA_CLIENTS: readonly NamedClient[] = [
	CAMILLE,
	{ givenName: 'Tessa', familyName: 'Moreau', kind: 'birth', dueInDays: 45 },
	{ givenName: 'Imani', familyName: 'Brooks', kind: 'postpartum' },
	{ givenName: 'Grace', familyName: 'Whitfield', kind: 'birth', dueInDays: 80 }
];

// One Client beyond the World, for the portal's after-a-loss state (#2003,
// #2007): Priya's too, so one Staff account walks both sides of it. Her
// pregnancy ended at about 30 weeks, ten weeks before she was due; her
// Engagement stays active, the state a Client is in when she next signs in.
// The World's own loss is Nadia Haddad's, at Maya's Practice, not Rooted.
const AFTER_A_LOSS: NamedClient = { ...CLIENT_AFTER_A_LOSS, kind: 'birth', dueInDays: 64 };
const PREGNANCY_ENDED_DAYS_AGO = 6;

const RATE_CENTS = { birth: 150_000, postpartum: 95_000 } as const;
// Imani is billed part of her fee, so the Invoices pane still has money left to bill.
const IMANI_BILLED_CENTS = 60_000;

// Rooted's Birth Plan the size a Practice with a few years behind it has
// written (#3029): four parts, fifteen questions, the pain-relief questions
// the seventh and eighth, so the record's pane is walked on a plan longer
// than a screen. It replaces the seeded template before Camille's plan starts.
const ROOTED_BIRTH_PLAN_FIELDS = [
	{ id: 'when-labor-starts', type: 'section_header', label: 'When labor starts' },
	{ id: 'notify', type: 'multi_select', label: 'People to notify when labor starts', options: ['Partner', 'Doula', 'Midwife', 'OB', 'Family'] },
	{ id: 'location', type: 'single_select', label: 'Planned birth location', options: ['Home', 'Birth center', 'Hospital'] },
	{ id: 'support', type: 'long_text', label: 'Who will be with you' },
	{ id: 'atmosphere', type: 'long_text', label: 'Preferences for atmosphere (music, lighting, etc.)' },
	{ id: 'movement', type: 'long_text', label: 'Moving and positions in labor' },
	{ id: 'pain-relief-header', type: 'section_header', label: 'Comfort and pain relief' },
	{ id: 'comfort', type: 'long_text', label: 'What helps you when you are in pain' },
	{ id: 'pain-relief', type: 'single_select', label: 'Preferred pain relief', options: ['Unmedicated', 'Epidural', 'Open to options in the moment'] },
	{ id: 'pain-relief-notes', type: 'long_text', label: 'Anything else about pain relief' },
	{ id: 'avoid', type: 'long_text', label: 'Anything you want to avoid' },
	{ id: 'plans-change', type: 'section_header', label: 'If plans change' },
	{ id: 'cesarean', type: 'long_text', label: 'If a cesarean is needed' },
	{ id: 'transfer', type: 'long_text', label: 'If you are moved to another hospital' },
	{ id: 'decisions', type: 'short_text', label: 'Who speaks for you if you cannot' },
	{ id: 'after-the-birth', type: 'section_header', label: 'After the birth' },
	{ id: 'skin', type: 'single_select', label: 'Skin to skin', options: ['Yes', 'No', 'Not sure yet'] },
	{ id: 'cord', type: 'short_text', label: 'Cord clamping' },
	{ id: 'feeding', type: 'single_select', label: 'Feeding plan', options: ['Breast', 'Bottle', 'Both'] }
];

// Rooted's Care Plan, the notes a doula keeps for the one who was not there
// (#3032): nine questions in four parts, so the record's briefing is read on
// a plan of real length. It replaces the seeded template before Camille's
// plan starts.
const ROOTED_CARE_PLAN_FIELDS = [
	{ id: 'before', type: 'section_header', label: 'Before this pregnancy' },
	{ id: 'births', type: 'long_text', label: 'Earlier births and how they went' },
	{ id: 'health', type: 'long_text', label: 'Health and this pregnancy' },
	{ id: 'at-home', type: 'section_header', label: 'At home' },
	{ id: 'people', type: 'long_text', label: 'Who is at home and who helps' },
	{ id: 'house', type: 'long_text', label: 'Getting in: parking, door, pets' },
	{ id: 'watch', type: 'section_header', label: 'What to watch for' },
	{ id: 'worries', type: 'long_text', label: 'Worries and what sets them off' },
	{ id: 'team', type: 'long_text', label: 'The care team and how it has gone' },
	{ id: 'after', type: 'section_header', label: 'After the birth' },
	{ id: 'feeding', type: 'long_text', label: 'Feeding last time' },
	{ id: 'mood', type: 'long_text', label: 'Mood after the last birth' },
	{ id: 'help', type: 'short_text', label: 'Help lined up for the first two weeks' }
];

// Camille signed 56 days ago and paid her deposit the day after.
const CAMILLE_DEPOSIT_PAID_DAYS_AGO = 55;

// Her thread before the three weeks the rest of it covers: 25 Messages, so
// with the ten after them the thread is longer than the 30 a page holds and
// "Show earlier Messages" has a page to fetch. They are sent first and dated
// by camilleHistory, so the newest, and which of them is unanswered, are as
// they were.
const CAMILLE_EARLIER_MESSAGES: { from: 'priya' | 'camille'; body: string; daysAgo: number; time: ThenInPracticeZone['time'] }[] = [
	{ from: 'priya', daysAgo: 61, time: '10:05', body: 'Welcome, Camille. This is where you can reach me between visits. I answer within a day, usually sooner.' },
	{ from: 'camille', daysAgo: 61, time: '19:30', body: 'Thank you. Marcus and I are glad to have you. We are nervous and excited.' },
	{ from: 'priya', daysAgo: 60, time: '08:40', body: 'Nervous and excited is the right mix. Write down any question as it comes up and bring the list to our visit.' },
	{ from: 'camille', daysAgo: 58, time: '21:10', body: 'Is it okay to keep running a couple of times a week?' },
	{ from: 'priya', daysAgo: 58, time: '21:45', body: 'Walking is easier on your body now, but ask your midwife if running still feels good. Stop if anything pulls or aches.' },
	{ from: 'camille', daysAgo: 56, time: '20:15', body: 'We signed the contract tonight.' },
	{ from: 'priya', daysAgo: 56, time: '20:40', body: 'Thank you both, and welcome aboard. Your deposit invoice is in the portal whenever you are ready.' },
	{ from: 'camille', daysAgo: 55, time: '12:30', body: 'The deposit is paid.' },
	{ from: 'priya', daysAgo: 55, time: '13:10', body: 'Received, thank you.' },
	{ from: 'camille', daysAgo: 52, time: '07:50', body: 'Our hospital tour is next Tuesday. Is there anything we should ask?' },
	{ from: 'priya', daysAgo: 52, time: '12:20', body: 'Ask where your support people wait, how many can be with you at once, and who to call when you arrive.' },
	{ from: 'camille', daysAgo: 49, time: '17:05', body: 'Thank you for today. The birth plan is starting to feel real.' },
	{ from: 'priya', daysAgo: 49, time: '18:30', body: 'It is yours, so change anything as you learn. We will go back over it at the next visit.' },
	{ from: 'camille', daysAgo: 46, time: '22:10', body: 'Marcus cannot stop reading the car seat instructions.' },
	{ from: 'priya', daysAgo: 46, time: '22:40', body: 'Put it in the car a few weeks early so you are not doing it on the day.' },
	{ from: 'camille', daysAgo: 42, time: '09:15', body: 'Sorry for the early message. Heartburn all night. Is there anything that helps?' },
	{ from: 'priya', daysAgo: 42, time: '11:00', body: 'Small meals, nothing heavy before bed, and sleeping propped on a few pillows. Tell your midwife if it gets worse.' },
	{ from: 'camille', daysAgo: 38, time: '18:20', body: 'Jonah wants to know if the baby will come on a Saturday.' },
	{ from: 'priya', daysAgo: 38, time: '19:05', body: 'The baby decides. Maybe Jonah can draw a picture to hang in the baby’s room.' },
	{ from: 'camille', daysAgo: 35, time: '11:45', body: 'Thank you for coming this morning.' },
	{ from: 'priya', daysAgo: 35, time: '12:30', body: 'Any time. You asked good questions today. We will pick up where we left off at the next visit.' },
	{ from: 'camille', daysAgo: 30, time: '20:00', body: 'What should we do if contractions start in the middle of the night?' },
	{ from: 'priya', daysAgo: 30, time: '20:40', body: 'Call or message me right away, whatever the hour. I would rather be woken early than late.' },
	{ from: 'camille', daysAgo: 26, time: '08:10', body: 'My mother offered to stay with Jonah when it starts. Is that okay?' },
	{ from: 'priya', daysAgo: 26, time: '09:00', body: 'That is a good plan. Have her bring Jonah’s things the week you reach 37 weeks.' }
];

/**
A fixed sign-in account, as the summary prints it.
*/
export interface DemoAccount {
	role: string;
	name: string;
	email: string;
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
	{ role: 'Owner', name: OWNER.name, email: addressOf(OWNER) },
	{ role: 'Admin (not a Doula)', name: ADMIN.name, email: addressOf(ADMIN) },
	{ role: 'Employee Doula', name: EMPLOYEE_DOULA.name, email: addressOf(EMPLOYEE_DOULA) },
	{ role: 'Contractor Doula', name: CONTRACTOR_DOULA.name, email: addressOf(CONTRACTOR_DOULA) }
];

export const DEMO_CLIENT_EMAIL = demoAddress(CAMILLE.givenName, CAMILLE.familyName);
export const AFTER_A_LOSS_CLIENT_EMAIL = demoAddress(AFTER_A_LOSS.givenName, AFTER_A_LOSS.familyName);

/**
Whole days from `from` to `to`, both YYYY-MM-DD.
*/
export function daysBetween(from: string, to: string): number {
	return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

/**
 * The demo's slice of the World's tail: two of every three Clients, in the
 * World's own order so each Doula keeps her share, with each birth due date
 * moved by the days from the World's day zero to `today`.
 */
export function demoTail(today: string): SeededClient[] {
	const shift = daysBetween(WORLD_DAY_ZERO, today);
	return describeWorld(WORLD_SEED)
		.tailClients.filter((_client, index) => index % 3 !== 2)
		.map((client) => ({ ...client, dueDate: client.dueDate === '' ? '' : dayAfter(client.dueDate, shift) }));
}

interface Roster {
	practiceId: string;
	owner: Session;
	ownerStaffId: string;
	// Every Staff member but the Owner, by slug (her given name).
	staff: Record<string, DoulaSession>;
}

function staffNamed(staff: Record<string, DoulaSession>, slug: string): DoulaSession {
	return defined(staff[slug], `the Staff member ${slug}`);
}

function doulaOf(roster: Roster, slug: string): DoulaSession {
	return staffNamed(roster.staff, slug);
}

// Renata signs up, the way a Practice starts.
async function signUpOwner(
	request: APIRequestContext
): Promise<{ practiceId: string; owner: Session; ownerStaffId: string }> {
	const { practiceId, staffId, owner } = await signUpPractice(request, {
		email: addressOf(OWNER),
		practiceName: PRACTICE_NAME,
		...nameParts(OWNER),
		workState: OWNER.workState
	});
	return { practiceId, owner, ownerStaffId: staffId };
}

// One Staff member joins through the real Invitation: the Owner invites
// her, she makes her emulator account, and she accepts. The token is read
// out of the stack the way every e2e fixture reads it (stack.ts).
async function joinStaff(
	request: APIRequestContext,
	practiceId: string,
	owner: Session,
	member: TypicalStaff
): Promise<DoulaSession> {
	const email = addressOf(member);
	const { invitationId } = await send(
		request,
		'POST /api/practices/{practiceId}/staff/invitations',
		{ practiceId },
		owner,
		{ email, roles: member.roles, employmentType: member.employmentType }
	);
	const inviteToken = await readStaffInviteToken(request, invitationId);
	const idToken = await createIdentity(request, email);
	const accepted = await acceptStaffInvite(request, idToken, {
		inviteToken,
		name: member.name,
		workState: member.workState
	});
	const { staffId } = parseJson<{ staffId: string }>(await readOk(accepted, `${member.name} accepting her invitation`));
	return { staffId, headers: sessionCookieFrom(accepted, 'accept-invite') };
}

async function buildRoster(request: APIRequestContext): Promise<Roster> {
	const { practiceId, owner, ownerStaffId } = await signUpOwner(request);
	const staff: Record<string, DoulaSession> = {};
	for (const member of INVITED) {
		staff[slugOf(member)] = await joinStaff(request, practiceId, owner, member);
	}
	// The founding grant (#439), sized from the roster just built:
	// three Credits a Staff member. ops gives it (#2482), so the seed
	// writes the operator's act directly.
	seedFoundingGrant(practiceId, 'Local demo seed');
	// A Contract takes its price from the rate for its kind (#967).
	await send(request, 'PUT /api/practices/{practiceId}/rates/{kind}', { practiceId, kind: 'birth' }, owner, { amountCents: RATE_CENTS.birth });
	await send(request, 'PUT /api/practices/{practiceId}/rates/{kind}', { practiceId, kind: 'postpartum' }, owner, { amountCents: RATE_CENTS.postpartum });
	return { practiceId, owner, ownerStaffId, staff };
}

// The tail across the three care phases. provisionTail leaves each
// Engagement in intake with its Doula attached; a Visit the Owner
// schedules for her moves it to active (ADR-0015's one automatic move);
// and a postpartum Engagement whose care is over is completed, which
// takes its outcome first (#940). One in four stays in intake.
async function spreadTailAcrossPhases(
	request: APIRequestContext,
	roster: Roster,
	today: string,
	tail: readonly ProvisionedClient[]
): Promise<void> {
	const { practiceId, owner, staff } = roster;
	for (const [index, client] of tail.entries()) {
		if (index % 4 === 0) continue;
		const isFinished = isCareFinished(index, client);
		await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/visits', { practiceId, engagementId: client.engagementId }, owner, {
			staffId: staffNamed(staff, client.attachedDoulaSlug).staffId,
			scheduledAt: isFinished ? instantAfter(today, -40, 15) : instantAfter(today, 1 + (index % 12), 14 + (index % 5))
		});
		if (isFinished) {
			await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/birth-outcome', { practiceId, engagementId: client.engagementId }, owner, {
				birthOutcome: 'live_birth',
				pregnancyEndedOn: dayAfter(today, -70)
			});
			await send(request, 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/status', { practiceId, engagementId: client.engagementId }, owner, {
				status: 'completed',
				endingReason: 'care_complete'
			});
		} else if (client.kind === 'postpartum' && client.dueDate === '') {
			// Postpartum care under way began at a birth, so the Clients list's Due
			// column has a day to read ("Born ...") and not a dash.
			await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/birth-outcome', { practiceId, engagementId: client.engagementId }, owner, {
				birthOutcome: 'live_birth',
				pregnancyEndedOn: dayAfter(today, -(10 + (index % 30)))
			});
		}
	}
}

// A named Client of Priya's: her record and Engagement, then Priya's own
// first Visit, which attaches her, as provisionTail does for the tail.
async function addPriyaClient(
	request: APIRequestContext,
	roster: Roster,
	today: string,
	client: NamedClient
): Promise<NamedEngagement> {
	const engagement = await addClient(request, roster, today, client);
	await send(
		request,
		'POST /api/practices/{practiceId}/engagements/{engagementId}/visits',
		{ practiceId: roster.practiceId, engagementId: engagement.engagementId },
		doulaOf(roster, 'priya').headers,
		{}
	);
	return engagement;
}

async function raiseInvoice(
	request: APIRequestContext,
	roster: Roster,
	engagement: NamedEngagement,
	terms: { amountCents?: number; dueOn?: string } = {}
): Promise<string> {
	const { id } = await send(
		request,
		'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices',
		{ practiceId: roster.practiceId, engagementId: engagement.engagementId },
		roster.owner,
		{ billingMode: 'by_hand', ...terms }
	);
	return id;
}

async function scheduleVisit(
	request: APIRequestContext,
	roster: Roster,
	engagement: NamedEngagement,
	staffId: string,
	scheduledAt: string
): Promise<string> {
	const { visitId } = await send(
		request,
		'POST /api/practices/{practiceId}/engagements/{engagementId}/visits',
		{ practiceId: roster.practiceId, engagementId: engagement.engagementId },
		roster.owner,
		{ staffId, scheduledAt }
	);
	return visitId;
}

// Priya's four. Camille Boyd is the demo's portal Client: her Contract is
// signed, an Invoice is open, Visits are logged and scheduled, and she and
// Priya have a thread. Tessa has paid, Imani is overdue, and Grace's
// Contract waits for her signature, still in intake.
async function seedPriyaBook(
	request: APIRequestContext,
	roster: Roster,
	today: string
): Promise<[NamedEngagement, NamedEngagement, NamedEngagement, NamedEngagement]> {
	const added: NamedEngagement[] = [];
	for (const client of PRIYA_CLIENTS) {
		added.push(await addPriyaClient(request, roster, today, client));
	}
	const camille = defined(added[0]);
	const tessa = defined(added[1]);
	const imani = defined(added[2]);
	const grace = defined(added[3]);
	const book: [NamedEngagement, NamedEngagement, NamedEngagement, NamedEngagement] = [camille, tessa, imani, grace];
	const priya = doulaOf(roster, 'priya');
	// Imani's baby came three weeks ago, which is why she is postpartum.
	await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/birth-outcome', { practiceId: roster.practiceId, engagementId: imani.engagementId }, priya.headers, {
		birthOutcome: 'live_birth',
		pregnancyEndedOn: dayAfter(today, -21)
	});

	const camillePortal = await portalSessionFor(request, roster, camille);
	await contractFor(request, roster, today, camille, camillePortal);
	// Half the price as a deposit, paid by bank transfer the day after she
	// signed; seedCamilleHistory raises the balance last, so the Invoice
	// numbers of the rest of the book stay as they are.
	const deposit = await raiseInvoice(request, roster, camille, { amountCents: RATE_CENTS.birth / 2 });
	await send(request, 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments', { practiceId: roster.practiceId, invoiceId: deposit }, roster.owner, {
		method: 'bank_transfer',
		note: 'Deposit, bank transfer',
		paidOn: dayAfter(today, -CAMILLE_DEPOSIT_PAID_DAYS_AGO)
	});
	// Her Birth Plan, from the Practice's own template, so the portal's
	// Birth plan screen has one to show -- and both Plans saved once, by
	// two different people, so the Engagement page's "Last edited" rows
	// have a save to name (#2104). Her Birth Plan is in her own words, as
	// Priya took them down at the first visit; the Care Plan is the
	// doulas' own notes (#2137).
	await send(request, 'PUT /api/practices/{practiceId}/plan-templates/{planType}', { practiceId: roster.practiceId, planType: 'birth_plan' }, roster.owner, {
		planType: 'birth_plan',
		fields: ROOTED_BIRTH_PLAN_FIELDS
	});
	await startAndSavePlan(request, roster, camille, 'birth_plan', priya.headers, {
		'Planned birth location': 'Hospital',
		'People to notify when labor starts': ['Partner', 'Doula'],
		'Who will be with you': 'Marcus the whole time, and my sister Dana until it is time to push.',
		'Preferences for atmosphere (music, lighting, etc.)':
			'Lights down low, my own playlist on quietly, and Marcus right beside me the whole time.',
		'Moving and positions in labor': 'I want to walk and use the tub for as long as I can, and not be on my back to push.',
		'What helps you when you are in pain': 'Counter pressure on my lower back, a cold cloth, and Marcus counting with me.',
		'Preferred pain relief': 'Open to options in the moment',
		'Anything else about pain relief': 'No epidural unless I ask twice.',
		'If a cesarean is needed': 'Marcus stays with me, and the baby comes to my chest if we are both well.',
		'Who speaks for you if you cannot': 'Marcus Boyd, (585) 555-0188',
		'Skin to skin': 'Yes',
		'Cord clamping': 'Wait until it stops pulsing',
		'Feeding plan': 'Breast'
	}, [
		{ 'Anything else about pain relief': 'No epidural unless I ask twice. Nitrous if it is offered.' },
		{
			'Preferences for atmosphere (music, lighting, etc.)':
				'Lights down low, my own playlist on quietly, Marcus right beside me, and nobody talking to me during a contraction.'
		}
	]);
	await send(request, 'PUT /api/practices/{practiceId}/plan-templates/{planType}', { practiceId: roster.practiceId, planType: 'care_plan' }, roster.owner, {
		planType: 'care_plan',
		fields: ROOTED_CARE_PLAN_FIELDS
	});
	await startAndSavePlan(request, roster, camille, 'care_plan', roster.owner, {
		'Earlier births and how they went':
			'One, three years ago at the same hospital. Induced at 41 weeks, 26 hours, epidural at hour 20 that she did not want and felt talked into. Healthy baby. She calls it "the birth that happened to me".',
		'Health and this pregnancy':
			'Uncomplicated. Mild anemia, on iron since week 28. Swelling in the feet from week 35; blood pressure normal at every check.',
		'Who is at home and who helps':
			"Marcus, her partner, works days at the university and can leave at any time. Jonah, 3. Camille's mother Lorraine is 20 minutes away and takes Jonah when labor starts.",
		'Getting in: parking, door, pets':
			'Second floor, side door on Meigs. Park on the street, not the shared driveway. One dog, Biscuit, friendly and loud; Marcus puts him in the back room.',
		'Worries and what sets them off':
			'Being rushed, and being offered medication more than once. She goes quiet when she is overwhelmed; Marcus reads it as fine. Ask her directly.',
		'The care team and how it has gone':
			'Midwife group at Highland, has seen four of the six. Likes Joan. Did not feel heard by the on-call OB at her 36-week visit.'
	}, [
		{
			'Feeding last time':
				'Breastfed for five months with a rough first three weeks; wants a lactation visit booked before discharge this time.'
		}
	]);
	const { visitId } = await send(
		request,
		'POST /api/practices/{practiceId}/engagements/{engagementId}/visits',
		{ practiceId: roster.practiceId, engagementId: camille.engagementId },
		priya.headers,
		{}
	);
	await send(
		request,
		'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/notes',
		{ practiceId: roster.practiceId, engagementId: camille.engagementId, visitId },
		priya.headers,
		{
			notes: 'First prenatal visit at home. Went through her birth preferences and the hospital bag list. Camille wants to labor at home as long as she can and is hoping to avoid an epidural, but does not want to feel she has failed if she changes her mind. Marcus asked what he is supposed to do during contractions. We agreed to practice the hip squeeze next time.'
		}
	);
	// Two more Visits that have happened, each booked a week ahead; the first
	// moves her Engagement from intake to active (ADR-0015). seedCamilleHistory
	// puts them, and everything above, in the weeks they belong to.
	const secondVisit = await scheduleVisit(request, roster, camille, priya.staffId, instantAfter(today, -28, 19));
	await send(request, 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/notes', { practiceId: roster.practiceId, engagementId: camille.engagementId, visitId: secondVisit }, priya.headers, {
		notes: 'Second prenatal visit. Talked through the signs of labor and when to call me, and her worry about a long first stage. Marcus practiced counter-pressure on her lower back and the hip squeeze, and got better at timing the breaths with her. She asked about the cord blood forms; I told her the hospital has them and to bring her insurance card. She is sleeping badly and is tired by midafternoon.'
	});
	const thirdVisit = await scheduleVisit(request, roster, camille, priya.staffId, instantAfter(today, -14, 20));
	const thirdNotes = 'Third prenatal visit. Walked the way to the hospital entrance and went back over the Birth Plan, line by line. Her sister Dana joined for the last half hour and asked how she can help in the first week at home. We agreed Dana will do the meals and the laundry, and Marcus will keep the phone. Camille wants no visitors until the third day.';
	await send(request, 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/notes', { practiceId: roster.practiceId, engagementId: camille.engagementId, visitId: thirdVisit }, priya.headers, { notes: thirdNotes });
	await send(request, 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/notes', { practiceId: roster.practiceId, engagementId: camille.engagementId, visitId: thirdVisit }, priya.headers, {
		notes: `${thirdNotes} Her iron is back in range.`
	});
	await scheduleVisit(request, roster, camille, priya.staffId, instantAfter(today, 3, 16));
	const camilleSays = (body: string) => send(request, 'POST /api/portal/engagements/{engagementId}/messages', { engagementId: camille.engagementId }, camillePortal, { body });
	const priyaSays = (body: string) => send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/messages', { practiceId: roster.practiceId, engagementId: camille.engagementId }, priya.headers, { body });
	for (const { from, body } of CAMILLE_EARLIER_MESSAGES) await (from === 'priya' ? priyaSays(body) : camilleSays(body));
	await priyaSays('Hi Camille, I am on call for you from 37 weeks, three weeks from now. Text or message me here any time.');
	await camilleSays('Thank you! Is it normal to feel more tired again this week?');
	await priyaSays('Very normal at this stage. Rest when you can, and we can talk it through at your next visit.');
	await camilleSays('Thank you for today. Marcus and I were talking after you left. Should we pack the hospital bag now, or wait until 37 weeks?');
	await priyaSays('Pack it now. Babies come early, and it is one less thing to think about. Put your copy of the Birth Plan and your insurance card on top.');
	await camilleSays('Done! My sister Dana wants to know if she should meet us at the hospital or at home when labor starts.');
	await priyaSays('At home. I will come to you first, and we labor there as long as it feels safe. Dana can follow when we leave for the hospital.');
	// A third voice on the Practice's side, so the thread shows a name per run (#3031).
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/messages', { practiceId: roster.practiceId, engagementId: camille.engagementId }, roster.owner, {
		body: 'Renata here. I am Priya’s backup if she is with another family when you call, so you will hear a familiar voice either way.'
	});
	// Two from her with no reply yet, so the Messages section's
	// Unanswered row has something to say (#2104).
	await camilleSays('Thank you. Could we move Thursday’s visit to the afternoon?');
	await camilleSays('Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about?');

	const tessaPortal = await portalSessionFor(request, roster, tessa);
	await contractFor(request, roster, today, tessa, tessaPortal);
	const paid = await raiseInvoice(request, roster, tessa);
	await send(request, 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments', { practiceId: roster.practiceId, invoiceId: paid }, roster.owner, {
		method: 'check',
		note: 'Check 1042',
		paidOn: dayAfter(today, -2)
	});
	backdateInvoice(paid, 1);
	// Signed the day before the Invoice was raised: an Invoice is never older than its Contract.
	backdateContracts([{ engagementId: tessa.engagementId, days: 33, signedAfter: 1 }]);
	await scheduleVisit(request, roster, tessa, priya.staffId, instantAfter(today, 7, 15));
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/messages', { practiceId: roster.practiceId, engagementId: tessa.engagementId }, priya.headers, {
		body: 'Your check came in, thank you. See you next week.'
	});
	// One request waiting for Priya (#3685), asked from the portal as Tessa
	// would: three days, two times of day and a note. Camille is left free to
	// ask, so a walk of the Client screen can do both.
	await send(request, 'POST /api/portal/engagements/{engagementId}/visit-request', { engagementId: tessa.engagementId }, tessaPortal, {
		days: [dayAfter(today, 2), dayAfter(today, 3), dayAfter(today, 5)],
		timesOfDay: ['morning', 'evening'],
		note: 'Any of these works. I have the car in the mornings, so earlier in the day is easier.'
	});

	const imaniPortal = await portalSessionFor(request, roster, imani);
	await contractFor(request, roster, today, imani, imaniPortal);
	// A second request, with all 14 days and a long note, so the Schedule and
	// the Overview draw more than one card and the most one can hold (#3687).
	await send(request, 'POST /api/portal/engagements/{engagementId}/visit-request', { engagementId: imani.engagementId }, imaniPortal, {
		days: Array.from({ length: 14 }, (_, index) => dayAfter(today, index)),
		timesOfDay: ['morning', 'afternoon', 'evening'],
		note: 'We would love a visit this week or next. The baby is three weeks old, and the nights are going better since you showed us the side-lying hold. My mother is staying with us, so mornings are easiest while she can take the baby. I have a list of questions about pumping before I go back to work, and one about the car seat. Please text when you are on the way, because the doorbell wakes everyone. If none of that suits you, any day at all will do. Thank you for everything so far.'
	});
	backdateInvoice(await raiseInvoice(request, roster, imani, { amountCents: IMANI_BILLED_CENTS }), 12);
	backdateContracts([{ engagementId: imani.engagementId, days: 44, signedAfter: 1 }]);
	await scheduleVisit(request, roster, imani, priya.staffId, instantAfter(today, 2, 23));

	await invitePortal(request, roster, grace);
	await contractFor(request, roster, today, grace, undefined);
	return book;
}

// Mira Castellanos: a signed Contract and a logged Visit, then the loss,
// recorded the way a Staff member records it (#294) -- the portal reads
// the outcome to show its after-a-loss state.
async function seedAfterALoss(request: APIRequestContext, roster: Roster, today: string): Promise<void> {
	const mira = await addPriyaClient(request, roster, today, AFTER_A_LOSS);
	await contractFor(request, roster, today, mira, await portalSessionFor(request, roster, mira));
	// Care was under way before the loss: a Visit on a day, which moves the
	// Engagement from intake to active (ADR-0015), so the list reads "Active
	// · Contract signed" beside the loss and not "Intake" with a signed Contract.
	await scheduleVisit(request, roster, mira, doulaOf(roster, 'priya').staffId, instantAfter(today, -(PREGNANCY_ENDED_DAYS_AGO + 14), 15));
	await send(
		request,
		'PUT /api/practices/{practiceId}/engagements/{engagementId}/birth-outcome',
		{ practiceId: roster.practiceId, engagementId: mira.engagementId },
		doulaOf(roster, 'priya').headers,
		{ birthOutcome: 'loss', pregnancyEndedOn: dayAfter(today, -PREGNANCY_ENDED_DAYS_AGO) }
	);
}

function sendOffer(
	request: APIRequestContext,
	roster: Roster,
	client: Pick<ProvisionedClient, 'engagementId' | 'givenName' | 'dueDate'>,
	staffId: string,
	amountCents: number,
	terms = 'Backup for the birth, on call from 37 weeks, one prenatal visit.'
): Promise<{ offerId: string }> {
	return send(
		request,
		'POST /api/practices/{practiceId}/engagements/{engagementId}/offers',
		{ practiceId: roster.practiceId, engagementId: client.engagementId },
		roster.owner,
		{
			staffId,
			amountCents,
			terms,
			clientFirstInitial: client.givenName.slice(0, 1),
			clientArea: 'South Wedge',
			dueDate: client.dueDate,
			getsWork: 'first_yes'
		}
	);
}

// The contractor's door: an Offer on a tail birth, which Lena accepts and
// then visits, and a second Offer to Fern that she has not answered yet.
async function seedOffers(
	request: APIRequestContext,
	roster: Roster,
	today: string,
	tail: readonly ProvisionedClient[]
): Promise<void> {
	const births = tail.filter((client) => client.kind === 'birth');
	const offer = (client: ProvisionedClient, staffId: string, amountCents: number) =>
		sendOffer(request, roster, client, staffId, amountCents);
	const lena = doulaOf(roster, 'lena');
	const { offerId } = await offer(defined(births[0]), lena.staffId, 45_000);
	await send(request, 'POST /api/practices/{practiceId}/offers/{offerId}/accept', { practiceId: roster.practiceId, offerId }, lena.headers);
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/visits', { practiceId: roster.practiceId, engagementId: defined(births[0]).engagementId }, lena.headers, {
		scheduledAt: instantAfter(today, 5, 17)
	});
	await offer(defined(births[1]), doulaOf(roster, 'fern').staffId, 50_000);
}

type PaymentMethod = 'check' | 'bank_transfer' | 'cash' | 'other';

interface BookInvoice {
	// A share of the Contract's price, to the nearest $5; omitted, what the
	// Contract has left to bill.
	share?: number;
	// Over 30, moved back by backdateInvoices; omitted, raised today.
	raisedDaysAgo?: number;
	// Omitted, the Practice's 30-day terms from the day it was raised.
	dueInDays?: number;
	// Moved onto Stripe's rail by seedStripeRail: a Stripe-billed row, or one
	// whose payment is on its way. An open Invoice only.
	rail?: 'stripe' | 'on-its-way';
	paid?: { method: PaymentMethod; note?: string; daysAgo: number };
	after?: 'write-off' | 'void' | { reverse: string } | { refundCents: number; method: PaymentMethod; note: string };
}

const BOOK_INVOICES: readonly (readonly BookInvoice[])[] = [
	[
		{ share: 1 / 2, raisedDaysAgo: 95, paid: { method: 'check', note: 'Check 2217', daysAgo: 90 } },
		{ raisedDaysAgo: 75 }
	],
	[
		{
			raisedDaysAgo: 42,
			paid: { method: 'bank_transfer', daysAgo: 37 },
			after: { refundCents: 30_000, method: 'check', note: 'Two prenatal visits not used' }
		}
	],
	[{ raisedDaysAgo: 38, paid: { method: 'check', note: 'Check 5530', daysAgo: 33 }, after: { reverse: 'The check was returned unpaid by the bank' } }],
	[{ raisedDaysAgo: 65, after: 'write-off' }],
	[{ share: 0.4, after: 'void' }, { dueInDays: 21 }],
	[{ share: 1 / 3, raisedDaysAgo: 35, dueInDays: 10 }],
	[{ raisedDaysAgo: 33 }],
	[{ share: 1 / 3, raisedDaysAgo: 50, paid: { method: 'cash', daysAgo: 47 } }, {}],
	[{ raisedDaysAgo: 40, paid: { method: 'bank_transfer', daysAgo: 12 } }],
	[{}],
	[{ share: 1 / 3, raisedDaysAgo: 45, paid: { method: 'check', note: 'Check 318', daysAgo: 41 } }, { dueInDays: 60 }],
	[{ raisedDaysAgo: 57, rail: 'on-its-way' }],
	[{ share: 1 / 3, dueInDays: 7, rail: 'stripe' }],
	[{ share: 1 / 3, raisedDaysAgo: 130, paid: { method: 'cash', daysAgo: 126 } }, { raisedDaysAgo: 92 }],
	[{ raisedDaysAgo: 44, paid: { method: 'other', note: 'Venmo', daysAgo: 40 } }],
	[
		{ share: 1 / 3, raisedDaysAgo: 120, paid: { method: 'bank_transfer', daysAgo: 118 } },
		{ share: 1 / 3, raisedDaysAgo: 60, paid: { method: 'check', note: 'Check 7781', daysAgo: 55 } },
		{ raisedDaysAgo: 35, dueInDays: 25 }
	],
	[{ raisedDaysAgo: 34, paid: { method: 'bank_transfer', daysAgo: 31 } }],
	[{ share: 1 / 2, raisedDaysAgo: 36, paid: { method: 'cash', daysAgo: 36 } }, { dueInDays: 18 }],
	[{ raisedDaysAgo: 49, rail: 'stripe' }],
	[{}],
	[{ raisedDaysAgo: 31, paid: { method: 'check', note: 'Check 1187', daysAgo: 2 } }],
	[{ raisedDaysAgo: 90, paid: { method: 'bank_transfer', daysAgo: 85 } }],
	[{ share: 1 / 3, raisedDaysAgo: 33, paid: { method: 'bank_transfer', daysAgo: 30 } }],
	[{ share: 1 / 6, raisedDaysAgo: 32, paid: { method: 'cash', daysAgo: 32 } }]
];

function isCareFinished(index: number, client: ProvisionedClient): boolean {
	return index % 4 === 3 && client.kind === 'postpartum';
}

// An agency's Invoice book across the tail (#2746): mostly paid, some owed
// and not yet due, several overdue by different days, deposits and
// balances on one Contract, and a refund, a bounced check, a write-off and
// a void, each young enough to be on the list's first page. Not on the two
// Engagements the Offers are on, nor on finished care. Raised after
// Priya's three, so INV-0001 to INV-0003 stay hers. A
// tail Client has no address, and accepting a portal invitation needs one.
async function seedInvoiceBook(
	request: APIRequestContext,
	roster: Roster,
	today: string,
	tail: readonly ProvisionedClient[]
): Promise<void> {
	const { practiceId, owner } = roster;
	const offered = new Set(
		tail
			.filter((client) => client.kind === 'birth')
			.slice(0, 2)
			.map((client) => client.engagementId)
	);
	const billed = tail.filter((client, index) => !offered.has(client.engagementId) && !isCareFinished(index, client));
	const moves: { invoiceId: string; days: number }[] = [];
	const signed: { engagementId: string; days: number; signedAfter: number }[] = [];
	const onStripe: { invoiceId: string; paymentOnItsWay: boolean }[] = [];
	for (const [index, client] of billed.entries()) {
		const invoices = BOOK_INVOICES.at(index);
		if (invoices === undefined) break;
		const { givenName, familyName, kind } = client;
		const email = demoAddress(givenName, familyName);
		await send(request, 'PUT /api/practices/{practiceId}/clients/{clientId}', { practiceId, clientId: client.clientId }, owner, {
			givenName,
			familyName,
			email,
			override: true
		});
		const engagement: NamedEngagement = {
			client: { givenName, familyName, kind },
			clientId: client.clientId,
			engagementId: client.engagementId,
			email
		};
		await contractFor(request, roster, today, engagement, await portalSessionFor(request, roster, engagement), {
			sender: index % 2 === 1 ? doulaOf(roster, 'dee').headers : undefined,
			includedMinutes: kind === 'birth' && givenName === 'Morgan' && familyName === 'Grier' ? 20 * 60 : undefined
		});
		const oldestInvoice = Math.max(0, ...invoices.map((invoice) => invoice.raisedDaysAgo ?? 0));
		signed.push({ engagementId: client.engagementId, days: Math.max(oldestInvoice + 2, 3 + ((index * 11) % 68)), signedAfter: 1 });
		for (const invoice of invoices) {
			const raisedDaysAgo = invoice.raisedDaysAgo ?? 0;
			const { id } = await send(
				request,
				'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices',
				{ practiceId, engagementId: client.engagementId },
				owner,
				{
					billingMode: 'by_hand',
					amountCents: invoice.share === undefined ? undefined : Math.round((RATE_CENTS[kind] * invoice.share) / 500) * 500,
					dueOn: invoice.dueInDays === undefined ? undefined : dayAfter(today, invoice.dueInDays + raisedDaysAgo)
				}
			);
			if (raisedDaysAgo > 0) moves.push({ invoiceId: id, days: raisedDaysAgo - 30 });
			if (invoice.rail !== undefined) onStripe.push({ invoiceId: id, paymentOnItsWay: invoice.rail === 'on-its-way' });
			const payment = invoice.paid
				? await send(request, 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments', { practiceId, invoiceId: id }, owner, {
						method: invoice.paid.method,
						note: invoice.paid.note,
						paidOn: dayAfter(today, -invoice.paid.daysAgo)
					})
				: undefined;
			const after = invoice.after;
			if (after === 'write-off' || after === 'void') {
				await send(
					request,
					after === 'void' ? 'POST /api/practices/{practiceId}/invoices/{invoiceId}/void' : 'POST /api/practices/{practiceId}/invoices/{invoiceId}/write-off',
					{ practiceId, invoiceId: id },
					owner
				);
			} else if (after !== undefined && payment !== undefined) {
				if ('reverse' in after) {
					await send(request, 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments/{paymentId}/reverse', { practiceId, invoiceId: id, paymentId: payment.id }, owner, { reason: after.reverse });
				} else {
					await send(request, 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments/{paymentId}/refund', { practiceId, invoiceId: id, paymentId: payment.id }, owner, {
						amountCents: after.refundCents,
						method: after.method,
						note: after.note
					});
				}
			}
		}
	}
	backdateInvoices(moves);
	backdateContracts(signed);
	seedStripeRail(onStripe);
}

// RFC 3339 for `days` after `day` at hourUtc:minute; an hour past 23 runs
// into the next UTC day, which is how an evening Eastern time is written.
function instantAt(day: string, days: number, hourUtc: number, minute: number): string {
	const start = Date.parse(`${dayAfter(day, days)}T00:00:00Z`);
	return new Date(start + (hourUtc * 60 + minute) * 60_000).toISOString().replace('.000Z', 'Z');
}

// The next :00 or :30 at least `minutes` from now.
function laterToday(minutes: number): string {
	const slot = 30 * 60_000;
	const at = Math.ceil((Date.now() + minutes * 60_000) / slot) * slot;
	return new Date(at).toISOString().replace('.000Z', 'Z');
}

// [Doula slug, days from today, hour UTC, minute]. Eastern is UTC-5 or -4:
// 12:30 is before 9am there, 25:00 is 8 or 9pm.
const SCHEDULE_BOOK: readonly (readonly [string, number, number, number])[] = [
	['joss', 1, 14, 0],
	['marisol', 4, 12, 30],
	['rowan', 9, 14, 0],
	['rowan', 9, 17, 30],
	['delia', 9, 15, 0],
	['kimiko', 9, 13, 30],
	['joss', 9, 16, 0],
	['aditi', 13, 14, 0],
	['marisol', 15, 18, 30],
	['bethany', 17, 14, 30],
	['joss', 18, 25, 0],
	['rowan', 21, 15, 30],
	['bethany', 26, 12, 30],
	['delia', 27, 14, 30],
	['charlene', 29, 15, 0],
	['joss', -2, 15, 0],
	['marisol', -3, 14, 30],
	['bethany', -5, 16, 0],
	['aditi', -6, 13, 30],
	['delia', -1, 15, 30]
];

// The Practice-wide Schedule's book (#2747): a month of Visits across the
// Doulas, two later today, five in the last week, and two booked Visits whose
// Doula was then taken off their Engagement (#2596), one on the first page of
// the Schedule and one behind "Load more". Each Visit is held by the
// Engagement's own Doula, so it attaches no one; Renata is a backup on one
// Engagement. Only on care already active, so no Client's status moves (a
// Visit on intake care moves it to active, ADR-0015).
async function seedScheduleBook(
	request: APIRequestContext,
	roster: Roster,
	today: string,
	tail: readonly ProvisionedClient[]
): Promise<void> {
	const active = tail.filter((client, index) => index % 4 !== 0 && !isCareFinished(index, client));
	const postpartum = active.filter((client) => client.kind === 'postpartum');
	const [firstPostpartum, ...rest] = postpartum;
	const takenOff = defined(firstPostpartum);
	const lateTakenOff = rest.find((client) => client.attachedDoulaSlug !== 'kimiko')!;
	const pools = new Map<string, ProvisionedClient[]>();
	for (const client of active) {
		if (client === takenOff || client === lateTakenOff) continue;
		pools.set(client.attachedDoulaSlug, [...(pools.get(client.attachedDoulaSlug) ?? []), client]);
	}
	const turns = new Map<string, number>();
	const clientOf = (slug: string) => {
		const own = pools.get(slug)!;
		const turn = turns.get(slug) ?? 0;
		turns.set(slug, turn + 1);
		return defined(own[turn % own.length]);
	};
	const staffIds: Record<string, string> = {
		renata: roster.ownerStaffId,
		...Object.fromEntries(Object.entries(roster.staff).map(([slug, member]) => [slug, member.staffId]))
	};
	const visit = (client: ProvisionedClient, slug: string, scheduledAt: string) =>
		send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/visits', { practiceId: roster.practiceId, engagementId: client.engagementId }, roster.owner, {
			staffId: staffIds[slug],
			scheduledAt
		});
	const entries: (readonly [string, string])[] = [
		...SCHEDULE_BOOK.map(([slug, days, hour, minute]) => [slug, instantAt(today, days, hour, minute)] as const),
		['aditi', laterToday(45)],
		['kimiko', laterToday(100)]
	];
	for (const [slug, scheduledAt] of entries) {
		await visit(clientOf(slug), slug, scheduledAt);
	}
	await visit(defined(pools.get('delia')?.[0]), 'renata', instantAt(today, 24, 16, 0));
	await visit(takenOff, 'renata', instantAt(today, 16, 19, 30));
	await send(
		request,
		'DELETE /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}',
		{ practiceId: roster.practiceId, engagementId: takenOff.engagementId, staffId: defined(staffIds[takenOff.attachedDoulaSlug]) },
		roster.owner
	);
	await visit(lateTakenOff, 'kimiko', instantAt(today, 20, 16, 0));
	await send(
		request,
		'DELETE /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}',
		{ practiceId: roster.practiceId, engagementId: lateTakenOff.engagementId, staffId: defined(staffIds.kimiko) },
		roster.owner
	);
}

const PRACTICE_ZONE = 'America/New_York';

function inPracticeZone(at: Date): { day: string; hour: number } {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat('en-CA', {
			timeZone: PRACTICE_ZONE,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			hourCycle: 'h23'
		})
			.formatToParts(at)
			.map((part) => [part.type, part.value])
	);
	return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

// The instant `hour` o'clock on `day` in the Practice's zone.
function atHourInPracticeZone(day: string, hour: number): Date {
	for (const offsetHours of [4, 5]) {
		const at = new Date(Date.parse(`${day}T00:00:00Z`) + (hour + offsetHours) * 3_600_000);
		const seen = inPracticeZone(at);
		if (seen.day === day && seen.hour === hour) return at;
	}
	throw new Error(`demo seed: no instant at ${hour}:00 on ${day} in ${PRACTICE_ZONE}`);
}

// 6pm tonight to 10am tomorrow in the Practice's zone, started at now when
// 6pm has passed; before 10am it is the night already under way.
function tonight(now: Date): { startsAt: string; endsAt: string } {
	const { day, hour } = inPracticeZone(now);
	const isEarly = hour < 10;
	const startsAt = isEarly ? now : new Date(Math.max(atHourInPracticeZone(day, 18).getTime(), now.getTime()));
	const endsAt = atHourInPracticeZone(isEarly ? day : dayAfter(day, 1), 10);
	return { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
}

// What the On call screen shows beyond a plain Covered row, each on its own
// birth. Morgan Grier has Marisol as primary and Lena as backup by
// Narrowing, and a gap Lena covers. Casey Estrada's Doula, Rowan, is
// narrowed to leave the last week with nobody. Priya is away tonight with
// nobody covering tonight on Camille's birth, where Bethany takes over from
// the due date. Imogen has a Doula and no due date, so no window yet. Tamsin
// Reyes is due in 25 days with no Doula. Lucille Hartwell has Marisol and Joss
// on alternating days. Quinn Estrada has her own start rule
// and Tessa Moreau stays plainly Covered. Dee has changed the Practice's rule
// twice, so its Activity holds two entries.
async function seedOnCall(
	request: APIRequestContext,
	roster: Roster,
	today: string,
	tail: readonly ProvisionedClient[],
	camille: NamedEngagement
): Promise<{ imogen: NamedEngagement; tamsin: NamedEngagement }> {
	const { practiceId, owner, staff } = roster;
	const birth = (givenName: string, familyName: string) =>
		tail.find((client) => client.kind === 'birth' && client.givenName === givenName && client.familyName === familyName)!;
	const setDays = (engagementId: string, doulas: readonly { staffId: string; stretches: readonly { from?: string; to?: string }[] }[]) =>
		send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/on-call-days', { practiceId, engagementId }, owner, { doulas });
	const narrow = (engagementId: string, staffId: string, from: string | undefined, to: string | undefined) =>
		setDays(engagementId, [{ staffId, stretches: [{ from, to }] }]);
	const gap = (engagementId: string, body: object) =>
		send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/coverage-gaps', { practiceId, engagementId }, owner, body);

	const practiceRule = { startRule: 'gestational_week', startWeek: 37, graceDays: 14, changesAt: '08:00' };
	for (const startWeek of [38, 37]) {
		await send(request, 'PUT /api/practices/{practiceId}/on-call-settings', { practiceId }, staffNamed(staff, 'dee').headers, {
			...practiceRule,
			startWeek
		});
	}

	const morgan = birth('Morgan', 'Grier');
	const lena = staffNamed(staff, 'lena');
	const { offerId } = await sendOffer(
		request,
		roster,
		morgan,
		lena.staffId,
		45_000,
		"Backup for the birth, on call after Marisol's days, one prenatal Visit."
	);
	await send(request, 'POST /api/practices/{practiceId}/offers/{offerId}/accept', { practiceId, offerId }, lena.headers);
	await narrow(morgan.engagementId, staffNamed(staff, 'marisol').staffId, undefined, dayAfter(today, 10));
	await narrow(morgan.engagementId, lena.staffId, dayAfter(today, 11), undefined);
	await gap(morgan.engagementId, {
		staffId: staffNamed(staff, 'marisol').staffId,
		startsAt: instantAt(today, 3, 22, 0),
		endsAt: instantAt(today, 4, 14, 0),
		reason: 'Her daughter’s recital in Buffalo',
		coveringStaffId: lena.staffId
	});

	await narrow(birth('Casey', 'Estrada').engagementId, staffNamed(staff, 'rowan').staffId, undefined, dayAfter(today, 8));

	await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/on-call-rule', { practiceId, engagementId: birth('Quinn', 'Estrada').engagementId }, owner, {
		startRule: 'attachment_granted'
	});

	await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}', { practiceId, engagementId: camille.engagementId, staffId: staffNamed(staff, 'bethany').staffId }, owner);
	const coveredVisit = await scheduleVisit(request, roster, camille, staffNamed(staff, 'bethany').staffId, instantAfter(today, -21, 18));
	await send(request, 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/notes', { practiceId, engagementId: camille.engagementId, visitId: coveredVisit }, staffNamed(staff, 'bethany').headers, {
		notes: 'Covered for Priya, who was at a conference. Camille had a rough week: Braxton Hicks that kept her up two nights, and a call from her mother about coming to stay. We talked through which of the contractions are practice and which are not, and she wrote down the five-one-one rule on the fridge. She was calm and funny by the end. Priya has the notes.'
	});
	await narrow(camille.engagementId, staffNamed(staff, 'priya').staffId, undefined, dayAfter(today, 19));
	await narrow(camille.engagementId, staffNamed(staff, 'bethany').staffId, dayAfter(today, 20), undefined);

	await gap(camille.engagementId, {
		staffId: staffNamed(staff, 'priya').staffId,
		...tonight(new Date()),
		reason: 'At a wedding four hours away'
	});

	const imogen = await addClient(
		request,
		roster,
		today,
		{ givenName: 'Imogen', familyName: 'Okafor', kind: 'birth', dueInDays: 60 },
		{ doulaStaffId: staffNamed(staff, 'delia').staffId }
	);
	clearDueDate(imogen.engagementId);

	const tamsin = await addClient(request, roster, today, { givenName: 'Tamsin', familyName: 'Reyes', kind: 'birth', dueInDays: 25 });

	const marisol = staffNamed(staff, 'marisol');
	const joss = staffNamed(staff, 'joss');
	const lucille = await addClient(
		request,
		roster,
		today,
		{ givenName: 'Lucille', familyName: 'Hartwell', kind: 'birth', dueInDays: 16 },
		{ doulaStaffId: marisol.staffId }
	);
	await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}', { practiceId, engagementId: lucille.engagementId, staffId: joss.staffId }, owner);
	const everyOtherDayFrom = (first: number) =>
		Array.from({ length: Math.ceil((31 - first) / 2) }, (_, turn) => dayAfter(today, first + 2 * turn)).map((day) => ({ from: day, to: day }));
	await setDays(lucille.engagementId, [
		{ staffId: marisol.staffId, stretches: everyOtherDayFrom(-5) },
		{ staffId: joss.staffId, stretches: everyOtherDayFrom(-4) }
	]);
	return { imogen, tamsin };
}

async function addressFor(request: APIRequestContext, roster: Roster, client: ProvisionedClient): Promise<NamedEngagement> {
	const { givenName, familyName, kind } = client;
	const email = demoAddress(givenName, familyName);
	await send(request, 'PUT /api/practices/{practiceId}/clients/{clientId}', { practiceId: roster.practiceId, clientId: client.clientId }, roster.owner, {
		givenName,
		familyName,
		email,
		override: true
	});
	return { client: { givenName, familyName, kind }, clientId: client.clientId, engagementId: client.engagementId, email };
}

async function askToVoid(
	request: APIRequestContext,
	roster: Roster,
	engagement: NamedEngagement,
	asker: DoulaSession,
	reason: string
): Promise<string> {
	const { voidRequests } = await send(
		request,
		'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void-request',
		{ practiceId: roster.practiceId, engagementId: engagement.engagementId },
		asker.headers,
		{ reason }
	);
	return defined(voidRequests).find((each) => each.requestedBy === asker.staffId)!.id;
}

function voidContract(request: APIRequestContext, roster: Roster, engagement: NamedEngagement): Promise<unknown> {
	return send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void', { practiceId: roster.practiceId, engagementId: engagement.engagementId }, doulaOf(roster, 'dee').headers);
}

// A Contract book for an agency (#2749), beside Grace's Sent Contract from
// Priya's book: six Sent (two the Client has opened) and three Draft Contracts of different ages on
// Clients with no Contract yet, three void requests waiting on Dee and
// Renata, one the Owner declined, and two Contracts Dee voided after a
// request, one of them replaced by a new Draft. Its new Clients are
// postpartum with a Doula already, so the On call screen gains no row.
async function seedContractBook(
	request: APIRequestContext,
	roster: Roster,
	today: string,
	tail: readonly ProvisionedClient[],
	unsigned: { imogen: NamedEngagement; tamsin: NamedEngagement },
	imani: NamedEngagement
): Promise<void> {
	const { staff } = roster;
	const newClient = (givenName: string, familyName: string, doula: string) =>
		addClient(request, roster, today, { givenName, familyName, kind: 'postpartum' }, { doulaStaffId: staffNamed(staff, doula).staffId });
	let sentCount = 0;
	const sent = async (engagement: NamedEngagement, isOpened = false) => {
		let portal: Session | undefined;
		if (isOpened) {
			portal = await portalSessionFor(request, roster, engagement);
		} else {
			await invitePortal(request, roster, engagement);
		}
		sentCount += 1;
		await contractFor(request, roster, today, engagement, undefined, {
			sender: sentCount % 2 === 0 ? staffNamed(staff, 'dee').headers : undefined
		});
		if (portal !== undefined) {
			await send(request, 'POST /api/portal/engagements/{engagementId}/contract/open', { engagementId: engagement.engagementId }, portal);
		}
	};
	const waiting: { engagementId: string; days: number }[] = [];

	const reeseBishop = await addressFor(request, roster, defined(tail[0]));
	const reeseCalloway = await addressFor(request, roster, defined(tail[1]));
	const noelle = await newClient('Noelle', 'Ibarra', 'joss');
	for (const [engagement, days] of [
		[reeseBishop, 41],
		[reeseCalloway, 24],
		[unsigned.imogen, 9],
		[unsigned.tamsin, 5],
		[noelle, 2]
	] as const) {
		await sent(engagement, engagement === reeseBishop || engagement === unsigned.imogen);
		waiting.push({ engagementId: engagement.engagementId, days });
	}

	const talia = await newClient('Talia', 'Brandt', 'marisol');
	const june = await newClient('June', 'Okonkwo', 'bethany');
	await invitePortal(request, roster, june);
	for (const [engagement, days] of [
		[talia, 6],
		[june, 1]
	] as const) {
		await contractFor(request, roster, today, engagement, undefined, { send: false });
		waiting.push({ engagementId: engagement.engagementId, days });
	}

	const wrongCare = await newClient('Odalys', 'Reyes', 'aditi');
	await contractFor(request, roster, today, wrongCare, await portalSessionFor(request, roster, wrongCare));
	await askToVoid(request, roster, wrongCare, staffNamed(staff, 'aditi'), 'Odalys wants postpartum care only, not birth support. The Contract has the wrong care on it.');
	await voidContract(request, roster, wrongCare);
	await contractFor(request, roster, today, wrongCare, undefined, { send: false });

	const movedAway = await newClient('Willa', 'Sandoval', 'kimiko');
	await contractFor(request, roster, today, movedAway, await portalSessionFor(request, roster, movedAway));
	await askToVoid(request, roster, movedAway, staffNamed(staff, 'kimiko'), 'Willa moved to Arizona to be near her mother before we started. We will not be working together.');
	await voidContract(request, roster, movedAway);

	const priceDispute = await addressFor(request, roster, defined(tail[22]));
	const declinedId = await askToVoid(request, roster, priceDispute, staffNamed(staff, 'delia'), 'Harper asked for a lower price than the one on her Contract. Can we void it and start over?');
	await send(
		request,
		'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void-request/{requestId}/decline',
		{ practiceId: roster.practiceId, engagementId: priceDispute.engagementId, requestId: declinedId },
		roster.owner,
		{ reason: 'The price is the rate and she signed it. Offer her a payment plan on the Invoice instead.' }
	);

	const open: { engagement: NamedEngagement; asker: DoulaSession; reason: string; days: number }[] = [
		{
			engagement: imani,
			asker: staffNamed(staff, 'priya'),
			reason: 'Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her.',
			days: 1
		},
		{
			engagement: await addressFor(request, roster, defined(tail[3])),
			asker: staffNamed(staff, 'joss'),
			reason: 'Jamie changed from birth to postpartum-only care. The birth Contract is the wrong one.',
			days: 4
		},
		{
			engagement: await addressFor(request, roster, defined(tail[18])),
			asker: staffNamed(staff, 'rowan'),
			reason: 'This Contract was made for the wrong Quinn by mistake. Please void it.',
			days: 11
		}
	];
	const asked: { requestId: string; days: number }[] = [];
	for (const { engagement, asker, reason, days } of open) {
		asked.push({ requestId: await askToVoid(request, roster, engagement, asker, reason), days });
		waiting.push({ engagementId: engagement.engagementId, days: 60 });
	}
	backdateContracts(waiting);
	backdateContractNotices(waiting);
	backdateVoidRequests(asked);
}

// Four Sent Contracts, each with Remind withheld for a different reason
// (#2985), on Clients new to the book, each with a Doula. The reason is
// real in every row: the first has a reminder that keeps failing to send,
// the second Client lost her invite row, the third's invite lapsed, and
// the fourth's access was refused. A fifth Client was sent a Contract and
// then erased (written to the database: the erasure route needs a second
// factor the seed does not hold), which voided it (#2990). A merged Client
// is not here: a merge moves the Contract to the surviving record, so no
// tombstone holds a Sent Contract. "Emailed today" is every Contract Sent
// today, Grace's among them.
async function seedWithheldReminders(request: APIRequestContext, roster: Roster, today: string): Promise<void> {
	const { staff } = roster;
	const newClient = (givenName: string, familyName: string, doula: string) =>
		addClient(request, roster, today, { givenName, familyName, kind: 'postpartum' }, { doulaStaffId: staffNamed(staff, doula).staffId });
	const sent = async (engagement: NamedEngagement) => {
		await invitePortal(request, roster, engagement);
		await contractFor(request, roster, today, engagement, undefined);
	};

	const ines = await newClient('Ines', 'Valdez', 'marisol');
	const hollis = await newClient('Hollis', 'Teague', 'bethany');
	const aubrey = await newClient('Aubrey', 'Lindqvist', 'kimiko');
	const greta = await newClient('Greta', 'Novak', 'joss');
	const esperanza = await newClient('Esperanza', 'Cole', 'aditi');
	const days = [3, 8, 12, 15, 20];
	const book = [ines, hollis, aubrey, greta, esperanza];
	for (const engagement of book) await sent(engagement);

	backdateContracts(book.map(({ engagementId }, index) => ({ engagementId, days: defined(days[index]) })));
	backdateContractNotices(book.map(({ engagementId }, index) => ({ engagementId, days: defined(days[index]) })));
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/remind', { practiceId: roster.practiceId, engagementId: ines.engagementId }, roster.owner);
	backdateContractNotices([{ engagementId: ines.engagementId, days: 1 }]);
	holdQueuedReminders([ines.engagementId]);
	losePortalAccess([
		{ clientId: hollis.clientId, how: 'not_invited' },
		{ clientId: aubrey.clientId, how: 'invite_lost' },
		{ clientId: greta.clientId, how: 'no_access' },
		{ clientId: esperanza.clientId, how: 'erased' }
	]);
}

const at = (daysAgo: number, time: ThenInPracticeZone['time']): ThenInPracticeZone => ({ daysAgo, time });

// Camille Boyd's Engagement as the Engagement record should read it: started
// ten weeks ago, signed eight, paid a deposit, three Visits behind her and a
// thread of 35 Messages over the last nine weeks, one page and a few more. The Activity rows a later
// step made (Bethany from the due date, the narrowing, tonight's gap) are not
// listed, so they stay at the moment they were made.
function camilleHistory(engagementId: string): EngagementHistory {
	return {
		engagementId,
		startedAt: at(70, '11:05'),
		firstDoulaAttachedAt: at(70, '11:20'),
		portalInvitedAt: at(66, '14:10'),
		contract: { createdAt: at(65, '15:00'), sentAt: at(63, '10:30'), signedAt: at(56, '19:48') },
		activity: [
			{ action: 'engagement_created', nth: 1, at: at(70, '11:05') },
			{ action: 'visit_logged', nth: 1, at: at(70, '11:20') },
			{ action: 'doula_attached', nth: 1, at: at(70, '11:20:30') },
			{ action: 'portal_invite_sent', nth: 1, at: at(66, '14:10') },
			{ action: 'contract_created', nth: 1, at: at(65, '15:00') },
			{ action: 'contract_priced', nth: 1, at: at(65, '15:00:30') },
			{ action: 'contract_edited', nth: 1, at: at(65, '15:12') },
			{ action: 'contract_sent', nth: 1, at: at(63, '10:30') },
			{ action: 'portal_account_provisioned', nth: 1, at: at(63, '20:35') },
			{ action: 'contract_signed', nth: 1, at: at(56, '19:48') },
			{ action: 'invoice_raised', nth: 1, at: at(56, '20:05') },
			{ action: 'payment_recorded', nth: 1, at: at(CAMILLE_DEPOSIT_PAID_DAYS_AGO, '12:00') },
			{ action: 'invoice_paid', nth: 1, at: at(CAMILLE_DEPOSIT_PAID_DAYS_AGO, '12:00:30') },
			{ action: 'birth_plan_started', nth: 1, at: at(49, '14:00') },
			{ action: 'birth_plan_edited', nth: 1, at: at(49, '14:40') },
			{ action: 'visit_logged', nth: 2, at: at(49, '13:00') },
			{ action: 'visit_notes_edited', nth: 1, at: at(49, '15:10') },
			{ action: 'care_plan_started', nth: 1, at: at(42, '10:00') },
			{ action: 'care_plan_edited', nth: 1, at: at(42, '10:25') },
			{ action: 'visit_logged', nth: 3, at: at(35, '10:00') },
			{ action: 'care_phase_changed', nth: 1, at: at(35, '10:00:30') },
			{ action: 'birth_plan_edited', nth: 2, at: at(28, '11:30') },
			{ action: 'visit_notes_edited', nth: 2, at: at(28, '16:20') },
			{ action: 'visit_logged', nth: 4, at: at(21, '09:15') },
			{ action: 'care_plan_edited', nth: 2, at: at(21, '15:10') },
			{ action: 'invoice_raised', nth: 2, at: at(21, '10:30') },
			{ action: 'birth_plan_edited', nth: 3, at: at(14, '16:45') },
			{ action: 'visit_notes_edited', nth: 3, at: at(14, '17:05') },
			{ action: 'visit_notes_edited', nth: 4, at: at(14, '20:30') },
			{ action: 'visit_logged', nth: 5, at: at(5, '08:30') }
		],
		messages: [
			...CAMILLE_EARLIER_MESSAGES.map(({ daysAgo, time }) => at(daysAgo, time)),
			at(21, '10:12'),
			at(20, '19:48'),
			at(19, '08:30'),
			at(14, '21:15'),
			at(13, '07:55'),
			at(13, '12:40'),
			at(12, '18:05'),
			at(3, '09:22')
		],
		visits: [
			{ loggedAt: at(70, '11:20') },
			{ loggedAt: at(49, '13:00'), scheduledAt: at(49, '13:00') },
			{ loggedAt: at(35, '10:00'), scheduledAt: at(28, '14:00') },
			{ loggedAt: at(21, '09:15'), scheduledAt: at(14, '15:00') }
		],
		plans: {
			birth_plan: { startedAt: at(49, '14:00'), changedAt: at(14, '16:45') },
			care_plan: { startedAt: at(42, '10:00'), changedAt: at(21, '15:10') }
		},
		invoices: [
			{ raisedAt: at(56, '20:05'), dueAt: at(42, '20:05'), paidAt: at(CAMILLE_DEPOSIT_PAID_DAYS_AGO, '12:00') },
			{ raisedAt: at(21, '10:30'), dueAt: at(-14, '17:00') }
		]
	};
}

// Raised last, so the Invoice numbers of the rest of the book stay as they
// are: Camille's balance, due in two weeks, then her whole history moved back
// to the weeks it belongs to (backdateEngagementHistory), then one Client
// with no Contract yet, which the record page reads differently.
async function seedCamilleHistory(request: APIRequestContext, roster: Roster, today: string, camille: NamedEngagement): Promise<void> {
	await raiseInvoice(request, roster, camille, { dueOn: dayAfter(today, 14) });
	backdateEngagementHistory(camilleHistory(camille.engagementId));
	await addClient(request, roster, today, { givenName: 'Ingrid', familyName: 'Larsen', kind: 'postpartum' }, { doulaStaffId: doulaOf(roster, 'joss').staffId });
}

const TAMSIN_START_NOTE =
	'Tamsin called after her sister, a past Client, gave her our number. Due early January, a first baby, and she wants a doula she can meet before she signs anything.\n\nShe works nights as a nurse and sleeps until two, so mornings are bad for a call. Her partner, Eli, travels and may miss the birth. She asked what happens if the doula we match her with is already at another birth.';
const DECLINE_REASON =
	'I am already on call for two births that month, and the second is a planned home birth an hour south of the city. If either one runs long, Tamsin would be the one who goes without. Ask me again for anything from mid-February.';
const IMOGEN_START_NOTE = 'No due date yet: she is waiting on a dating scan. Delia met her at the library group.';

// The states the Engagement record shows that the book above does not hold
// (#3100), each on a named Engagement so a walk of every pane needs no
// hand-made data: Tamsin Reyes, with no Doula, holds six Offers (two
// declined, two lapsed, one taken back, one open) and a long start note;
// Imogen Okafor holds a short one; Morgan Grier's fee to Lena is paid, and
// Reese Bishop's stays unpaid, and Morgan's Contract includes 20 postpartum hours
// (seedInvoiceBook); Avery Grier's outcome was never learned;
// Morgan Calloway's postpartum nights run past one page of Visits.
async function seedWalkStates(
	request: APIRequestContext,
	roster: Roster,
	today: string,
	tail: readonly ProvisionedClient[],
	unsigned: { imogen: NamedEngagement; tamsin: NamedEngagement }
): Promise<void> {
	const { practiceId, owner, staff } = roster;
	const named = (kind: ProvisionedClient['kind'], givenName: string, familyName: string) =>
		tail.find((client) => client.kind === kind && client.givenName === givenName && client.familyName === familyName)!;

	const { tamsin, imogen } = unsigned;
	const tamsinWork = { engagementId: tamsin.engagementId, givenName: 'Tamsin', dueDate: dayAfter(today, 25) };
	const offer = (member: DoulaSession) => sendOffer(request, roster, tamsinWork, member.staffId, 45_000);
	const declined = async (member: DoulaSession, reason?: string) => {
		const { offerId } = await offer(member);
		await send(request, 'POST /api/practices/{practiceId}/offers/{offerId}/decline', { practiceId, offerId }, member.headers, reason === undefined ? undefined : { reason });
	};
	await declined(staffNamed(staff, 'fern'), DECLINE_REASON);
	await declined(staffNamed(staff, 'yolanda'));
	const { offerId: firstLapsed } = await offer(staffNamed(staff, 'trish'));
	const { offerId: takenBack } = await offer(staffNamed(staff, 'lena'));
	await send(request, 'POST /api/practices/{practiceId}/offers/{offerId}/withdraw', { practiceId, offerId: takenBack }, owner);
	const { offerId: secondLapsed } = await offer(staffNamed(staff, 'fern'));
	await offer(staffNamed(staff, 'yolanda'));
	lapseOffers([firstLapsed, secondLapsed]);

	seedStartNotes([
		{ engagementId: tamsin.engagementId, note: TAMSIN_START_NOTE },
		{ engagementId: imogen.engagementId, note: IMOGEN_START_NOTE }
	]);

	const morgan = named('birth', 'Morgan', 'Grier');
	const { items } = await send(request, 'GET /api/practices/{practiceId}/engagements/{engagementId}/doula-fees', { practiceId, engagementId: morgan.engagementId }, owner);
	await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/doula-fees/{attachmentId}/payments', { practiceId, engagementId: morgan.engagementId, attachmentId: defined(items[0]).attachmentId }, owner, {
		method: 'check',
		note: 'Check 2041',
		paidOn: today
	});

	await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/birth-outcome', { practiceId, engagementId: named('birth', 'Avery', 'Grier').engagementId }, owner, {
		birthOutcome: 'unknown'
	});

	const calloway = named('postpartum', 'Morgan', 'Calloway');
	for (let night = 1; night <= 31; night++) {
		await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/visits', { practiceId, engagementId: calloway.engagementId }, owner, {
			staffId: staffNamed(staff, 'bethany').staffId,
			scheduledAt: instantAfter(today, -night, 22)
		});
	}
}

const CLIENT_QUESTIONS = [
	{ id: 'birth-setting', type: 'section_header', label: 'Birth setting' },
	{ id: 'planned-setting', type: 'single_select', label: 'Planned birth setting', options: ['Hospital', 'Birth center', 'Home', 'Not sure yet'] },
	{ id: 'care-provider', type: 'short_text', label: 'Care provider' },
	{ id: 'at-the-birth', type: 'multi_select', label: 'Who will be at the birth', options: ['Partner', 'Mother', 'Sister', 'Friend'] },
	{ id: 'good-to-know', type: 'section_header', label: 'Good to know' },
	{ id: 'partner', type: 'short_text', label: 'Partner’s name' },
	{ id: 'allergies', type: 'long_text', label: 'Allergies' },
	{ id: 'pets', type: 'checkbox', label: 'Pets at home' },
	{ id: 'found-us', type: 'single_select', label: 'How you found us', options: ['A friend', 'Your care provider', 'Online search', 'Social media'] },
	{ id: 'pharmacy', type: 'short_text', label: 'Preferred pharmacy' }
];

interface ClientFacts {
	givenName: string;
	familyName: string;
	preferredName: string;
	email: string;
	phone: string;
	addressLine1: string;
	addressLine2: string;
	addressLocality: string;
	addressRegion: string;
	addressPostalCode: string;
	dateOfBirth: string;
	fieldValues: Record<string, unknown>;
}

type ClientRead = Pick<ClientDetail, Exclude<keyof ClientFacts, 'fieldValues'> | 'id' | 'resolvedFields'>;

const NO_FACTS: ClientFacts = {
	givenName: '',
	familyName: '',
	preferredName: '',
	email: '',
	phone: '',
	addressLine1: '',
	addressLine2: '',
	addressLocality: '',
	addressRegion: '',
	addressPostalCode: '',
	dateOfBirth: '',
	fieldValues: {}
};

const FACT_KEYS = (Object.keys(NO_FACTS) as (keyof ClientFacts)[]).filter(
	(key): key is Exclude<keyof ClientFacts, 'fieldValues'> => key !== 'fieldValues'
);

async function createClient(
	request: APIRequestContext,
	roster: Roster,
	by: Record<string, string>,
	facts: Partial<ClientFacts> & Pick<ClientFacts, 'givenName' | 'familyName'>,
	isOverride = false
): Promise<string> {
	const { id } = await send(request, 'POST /api/practices/{practiceId}/clients', { practiceId: roster.practiceId }, by, {
		...NO_FACTS,
		...facts,
		override: isOverride
	});
	return id;
}

async function readClient(request: APIRequestContext, roster: Roster, clientId: string): Promise<ClientRead> {
	const read = await send(request, 'GET /api/practices/{practiceId}/clients/{clientId}', { practiceId: roster.practiceId, clientId }, roster.owner);
	if (!('givenName' in read)) throw new Error(`demo seed: the Client ${clientId} was merged into ${read.mergedInto}`);
	return read;
}

async function changeClient(
	request: APIRequestContext,
	roster: Roster,
	by: Record<string, string>,
	clientId: string,
	changes: Partial<ClientFacts>
): Promise<void> {
	const read = await readClient(request, roster, clientId);
	const held = Object.fromEntries(FACT_KEYS.map((key) => [key, read[key]]));
	const fieldValues = Object.fromEntries(read.resolvedFields.filter((field) => field.value !== undefined).map((field) => [field.fieldId, field.value]));
	await send(request, 'PUT /api/practices/{practiceId}/clients/{clientId}', { practiceId: roster.practiceId, clientId }, by, {
		...NO_FACTS,
		...held,
		fieldValues,
		...changes,
		override: true
	});
}

async function askForWork(
	request: APIRequestContext,
	roster: Roster,
	by: Record<string, string>,
	clientId: string,
	kind: 'birth' | 'postpartum',
	dueDate?: string
): Promise<string> {
	const { requestId } = await send(
		request,
		'POST /api/practices/{practiceId}/clients/{clientId}/engagement-requests',
		{ practiceId: roster.practiceId, clientId },
		by,
		{ kind, ...(dueDate !== undefined && { dueDate }) }
	);
	return requestId;
}

async function completeWork(
	request: APIRequestContext,
	roster: Roster,
	engagementId: string,
	pregnancyEndedOn: string
): Promise<void> {
	await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/birth-outcome', { practiceId: roster.practiceId, engagementId }, roster.owner, { birthOutcome: 'live_birth', pregnancyEndedOn });
	await send(request, 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/status', { practiceId: roster.practiceId, engagementId }, roster.owner, { status: 'completed', endingReason: 'care_complete' });
}

const ROSALIND_CHANGES = 36;
const ROSALIND_STREETS = ['41 Alexander Street', '212 Park Avenue', '9 Rutgers Street', '1350 East Avenue', '77 Culver Road', '15 Sherwood Drive'];
const ROSALIND_NAMES = ['Roz', 'Rosa', 'Rosie', 'Lindy'];
const ROSALIND_POSTAL_CODES = ['14607', '14620', '14618', '14610', '14609', '14611'];

const ROSALIND_CHANGE_KINDS: readonly ((index: number, round: number) => Partial<ClientFacts>)[] = [
	(_, round) => ({ addressLine1: ROSALIND_STREETS[round], addressLocality: 'Rochester', addressRegion: 'NY' }),
	(index) => ({ phone: `(585) 555-0${300 + index}` }),
	(_, round) => ({ preferredName: ROSALIND_NAMES[round % ROSALIND_NAMES.length] }),
	(_, round) => ({ addressLine2: `Apt ${round + 2}` }),
	(_, round) => ({ email: `rosalind.quigley${round}@${SEED_DOMAIN}` }),
	(_, round) => ({ addressPostalCode: ROSALIND_POSTAL_CODES[round] })
];

const rosalindChange = (index: number): Partial<ClientFacts> =>
	defined(ROSALIND_CHANGE_KINDS[index % ROSALIND_CHANGE_KINDS.length])(index, Math.floor(index / ROSALIND_CHANGE_KINDS.length));

// The states the Client record and Client search draw that the book above does
// not hold, each on a Client of its own. Alma Sutherland's two Contracts and
// two Invoices, and the Clients added here, do move the Contracts and
// Invoices books and the Clients list's counts. New Engagements are written to
// the database and not approved through the BFF, because every approval
// spends a Credit and the Practice holds one.
async function seedClientRecordStates(
	request: APIRequestContext,
	roster: Roster,
	today: string,
	book: { camille: NamedEngagement; tessa: NamedEngagement; imani: NamedEngagement }
): Promise<void> {
	const { practiceId, owner, ownerStaffId, staff } = roster;
	const priya = doulaOf(roster, 'priya');
	const dee = doulaOf(roster, 'dee');
	const putQuestions = (fields: readonly object[]) =>
		send(request, 'PUT /api/practices/{practiceId}/client-field-template', { practiceId }, owner, { fields });
	const startWork = (clientId: string, kind: 'birth' | 'postpartum', status: 'intake' | 'active', startedAt: ThenInPracticeZone, requestedBy = priya.staffId, decidedBy = ownerStaffId) =>
		seedWorkStarted({ practiceId, clientId, kind, status, requestedBy, decidedBy, startedAt });

	await putQuestions(CLIENT_QUESTIONS);

	// Camille Boyd: her person fields, changed by different Staff over ten weeks.
	const camilleId = book.camille.clientId;
	const camilleStart = await send(
		request,
		'GET /api/practices/{practiceId}/clients/{clientId}/activity',
		{ practiceId: roster.practiceId, clientId: camilleId },
		roster.owner
	);
	const camilleRequestId = camilleStart.items.find((row) => row.request)!.request!.requestId;
	await changeClient(request, roster, owner, camilleId, {
		phone: '(585) 555-0124',
		addressLine1: '418 Meigs Street',
		addressLocality: 'Rochester',
		addressRegion: 'NY',
		addressPostalCode: '14607',
		dateOfBirth: '1992-06-18'
	});
	await changeClient(request, roster, priya.headers, camilleId, { preferredName: CAMILLE_PREFERRED_NAME });
	await changeClient(request, roster, priya.headers, camilleId, {
		fieldValues: {
			'planned-setting': 'Hospital',
			'care-provider': 'Dr. Joan Whitaker, Highland Midwives',
			'at-the-birth': ['Partner', 'Sister'],
			partner: 'Marcus',
			allergies: 'Penicillin. Latex gloves too.',
			pets: true,
			'found-us': 'A friend',
			pharmacy: 'Wegmans on Monroe Avenue'
		}
	});
	await changeClient(request, roster, owner, camilleId, { addressLine2: 'Apt 2' });
	await changeClient(request, roster, dee.headers, camilleId, { phone: '(585) 555-0142' });
	await putQuestions(CLIENT_QUESTIONS.map((field) => (field.id === 'pharmacy' ? { ...field, archived: true } : field)));
	backdateClients([
		{
			clientId: camilleId,
			addedAt: at(70, '11:04'),
			activity: [at(70, '11:04'), at(63, '14:20'), at(41, '10:15'), at(30, '16:40'), at(9, '13:05'), at(1, '17:20')]
		}
	]);
	backdateEngagementRequests([{ requestId: camilleRequestId, requestedAt: at(70, '11:05'), decidedAt: at(70, '11:05') }]);

	await changeClient(request, roster, priya.headers, book.tessa.clientId, {
		fieldValues: {
			'planned-setting': 'Birth center',
			'care-provider': 'Genesee Midwives',
			partner: 'Jordan',
			pets: false,
			'found-us': 'Your care provider'
		}
	});
	await changeClient(request, roster, priya.headers, book.imani.clientId, {
		fieldValues: {
			'planned-setting': 'Hospital',
			partner: 'Devon',
			allergies: 'None known.',
			'at-the-birth': ['Partner']
		}
	});

	const putOn = (engagementId: string, doula: DoulaSession) =>
		send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}', { practiceId, engagementId, staffId: doula.staffId }, owner);

	// A returning Client. Her birth care finished a year ago: Aditi was on it, the
	// Contract is signed, the deposit paid and the balance, raised after the
	// birth, never was. Her postpartum care is open in intake with Charlene, the
	// Contract sent and not signed, no Invoice yet.
	const alma = await createClient(request, roster, owner, {
		givenName: 'Alma',
		familyName: 'Sutherland',
		email: demoAddress('Alma', 'Sutherland'),
		phone: '(585) 555-0176'
	});
	const almaCare = (engagementId: string, kind: 'birth' | 'postpartum'): NamedEngagement => ({
		client: { givenName: 'Alma', familyName: 'Sutherland', kind },
		clientId: alma,
		engagementId,
		email: demoAddress('Alma', 'Sutherland')
	});
	const almaBirth = almaCare(startWork(alma, 'birth', 'active', at(425, '10:00')), 'birth');
	await putOn(almaBirth.engagementId, staffNamed(staff, 'aditi'));
	await contractFor(request, roster, today, almaBirth, await portalSessionFor(request, roster, almaBirth), {
		startsOn: dayAfter(today, -420),
		endsOn: dayAfter(today, -330)
	});
	const almaDeposit = await raiseInvoice(request, roster, almaBirth, { amountCents: 125_000 });
	await send(request, 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments', { practiceId, invoiceId: almaDeposit }, owner, {
		method: 'bank_transfer',
		note: 'Deposit, bank transfer',
		paidOn: dayAfter(today, -410)
	});
	await raiseInvoice(request, roster, almaBirth);
	await completeWork(request, roster, almaBirth.engagementId, dayAfter(today, -380));
	backdateEngagementEnd(almaBirth.engagementId, at(370, '15:30'));
	backdateEngagementHistory({
		engagementId: almaBirth.engagementId,
		startedAt: at(425, '10:00'),
		firstDoulaAttachedAt: at(425, '10:20'),
		portalInvitedAt: at(424, '09:30'),
		contract: { createdAt: at(423, '11:00'), sentAt: at(422, '09:15'), signedAt: at(420, '18:40') },
		activity: [
			{ action: 'doula_attached', nth: 1, at: at(425, '10:20:30') },
			{ action: 'portal_invite_sent', nth: 1, at: at(424, '09:30') },
			{ action: 'contract_created', nth: 1, at: at(423, '11:00') },
			{ action: 'contract_priced', nth: 1, at: at(423, '11:00:30') },
			{ action: 'contract_edited', nth: 1, at: at(423, '11:12') },
			{ action: 'contract_sent', nth: 1, at: at(422, '09:15') },
			{ action: 'portal_account_provisioned', nth: 1, at: at(421, '20:10') },
			{ action: 'contract_signed', nth: 1, at: at(420, '18:40') },
			{ action: 'invoice_raised', nth: 1, at: at(420, '19:00') },
			{ action: 'payment_recorded', nth: 1, at: at(410, '12:00') },
			{ action: 'invoice_paid', nth: 1, at: at(410, '12:00:30') },
			{ action: 'invoice_raised', nth: 2, at: at(369, '09:00') }
		],
		messages: [],
		visits: [],
		plans: {},
		invoices: [
			{ raisedAt: at(420, '19:00'), dueAt: at(406, '19:00'), paidAt: at(410, '12:00') },
			{ raisedAt: at(369, '09:00'), dueAt: at(339, '09:00') }
		]
	});
	const almaPostpartum = almaCare(startWork(alma, 'postpartum', 'intake', at(12, '14:10'), priya.staffId, dee.staffId), 'postpartum');
	await putOn(almaPostpartum.engagementId, staffNamed(staff, 'charlene'));
	await contractFor(request, roster, today, almaPostpartum, undefined, { startsOn: dayAfter(today, -11), endsOn: dayAfter(today, 60) });
	backdateEngagementHistory({
		engagementId: almaPostpartum.engagementId,
		startedAt: at(12, '14:10'),
		firstDoulaAttachedAt: at(12, '14:30'),
		contract: { createdAt: at(11, '10:00'), sentAt: at(11, '10:30') },
		activity: [
			{ action: 'doula_attached', nth: 1, at: at(12, '14:30:30') },
			{ action: 'contract_created', nth: 1, at: at(11, '10:00') },
			{ action: 'contract_priced', nth: 1, at: at(11, '10:00:30') },
			{ action: 'contract_edited', nth: 1, at: at(11, '10:12') },
			{ action: 'contract_sent', nth: 1, at: at(11, '10:30') }
		],
		messages: [],
		visits: [],
		plans: {},
		invoices: []
	});
	backdateClients([{ clientId: alma, addedAt: at(425, '09:40'), activity: [at(425, '09:40')] }]);

	// Clients with no care: Dana's number is the digits alone, Priscilla's record a name and an email.
	await createClient(request, roster, owner, { givenName: 'Dana', familyName: 'Pruitt', phone: '5855550163' });
	await createClient(request, roster, owner, {
		givenName: 'Priscilla',
		familyName: 'Okoye',
		email: demoAddress('Priscilla', 'Okoye')
	});

	// Priya asked for both kinds of work for Joanna Ferreira, and neither is decided.
	const joanna = await createClient(request, roster, priya.headers, {
		givenName: 'Joanna',
		familyName: 'Ferreira',
		email: demoAddress('Joanna', 'Ferreira'),
		phone: '585-555-0184'
	});
	const joannaBirth = await askForWork(request, roster, priya.headers, joanna, 'birth', dayAfter(today, 75));
	await askForWork(request, roster, priya.headers, joanna, 'postpartum');
	backdateEngagementRequests([{ requestId: joannaBirth, requestedAt: at(2, '09:40') }]);

	// Lucia Montague: one request refused, one withdrawn, one approved by Dee.
	const lucia = await createClient(request, roster, priya.headers, {
		givenName: 'Lucia',
		familyName: 'Montague',
		email: demoAddress('Lucia', 'Montague'),
		phone: '+15855550191'
	});
	const refused = await askForWork(request, roster, priya.headers, lucia, 'birth', dayAfter(today, 120));
	await send(request, 'POST /api/practices/{practiceId}/engagement-requests/{requestId}/refuse', { practiceId, requestId: refused }, owner, {
		reason: 'Her due date is past the four months we take bookings for. Ask again in the new year.'
	});
	const withdrawn = await askForWork(request, roster, priya.headers, lucia, 'postpartum');
	await send(request, 'POST /api/practices/{practiceId}/engagement-requests/{requestId}/withdraw', { practiceId, requestId: withdrawn }, priya.headers);
	startWork(lucia, 'postpartum', 'intake', at(11, '13:30'), priya.staffId, dee.staffId);
	backdateEngagementRequests([
		{ requestId: refused, requestedAt: at(20, '10:05'), decidedAt: at(19, '09:15') },
		{ requestId: withdrawn, requestedAt: at(18, '15:20'), decidedAt: at(18, '16:45') }
	]);
	backdateClients([{ clientId: lucia, addedAt: at(20, '10:00'), activity: [at(20, '10:00')] }]);

	// Two records for one person, merged. The survivor has been kept up by
	// several Staff over three years, 36 changes, so her Activity runs past a page.
	const rosalind = await createClient(request, roster, owner, {
		givenName: 'Rosalind',
		familyName: 'Quigley',
		email: demoAddress('Rosalind', 'Quigley')
	});
	const keepers = [owner, priya.headers, dee.headers, staffNamed(staff, 'joss').headers, staffNamed(staff, 'marisol').headers, staffNamed(staff, 'bethany').headers, staffNamed(staff, 'aditi').headers];
	const rosalindMoments: ThenInPracticeZone[] = [at(1095, '09:10')];
	for (let index = 0; index < ROSALIND_CHANGES; index++) {
		await changeClient(request, roster, defined(keepers[index % keepers.length]), rosalind, rosalindChange(index));
		const time = `${9 + ((index * 5) % 9)}:${String((index * 17) % 60).padStart(2, '0')}` as ThenInPracticeZone['time'];
		rosalindMoments.push(at(1085 - index * 30, time));
	}
	rosalindMoments.push(at(2, '10:05'));
	const rosalindAgain = await createClient(
		request,
		roster,
		priya.headers,
		{ givenName: 'Rosalind', familyName: 'Quigley', phone: '(585) 555-0133', dateOfBirth: '1990-11-02' },
		true
	);
	const absorbedRecord = await readClient(request, roster, rosalindAgain);
	const { id: survivor, mergedFrom } = await send(
		request,
		'POST /api/practices/{practiceId}/clients/{clientId}/merge',
		{ practiceId, clientId: rosalindAgain },
		owner,
		{ ...NO_FACTS, ...absorbedRecord, fieldValues: {}, otherClientId: rosalind }
	);
	backdateClients([
		{ clientId: survivor, addedAt: at(1095, '09:10'), activity: rosalindMoments },
		{ clientId: mergedFrom, addedAt: at(22, '15:45'), activity: [at(22, '15:45'), at(2, '10:05')], mergedAt: at(2, '10:05') }
	]);

	// The portal invitation, three ways it does not end in an accepted Client.
	const invited = async (givenName: string, familyName: string): Promise<{ engagement: NamedEngagement; clientId: string }> => {
		const clientId = await createClient(request, roster, owner, { givenName, familyName, email: demoAddress(givenName, familyName) });
		const engagementId = startWork(clientId, 'postpartum', 'intake', at(20, '11:00'), priya.staffId, dee.staffId);
		const engagement: NamedEngagement = { client: { givenName, familyName, kind: 'postpartum' }, clientId, engagementId, email: demoAddress(givenName, familyName) };
		await invitePortal(request, roster, engagement);
		return { engagement, clientId };
	};
	const bounced = await invited('Brielle', 'Tran');
	const blocked = await invited('Imelda', 'Vance');
	const waiting = await invited('Ruthanne', 'Kowalczyk');
	setPortalInviteDelivery([bounced.clientId, blocked.clientId], 'bounced');
	setPortalInviteDelivery([waiting.clientId], 'sent');
	suppressEmail(blocked.engagement.email);

	// Two Clients who share a name, and one found only by the name she goes by.
	const nadine = await createClient(request, roster, owner, {
		givenName: 'Nadine',
		familyName: 'Pereira',
		email: demoAddress('Nadine', 'Pereira'),
		dateOfBirth: '1989-03-14'
	});
	const nadineBirth = startWork(nadine, 'birth', 'active', at(560, '10:30'));
	await putOn(nadineBirth, staffNamed(staff, 'delia'));
	await completeWork(request, roster, nadineBirth, dayAfter(today, -500));
	backdateEngagementEnd(nadineBirth, at(490, '14:00'));
	backdateDoulaAttached(nadineBirth, at(560, '10:50'));
	const nadinePostpartum = startWork(nadine, 'postpartum', 'active', at(485, '09:30'));
	await putOn(nadinePostpartum, staffNamed(staff, 'kimiko'));
	await completeWork(request, roster, nadinePostpartum, dayAfter(today, -500));
	backdateEngagementEnd(nadinePostpartum, at(440, '16:10'));
	backdateDoulaAttached(nadinePostpartum, at(485, '09:50'));
	backdateClients([{ clientId: nadine, addedAt: at(570, '09:00'), activity: [at(570, '09:00')] }]);
	const nadineAgain = await createClient(
		request,
		roster,
		priya.headers,
		{ givenName: 'Nadine', familyName: 'Pereira', phone: '(585) 555-0158', dateOfBirth: '1994-08-02' },
		true
	);
	const nadineNewCare = startWork(nadineAgain, 'postpartum', 'intake', at(20, '11:40'), priya.staffId, dee.staffId);
	await putOn(nadineNewCare, staffNamed(staff, 'rowan'));
	backdateDoulaAttached(nadineNewCare, at(20, '12:00'));
	backdateClients([{ clientId: nadineAgain, addedAt: at(21, '10:05'), activity: [at(21, '10:05')] }]);
	await createClient(request, roster, owner, {
		givenName: 'Evangeline',
		familyName: 'Rutherford',
		preferredName: 'Zuri',
		email: demoAddress('Evangeline', 'Rutherford')
	});

	// Staff-only Notes on the person: Alma's three, the last corrected after it was written, and Camille's one.
	const addNote = (doula: Session, clientId: string, body: string) =>
		send(request, 'POST /api/practices/{practiceId}/clients/{clientId}/notes', { practiceId, clientId }, doula, { body });
	await addNote(
		staffNamed(staff, 'aditi').headers,
		alma,
		'Thirty-one hours, ending in the hospital. Alma wanted her sister in the room and the lights low, and the unit could not always give her that. For next time she asked that whoever is with her says so out loud at the start, early, before it gets hard. She would rather not be asked to rate her pain.'
	);
	await addNote(
		dee.headers,
		alma,
		'Texts reach her; calls go to voicemail. Early afternoon, while the baby naps, is best. Her sister Maribel is her backup contact and knows about the care.'
	);
	const almaStart = await addNote(
		owner,
		alma,
		'Postpartum care starts with Charlene. Alma wants a gentle start, no new routines the first week. She said she felt rushed at the hospital and wants this to feel different.'
	);
	await send(request, 'PATCH /api/practices/{practiceId}/clients/{clientId}/notes/{noteId}', { practiceId, clientId: alma, noteId: almaStart.id }, owner, {
		body: 'Postpartum care starts with Charlene. Alma wants a gentle start, no new routines the first week. She said she felt rushed at the hospital and wants this to feel different. Maribel is there the first two Tuesdays, so plan around her.'
	});
	backdateClientNotes(alma, [
		{ writtenAt: at(376, '16:10') },
		{ writtenAt: at(120, '13:25') },
		{ writtenAt: at(13, '09:30'), changedAt: at(11, '15:05') }
	]);
	await addNote(
		priya.headers,
		camilleId,
		'Marcus should be in the room for any Visit about feeding. Penicillin allergy is on her record; she also reacts to latex gloves, so say so to anyone who comes.'
	);
	backdateClientNotes(camilleId, [{ writtenAt: at(30, '10:30') }]);

	// A Client erased on request, with nothing owed.
	const colette = await createClient(request, roster, owner, {
		givenName: 'Colette',
		familyName: 'Brandvold',
		email: demoAddress('Colette', 'Brandvold')
	});
	backdateClients([{ clientId: colette, addedAt: at(40, '10:00'), activity: [at(40, '10:00')] }]);
	eraseClientRecord(practiceId, colette, ownerStaffId, at(9, '11:15'));

	// Twenty-five Clients of one family name, so a search for it runs past one page of 20.
	const hargroves = [];
	for (const [index, givenName] of HARGROVE_GIVEN_NAMES.entries()) {
		const clientId = await createClient(request, roster, owner, {
			givenName,
			familyName: 'Hargrove',
			...(index % 3 === 0 && { email: demoAddress(givenName, 'Hargrove') }),
			...(index % 4 === 0 && { phone: `(585) 555-02${String(index).padStart(2, '0')}` })
		});
		const care = HARGROVE_CARE[givenName];
		if (care) startWork(clientId, care, 'intake', at(20, '11:00'), priya.staffId, dee.staffId);
		hargroves.push({ clientId, addedAt: at(30 + index, '10:00'), activity: [at(30 + index, '10:00')] });
	}
	backdateClients(hargroves);

	// Odette Fairweather typed twice: the first record has her birth care, a Contract and a phone; the second came later with no care and a different phone, an email and one answer the first lacks.
	const odette = await createClient(request, roster, owner, {
		givenName: 'Odette',
		familyName: 'Fairweather',
		phone: '(585) 555-0147',
		dateOfBirth: '1991-04-09',
		fieldValues: { 'care-provider': 'Dr. Lena Oyelaran, Strong Midwives' }
	});
	const odetteBirthId = startWork(odette, 'birth', 'active', at(140, '10:00'));
	await putOn(odetteBirthId, staffNamed(staff, 'rowan'));
	await contractFor(
		request,
		roster,
		today,
		{ client: { givenName: 'Odette', familyName: 'Fairweather', kind: 'birth' }, clientId: odette, engagementId: odetteBirthId, email: '' },
		undefined,
		{ send: false, startsOn: dayAfter(today, -120), endsOn: dayAfter(today, 60) }
	);
	backdateDoulaAttached(odetteBirthId, at(140, '10:20'));
	const odetteAgain = await createClient(
		request,
		roster,
		priya.headers,
		{
			givenName: 'Odette',
			familyName: 'Fairweather',
			phone: '(585) 555-0188',
			email: demoAddress('Odette', 'Fairweather'),
			dateOfBirth: '1991-04-09',
			fieldValues: { 'found-us': 'A friend' }
		},
		true
	);
	backdateClients([
		{ clientId: odette, addedAt: at(150, '09:30'), activity: [at(150, '09:30')] },
		{ clientId: odetteAgain, addedAt: at(4, '14:20'), activity: [at(4, '14:20')] }
	]);
}

const HARGROVE_GIVEN_NAMES = [
	'Anneliese', 'Bronwyn', 'Cordelia', 'Dalila', 'Elspeth', 'Freya', 'Giselle', 'Harriet', 'Ilse', 'Jocelyn', 'Kaveri', 'Lorena', 'Matilda',
	'Noor', 'Ottilie', 'Pilar', 'Rhiannon', 'Saoirse', 'Thalia', 'Ursula', 'Vesna', 'Winifred', 'Xiomara', 'Yara', 'Zelda'
];
const HARGROVE_CARE: Record<string, 'birth' | 'postpartum' | undefined> = { Bronwyn: 'birth', Harriet: 'postpartum', Saoirse: 'postpartum' };

const ERASE_OWNER = { givenName: 'Marguerite', familyName: 'Ellison', practiceName: 'Willowbrook Doula Circle' };
const ERASE_CLIENTS = [
	{ givenName: 'Corinne', familyName: 'Delacroix' },
	{ givenName: 'Philippa', familyName: 'Navarro' }
];

/**
The Owner who can reach the Erase confirm step, and the session that carries her second factor.
*/
export interface EraseOwner {
	name: string;
	email: string;
	practiceName: string;
	practiceUrl: string;
	clientUrl: string;
	cookieValue: string;
}

// A small second Practice with no care and no money, so erasing a Client there changes nothing a round of Rooted walks. Its Owner is enrolled with the emulator's phone factor and her session minted off the token that carries it: the emulator has no TOTP, and the /login form answers TOTP only, so the session is handed over as a cookie (mfa.ts says why).
async function seedEraseOwner(request: APIRequestContext): Promise<EraseOwner> {
	const email = demoAddress(ERASE_OWNER.givenName, ERASE_OWNER.familyName);
	const founded = await signUpPractice(request, { email, ...ERASE_OWNER, workState: 'NY' });
	const clientIds: string[] = [];
	// One at a time, so ids are handed out in the same order on every run.
	for (const client of ERASE_CLIENTS) {
		const { id } = await send(request, 'POST /api/practices/{practiceId}/clients', { practiceId: founded.practiceId }, founded.owner, {
			...NO_FACTS,
			...client,
			email: demoAddress(client.givenName, client.familyName),
			override: false
		});
		clientIds.push(id);
	}
	const enrolled = await signInEnrolled(request, founded.idToken, localIdOf(founded.idToken));
	const practiceUrl = `${DEV_SERVER_ORIGIN}/practices/${founded.practiceId}`;
	return {
		name: `${ERASE_OWNER.givenName} ${ERASE_OWNER.familyName}`,
		email,
		practiceName: ERASE_OWNER.practiceName,
		practiceUrl,
		clientUrl: `${practiceUrl}/clients/${defined(clientIds[0])}`,
		cookieValue: enrolled.Cookie.replace('__session=', '')
	};
}

export interface DemoPractice {
	practiceId: string;
	// false when this call found the demo Practice already there and wrote
	// nothing to it.
	seeded: boolean;
	// Only on the call that seeded: the session is minted then and cannot be again.
	eraseOwner?: EraseOwner;
}

// The demo Practice this stack already holds, or undefined on a fresh
// stack. Renata's password sign-in is the probe: her account is there only
// once the seed has run. A roster short of fifteen means a seed that
// stopped part way, which this refuses to build on.
//
// No account for her, but the Practice in the database, is a stack killed
// without its teardown (#2010): the Auth emulator keeps nothing between
// starts, the database volume does. Seeding on top would sign Renata up
// again and make a second Rooted Birth Collective, so this refuses.
// dev:full never meets it, because it starts from a clean stack; a
// `seed:demo` against such a stack does.
async function findDemoPractice(request: APIRequestContext): Promise<DemoPractice | undefined> {
	const idToken = await signInWithPassword(request, addressOf(OWNER));
	if (idToken === undefined) {
		const stale = countPracticesNamed(PRACTICE_NAME);
		if (stale > 0) {
			throw new Error(
				`demo seed: the database holds ${PRACTICE_NAME}, but the Auth emulator has no account for ${addressOf(OWNER)}. The stack was stopped without its teardown. Stop dev:full and start it again: it starts from a clean stack.`
			);
		}
		return undefined;
	}
	const owner = await signIn(request, API_URL, idToken);
	const { memberships } = await send(
		request,
		'GET /api/staff/session',
		{},
		owner
	);
	const practice = memberships.find((membership) => membership.practiceName === PRACTICE_NAME);
	const { members } = practice
		? await send(request, 'GET /api/practices/{practiceId}/staff', { practiceId: practice.practiceId }, owner)
		: { members: [] };
	if (!practice || members.length !== TYPICAL_STAFF.length) {
		throw new Error(
			`demo seed: ${addressOf(OWNER)} exists, but ${PRACTICE_NAME} is not whole (${members.length} of ${TYPICAL_STAFF.length} Staff). An earlier seed stopped part way; stop dev:full and start it again for a clean stack.`
		);
	}
	return { practiceId: practice.practiceId, seeded: false };
}

/**
 * Consultation Requests waiting on the Practice (#3604), one for each way a
 * stranger's request can stretch the screen that draws it: a long message
 * with its own line breaks, one word, a link and markup that must print as
 * typed, no phone, no message, and one in its last two weeks before
 * deletion. A request arrives through the public door, which the seed
 * cannot sign, so it is written as the database owner.
 */
function seedConsultationRequests(practiceId: string): void {
	// A public picture shows no test address and no markup, so the picture command's domain takes both out.
	const publicDomain = process.env.SEED_ADDRESS_DOMAIN;
	const domain = publicDomain ?? 'example.com';
	const requests = [
		{
			name: 'Harriet Okafor-Lindqvist',
			email: `harriet.okafor.lindqvist@${domain}`,
			phone: '585-555-0182',
			message:
				"Hi! We're expecting our second in late April. Our first birth was long and I felt unheard, so this time we want someone with us from early labor.\n\nWe live in Brighton and both work days. Could we talk some evening next week?\n\nThank you,\nHarriet",
			daysAgo: 1
		},
		{ name: 'Wren Castellano', email: `wren.c@${domain}`, phone: '+44 20 7946 0958', message: 'Postpartum?' },
		{
			name: 'Sol Ibáñez',
			email: `sol.ibanez@${domain}`,
			message: publicDomain ? 'Saw you at the fair. Are you taking March births?' : 'Saw you at https://example.com/<b>fair</b> 🌱 — are you taking March births? <script>hi</script>',
			daysAgo: 3
		},
		{ name: 'Dorothea Featherstonehaugh-Whitlock', email: `dorothea.featherstonehaugh.whitlock.family@${domain}`, daysAgo: 6 },
		{ name: 'Mae Pruett', email: `mae.pruett@${domain}`, phone: '(585) 555-0127', message: 'Due in May, first baby. Do you work with families on Medicaid?', daysAgo: 80 }
	];
	for (const fields of requests) seedConsultationRequest(practiceId, fields);
}

/**
 * Seeds the demo Practice, or finds it already there and changes nothing.
 * Safe to call against a stack in any state but a half-seeded one, which
 * it names and refuses.
 */
export async function seedDemoPractice(request: APIRequestContext): Promise<DemoPractice> {
	const existing = await findDemoPractice(request);
	if (existing) return existing;

	const today = simulatedPracticeDateAfter(0, PRACTICE_ZONE);
	const seedStartedAt = readSimulatedNow();
	const roster = await buildRoster(request);
	await seedStaffPictures(request, roster.owner, roster.staff);
	const tail = await provisionTail(request, roster.practiceId, roster.owner, roster.staff, demoTail(today));
	await spreadTailAcrossPhases(request, roster, today, tail);
	const [camille, tessa, imani] = await seedPriyaBook(request, roster, today);
	await seedAfterALoss(request, roster, today);
	await seedOffers(request, roster, today, tail);
	await seedInvoiceBook(request, roster, today, tail);
	await seedScheduleBook(request, roster, today, tail);
	const unsigned = await seedOnCall(request, roster, today, tail, camille);
	await seedContractBook(request, roster, today, tail, unsigned, imani);
	await seedWithheldReminders(request, roster, today);
	await seedCamilleHistory(request, roster, today, camille);
	await seedWalkStates(request, roster, today, tail, unsigned);
	await seedClientRecordStates(request, roster, today, { camille, tessa, imani });
	seedConsultationRequests(roster.practiceId);
	backdateEngagementActivityToTheirCare(seedStartedAt);
	backdateClientsToTheirCare(seedStartedAt);
	return { practiceId: roster.practiceId, seeded: true, eraseOwner: await seedEraseOwner(request) };
}

const MAGIC_LINK_SUBJECT = 'Your DoulaCloud sign-in link';
const MAGIC_LINK = /https?:\/\/\S+\/portal\/sign-in#token=\S+/;
const MAIL_TIMEOUT_MS = 10_000;

/**
 * A fresh portal sign-in link for one demo Client, the way the portal signs
 * a Client in locally: request it, drain the outbox as Cloud Scheduler
 * would, and read it out of the sandbox mailbox. Only mail newer than the
 * request counts, so a link an earlier run printed is never handed back.
 * It lasts 15 minutes and works once (clientauth.MagicLinkLifetime).
 * dev:full's own drain may send it first; the mailbox read finds it either
 * way.
 */
export async function mintPortalLink(request: APIRequestContext, email: string): Promise<string> {
	const before = await readMailbox(request, email);
	const newestBefore = Math.max(0, ...before.map((message) => message.seq));
	await send(request, 'POST /api/portal/magic-link/request', {}, {}, { email });
	const deadline = Date.now() + MAIL_TIMEOUT_MS;
	for (;;) {
		await drainOutbox(request, 'process-portal-magic-link-outbox');
		const inbox = await readMailbox(request, email);
		const mail = inbox.find((message) => message.seq > newestBefore && message.subject === MAGIC_LINK_SUBJECT);
		const link = mail?.text.match(MAGIC_LINK)?.[0];
		if (link) return link;
		if (Date.now() > deadline) {
			throw new Error(`demo seed: no sign-in link reached ${email} within ${MAIL_TIMEOUT_MS}ms`);
		}
		await new Promise((resolve) => { setTimeout(resolve, 250); });
	}
}

/**
The demo's portal Clients, each with a fresh sign-in link.
*/
export interface PortalLinks {
	camille: string;
	afterALoss: string;
}

export async function mintPortalLinks(request: APIRequestContext): Promise<PortalLinks> {
	return {
		camille: await mintPortalLink(request, DEMO_CLIENT_EMAIL),
		afterALoss: await mintPortalLink(request, AFTER_A_LOSS_CLIENT_EMAIL)
	};
}

function eraseOwnerLines(owner: EraseOwner | undefined): string[] {
	if (owner === undefined) {
		return ['  The Erase step: its Owner’s session was printed when the stack was seeded; stop dev:full and start it again for a new one.', ''];
	}
	return [
		`  The Erase step: ${owner.name} (${owner.email}) owns ${owner.practiceName}, a second Practice with two Clients and nothing owed.`,
		'    She has a second factor, so /login cannot sign her in (the emulator has no TOTP). Skip the code step with her session, good for 12 hours.',
		'    Use a window that holds no session on the dev origin: a new private window, or press Sign out first. A signed-in tab keeps its own',
		'    session, which a script cannot replace, so the line below would do nothing there. Run it in the browser console, then open her Client:',
		`    document.cookie = '__session=${owner.cookieValue}; path=/'`,
		`    ${owner.clientUrl}`,
		''
	];
}

/**
What a person needs to sign in, as the lines dev:full prints.
*/
export function demoSummary(practice: DemoPractice, links: PortalLinks): string {
	const practiceUrl = `${DEV_SERVER_ORIGIN}/practices/${practice.practiceId}`;
	const width = Math.max(...DEMO_ACCOUNTS.map((account) => account.role.length));
	return [
		'',
		`${PRACTICE_NAME}, the local demo Practice (${practice.seeded ? 'seeded now' : 'already seeded, nothing changed'})`,
		'',
		`  Staff sign in at ${DEV_SERVER_ORIGIN}/login, password ${DEMO_PASSWORD}`,
		...DEMO_ACCOUNTS.map((account) => `    ${account.role.padEnd(width)}  ${account.email}  (${account.name})`),
		`    Every other Rooted Staff member signs in the same way, at given.family@${SEED_DOMAIN}.`,
		`  The Practice: ${practiceUrl}`,
		'',
		...eraseOwnerLines(practice.eraseOwner),
		'  Clients have no password. Each sign-in link is good for 15 minutes and one use.',
		`    ${DEMO_CLIENT_EMAIL} (Camille Boyd): ${links.camille}`,
		`    ${AFTER_A_LOSS_CLIENT_EMAIL} (Mira Castellanos, after a loss): ${links.afterALoss}`,
		`    For a new link, ask for one at ${DEV_SERVER_ORIGIN}/portal/login, or run: bun run --cwd app seed:demo`,
		'',
		`  Local mail, sign-in links and Invitations among it: ${MAILBOX_URL}/`,
		''
	].join('\n');
}
