// The stack the picture command photographs: started cold, filled the same way on every run, and signed in to.
//
// Everything a screen can show has to come out the same twice, so ids repeat (E2E_REPEATABLE_IDS), writes go one at a
// time, and each one happens a whole second after the last on a clock that stands still between them. A row's time
// never depends on how long the machine took.
import { request, type APIRequestContext } from '@playwright/test';
import type { SignIn } from '../../../site/src/lib/help/shots';
import { API_URL, DB_HOST, DB_PORT, PREVIEW_SERVER_ORIGIN } from '../../e2e/ports';
import { REPEATABLE_IDS_VARIABLE } from '../../e2e/repeatableIds';
import { signIn } from '../../e2e/auth';
import { clockAtSQL, REQUEST_LIMIT_MS, resetFlags, stampWrites, startCleanStack } from '../../e2e/stack';
import { defined } from '../../src/testing/defined';
import type { ScenarioResult } from '../scenarios';
import type * as SeedThroughBff from '../seedThroughBff';

// A Tuesday, from 9:00 in the Practice's zone. Every picture is taken at 10:30, however long the seed took.
const SEED_FROM = Date.parse('2027-03-02T14:00:00Z');
export const SHOOT_AT = new Date('2027-03-02T15:30:00Z');

export const PUBLIC_PRACTICE_NAME = 'Lantern Street Doulas';
// A subdomain of doula.cloud with no MX record and no address record, so nobody can get mail there.
const PUBLIC_ADDRESS_DOMAIN = 'people.doula.cloud';

/**
What the seed and the stack read as they load, so this runs before either is imported.
*/
export function preparePublicSeed(): void {
	process.env[REPEATABLE_IDS_VARIABLE] = '1';
	// Set by hand only to prove that the check on names refuses.
	process.env.SEED_PRACTICE_NAME ??= PUBLIC_PRACTICE_NAME;
	process.env.SEED_ADDRESS_DOMAIN ??= PUBLIC_ADDRESS_DOMAIN;
	process.env.APP_BASE_URL = 'https://app.doula.cloud';
}

export interface Session {
	practiceId: string;
	cookie: string;
}

export interface Stack {
	request: APIRequestContext;
	sessionFor: (signIn: SignIn) => Promise<Session>;
	/**
	What this person types to sign in.
	*/
	credentialsOf: (signIn: SignIn) => { email: string; password: string };
	/**
	The one in the link of the Invitation a scenario left to accept.
	*/
	inviteTokenOf: (scenario: string) => string;
	/**
	The ids a Client's screens have in their addresses, by the name this person's Clients list shows.
	*/
	clientIds: (session: Session, name: string) => Promise<{ client: string; engagement: string | undefined }>;
	/**
	Puts the stack's clock back to the instant of the pictures.
	*/
	holdClock: () => Promise<void>;
	/**
	Keeps nothing written from here on, so no picture changes the next one. Every sign-in has to happen first.
	*/
	freeze: () => Promise<void>;
	close: () => Promise<void>;
}

// Opening a screen can write: who read a Client's sealed answers, which answers a Doula has seen. Both show on other
// screens, so whichever picture came first would change the rest. Skipping every write but the ones a signed-in request
// rests on leaves each picture taken from the same rows.
const FREEZE_SQL = `
CREATE FUNCTION sim.keep_nothing() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
DO $$
DECLARE t text;
BEGIN
	FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('sessions', 'rate_limit_buckets') LOOP
		EXECUTE format('CREATE TRIGGER a_keep_nothing BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION sim.keep_nothing()', t);
	END LOOP;
END $$;
`;

const RealDate = Date;

// The seed also reads this process's clock and Math.random.
function holdProcess(now: () => number): () => void {
	const realRandom = Math.random;
	// eslint-disable-next-line unicorn-js/no-global-object-property-assignment -- the seed reads the global, and letting go puts it back
	globalThis.Date = class extends RealDate {
		static override now() {
			return now();
		}

		constructor(...values: unknown[]) {
			if (values.length === 0) super(now());
			else super(...(values as [number]));
		}
	} as DateConstructor;
	let state = 4662;
	Math.random = () => {
		state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
		return state / 2 ** 32;
	};
	return () => {
		// eslint-disable-next-line unicorn-js/no-global-object-property-assignment -- see above
		globalThis.Date = RealDate;
		Math.random = realRandom;
	};
}

// A person with no picked color gets one from an id, and the stack hands ids out by counting. Each scenario counts
// from a place its own name gives, so one added, or made longer, never recolors another's people.
const IDS_PER_SCENARIO = 1_000_000;

function countIdsFromSQL(scenario: string): string {
	const place = new Bun.CryptoHasher('md5').update(scenario).digest().readUInt32BE() + 1;
	return `SELECT setval('sim.ids', ${place * IDS_PER_SCENARIO});`;
}

const SENDS: ReadonlySet<string | symbol> = new Set(['fetch', 'get', 'post', 'put', 'patch', 'delete']);

// `context`, with each request waiting for the one before it, and `before` run ahead of each.
function oneAtATime(context: APIRequestContext, before: () => Promise<unknown>): APIRequestContext {
	let last: Promise<unknown> = Promise.resolve();
	return new Proxy(context, {
		get(target, name) {
			const value: unknown = Reflect.get(target, name);
			if (typeof value !== 'function') return value;
			const call = value.bind(target) as (...values: unknown[]) => unknown;
			if (!SENDS.has(name)) return call;
			const sendAfter = async (earlier: Promise<unknown>, values: unknown[]) => {
				await Promise.allSettled([earlier]);
				await before();
				return call(...values);
			};
			return (...values: unknown[]) => {
				const next = sendAfter(last, values);
				last = next;
				return next;
			};
		}
	});
}

interface Seeded {
	context: APIRequestContext;
	demoId: string;
	demoOwner: string;
	built: ReadonlyMap<string, ScenarioResult>;
}

// Who can sign in to a filled stack, and one session for each. `seedThroughBff` is passed in because it reads its
// settings as it loads (preparePublicSeed).
function signInsTo({ context, demoId, demoOwner, built }: Seeded, { DEMO_PASSWORD, demoAddress, send, signInWithPassword }: typeof SeedThroughBff) {
	async function passwordSession(practiceId: string, email: string): Promise<Session> {
		const idToken = await signInWithPassword(context, email);
		if (idToken === undefined) throw new Error(`help:pictures: ${email} can't sign in with the seed's password.`);
		const { Cookie } = await signIn(context, API_URL, idToken);
		return { practiceId, cookie: Cookie.replace('__session=', '') };
	}

	const scenarioOf = (practice: string) => defined(built.get(practice), `the scenario ${practice}`);

	function emailOf({ practice, person }: SignIn): string {
		if (practice === 'demo') {
			const [givenName = '', familyName = ''] = (person ?? demoOwner).split(' ', 2);
			return demoAddress(givenName, familyName);
		}
		const { accounts } = scenarioOf(practice);
		const account = accounts.find(({ name, password }) => name === person && password === DEMO_PASSWORD);
		if (!account) {
			const names = accounts.filter(({ password }) => password !== undefined).map(({ name }) => name);
			throw new Error(`help:pictures: ${practice} has no account for ${person} with a password. It has: ${names.join(', ')}.`);
		}
		return account.email;
	}

	function signInAs(who: SignIn): Promise<Session> {
		if (who.practice === 'demo') return passwordSession(demoId, emailOf(who));
		const { practiceId, ownerCookie } = scenarioOf(who.practice);
		if (who.person === undefined) return Promise.resolve({ practiceId, cookie: ownerCookie });
		return passwordSession(practiceId, emailOf(who));
	}

	async function newSession(who: SignIn): Promise<Session> {
		const session = await signInAs(who);
		const { flags } = await send(context, 'GET /api/practices/{practiceId}/session', { practiceId: session.practiceId }, { Cookie: `__session=${session.cookie}` });
		if (flags && flags.length > 0) throw new Error(`help:pictures: ${flags.join(' and ')} is on, and Help shows no work behind a Flag.`);
		return session;
	}

	const sessions = new Map<string, Promise<Session>>();
	function sessionFor(who: SignIn): Promise<Session> {
		const key = `${who.practice}/${who.person ?? ''}`;
		const session = sessions.get(key) ?? newSession(who);
		sessions.set(key, session);
		return session;
	}
	return { emailOf, scenarioOf, sessionFor };
}

/**
 * Starts the stack from nothing, fills it with the demo Practice and then
 * `scenarios`, in the order app/scripts/scenarios.ts lists them, and leaves
 * its clock at the instant of the pictures. Every Flag is off throughout, so
 * no screen shows work nobody has.
 */
export async function startSeededStack(scenarios: ReadonlySet<string>, lap: (name: string) => void): Promise<Stack> {
	await startCleanStack(PREVIEW_SERVER_ORIGIN);
	resetFlags();
	lap('start the stack');
	const { DEMO_ACCOUNTS, seedDemoPractice } = await import('../demo-practice');
	const { clientIdsByName } = await import('../recordScreen');
	const { SCENARIOS } = await import('../scenarios');
	const seedThroughBff = await import('../seedThroughBff');
	const { DEMO_PASSWORD, send } = seedThroughBff;
	for (const name of scenarios) {
		if (!Object.hasOwn(SCENARIOS, name)) throw new Error(`help:pictures: no scenario is named "${name}". See app/scripts/scenarios.ts.`);
	}

	const sql = new Bun.SQL(`postgres://app:app@${DB_HOST}:${DB_PORT}/app`, { max: 1 });
	const setClock = (instant: Date) => sql.unsafe(clockAtSQL(instant));
	let seconds = 0;
	const seedInstant = () => new RealDate(SEED_FROM + seconds * 1000);
	const nextInstant = () => {
		seconds++;
		if (seedInstant() >= SHOOT_AT) throw new Error('help:pictures: the seed writes more than fits before the pictures. Move SEED_FROM earlier.');
		return seedInstant();
	};

	const context = await request.newContext({ timeout: REQUEST_LIMIT_MS });
	const seeding = oneAtATime(context, () => setClock(nextInstant()));
	const built = new Map<string, ScenarioResult>();
	const letGo = holdProcess(() => seedInstant().getTime());
	stampWrites(nextInstant);
	let demoId: string;
	try {
		({ practiceId: demoId } = await seedDemoPractice(seeding));
		lap('add the demo Practice');
		for (const [name, scenario] of Object.entries(SCENARIOS)) {
			if (!scenarios.has(name)) continue;
			await sql.unsafe(countIdsFromSQL(name));
			built.set(name, await scenario.run(seeding, new Set()));
			lap(`add ${name}`);
		}
	} finally {
		stampWrites(undefined);
		letGo();
	}
	await setClock(SHOOT_AT);

	const { emailOf, scenarioOf, sessionFor } = signInsTo({ context, demoId, demoOwner: defined(DEMO_ACCOUNTS[0]).name, built }, seedThroughBff);
	return {
		request: context,
		sessionFor,
		credentialsOf: (who) => ({ email: emailOf(who), password: DEMO_PASSWORD }),
		inviteTokenOf: (scenario) => defined(scenarioOf(scenario).inviteToken, `an Invitation to accept in ${scenario}`),
		async clientIds({ practiceId, cookie }, name) {
			const headers = { Cookie: `__session=${cookie}` };
			const clients = await clientIdsByName(context, practiceId, headers);
			const client = clients.get(name);
			if (client === undefined) throw new Error(`help:pictures: no Client is listed as "${name}". Listed: ${clients.keys().toArray().join(', ')}.`);
			const detail = await send(context, 'GET /api/practices/{practiceId}/clients/{clientId}', { practiceId, clientId: client }, headers);
			const engagements = 'engagements' in detail ? detail.engagements : [];
			const open = engagements.find(({ status }) => status !== 'completed') ?? engagements[0];
			return { client, engagement: open?.engagementId };
		},
		async holdClock() {
			await setClock(SHOOT_AT);
		},
		async freeze() {
			await sql.unsafe(FREEZE_SQL);
		},
		async close() {
			await context.dispose();
			await sql.close();
		}
	};
}
