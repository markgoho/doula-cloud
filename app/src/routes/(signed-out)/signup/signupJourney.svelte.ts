/**
 * Setting up a Practice, as a short journey of question pages (#2049).
 *
 * Signup was one page of eight decisions. The founder decided on
 * 2026-10-26 that it is three question pages and a check page, the
 * shape of a Client's details journey: You (name, email, password),
 * Your Practice (its name), Where you work (state and timezone), then
 * Check your answers with the agreement and the one button that
 * creates the Practice. Nothing is sent before that button.
 *
 * ## Where the draft lives, and why
 *
 * In this module's state, mirrored to `sessionStorage` (ADR-0059's
 * second tier: a reload in the same tab keeps what was typed). Not a
 * server draft: there is no account and no Practice to hang one off
 * until the last press, and #1715's server draft is for intake. The
 * mirror is the same guarded shape `intakeDraft.svelte.ts` uses: every
 * read and write is in a try, so a browser that refuses storage gets a
 * journey that works one navigation at a time.
 *
 * The UTM tags the first page was opened with (#1393) ride in the same
 * mirror, so a reload keeps them, and they leave it with the draft.
 *
 * **The password is never written to storage.** It stays in module
 * state, so it survives a move between the pages and not a reload. A
 * reload costs her one box, and the check page's button asks for it
 * again on her first page; a password at rest in the tab's storage
 * would cost more than that.
 */

import { resolve } from '$app/paths';
import { signOutTo } from '#lib/signOutTo.js';
import type { SignOutOutcome } from '#lib/signOutOutcome.js';
import type { JourneyStep } from '#lib/components/organisms/StepRail.types.js';
import type { FormError } from '#lib/formSubmission.svelte.js';
import { CHANGE_QUERY } from '#lib/intakeJourney.js';
import { passwordRefusal } from '#lib/passwordRule.js';
import { TIMEZONE_NEEDED, detectTimezone } from '#lib/timezones.js';
import { workStateName } from '#lib/workStates.js';

/**
 * Ends the session of a person who is signed in and is not who the journey
 * thinks she is, then opens the journey again as nobody (#3377). The
 * layout's read runs again first, so the first page asks for the address
 * and password it asks anyone else for as it says she is signed out.
 */
export function signOutFromSignup(): Promise<SignOutOutcome> {
	return signOutTo('/(signed-out)/signup', { isLoadStale: true });
}

/**
 * Every control's id, one table for the pages, the check page's links and
 * the BFF's Details keys (docs/api-design.md section 7). The Email and
 * Password are not BFF fields: Identity Platform takes them, and the BFF
 * reads the address off the ID token (#614).
 */
export const FIELD_IDS = {
	firstName: 'signup-first-name',
	lastName: 'signup-last-name',
	email: 'signup-email',
	password: 'signup-password',
	practiceName: 'signup-practice-name',
	workState: 'signup-work-state',
	timezone: 'signup-timezone'
} as const;

/**
 * POST /api/staff/signup's Details, keyed by the DTO's own JSON names.
 */
export const BFF_FIELD_IDS = {
	firstName: FIELD_IDS.firstName,
	lastName: FIELD_IDS.lastName,
	practiceName: FIELD_IDS.practiceName,
	workState: FIELD_IDS.workState,
	timezone: FIELD_IDS.timezone
};

export type SignupStepId = 'you' | 'practice' | 'where';

export interface SignupStep {
	id: SignupStepId;
	label: string;
	href: string;
	fieldIds: readonly string[];
}

/**
Names the rail's landmark on every page.
*/
export const JOURNEY_LABEL = 'Setting up your Practice';

/**
GOV.UK's section caption above each question.
*/
export const JOURNEY_CAPTION = 'Set up your Practice';

/**
 * The three question pages, in order. `/signup` is the first, so every
 * door that says "Set up a Practice" opens the journey at its start.
 */
export const SIGNUP_STEPS: readonly SignupStep[] = [
	{
		id: 'you',
		label: 'You',
		href: resolve('/(signed-out)/signup'),
		fieldIds: [FIELD_IDS.firstName, FIELD_IDS.lastName, FIELD_IDS.email, FIELD_IDS.password]
	},
	{
		id: 'practice',
		label: 'Your Practice',
		href: resolve('/(signed-out)/signup/practice'),
		fieldIds: [FIELD_IDS.practiceName]
	},
	{
		id: 'where',
		label: 'Where you work',
		href: resolve('/(signed-out)/signup/where'),
		fieldIds: [FIELD_IDS.workState, FIELD_IDS.timezone]
	}
];

/**
 * The pages for a person who works at a Practice already (#4864): the new
 * Practice's name and its timezone. Their name and the state they work from
 * are one answer across Practices, changed on Your account.
 */
const ANOTHER_STEPS: readonly SignupStep[] = SIGNUP_STEPS.filter(({ id }) => id !== 'you').map((step) =>
	step.id === 'where' ? { ...step, label: 'Timezone' } : step
);

/**
Where /signup sends a person who is asked nothing about themselves.
*/
export const ANOTHER_START_HREF = resolve('/(signed-out)/signup/practice');

export const CHECK_HREF = resolve('/(signed-out)/signup/check');

export interface SignupAnswers {
	firstName: string;
	lastName: string;
	email: string;
	practiceName: string;
	workStateName: string;
	timezone: string;
}

function blankAnswers(): SignupAnswers {
	return {
		firstName: '',
		lastName: '',
		email: '',
		practiceName: '',
		workStateName: '',
		// #1166: opened on the zone the browser reports, which GOV.UK's
		// Select guidance allows for something the service already knows.
		timezone: detectTimezone()
	};
}

const SOURCE_PARAMETERS = {
	utmSource: 'utm_source',
	utmMedium: 'utm_medium',
	utmCampaign: 'utm_campaign',
	utmContent: 'utm_content'
} as const;

export type SignupSource = Record<keyof typeof SOURCE_PARAMETERS, string>;

// The BFF's own bound, applied here too so no tag can push the body past its size cap.
const MAX_SOURCE_LENGTH = 200;

function sourceFrom(parameters: Pick<URLSearchParams, 'get'> = new URLSearchParams()): SignupSource {
	return Object.fromEntries(
		Object.entries(SOURCE_PARAMETERS).map(([field, parameter]) => [
			field,
			[...(parameters.get(parameter) ?? '')].slice(0, MAX_SOURCE_LENGTH).join('')
		])
	) as SignupSource;
}

const STORAGE_KEY = 'signup-draft';

interface Stored {
	answers: SignupAnswers;
	source: SignupSource;
	visited: SignupStepId[];
}

function readStored(): Stored | undefined {
	try {
		const raw = sessionStorage.getItem(STORAGE_KEY);
		if (raw === null) return undefined;
		const stored = JSON.parse(raw) as Partial<Stored>;
		return {
			answers: { ...blankAnswers(), ...stored.answers },
			source: { ...sourceFrom(), ...stored.source },
			visited: Array.isArray(stored.visited) ? stored.visited : []
		};
	} catch {
		return undefined;
	}
}

function writeStored(value: Stored): void {
	try {
		sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
	} catch {
		// Nothing to recover: the draft still lives in module state.
	}
}

function clearStored(): void {
	try {
		sessionStorage.removeItem(STORAGE_KEY);
	} catch {
		// As above.
	}
}

/**
 * Who is already signed in when the journey opens (#3377): `GET
 * /api/staff/identity`. A person sent here by /no-practice holds an
 * Identity Platform account and a session, so the journey asks her name
 * and nothing it already knows.
 */
export interface SignedInIdentity {
	email: string;
	firstName: string;
	lastName: string;
	workState: string;
	/**
	How many Practices they work at now (#4864).
	*/
	practiceCount: number;
}

export class SignupDraft {
	/**
	Module state only, from the layout's read: who is signed in, if anyone.
	*/
	identity = $state<SignedInIdentity | undefined>();
	answers = $state<SignupAnswers>(blankAnswers());
	source = $state<SignupSource>(sourceFrom());
	/**
	Module state only: see the module comment.
	*/
	password = $state('');
	/**
	The pages she has continued from, which the rail marks completed.
	*/
	visited = $state<SignupStepId[]>([]);
	/**
	 * What the check page's button was refused for, kept so the page each
	 * entry links to can say it beside its own control.
	 */
	refusals = $state<FormError[]>([]);

	constructor() {
		const stored = readStored();
		if (stored) {
			this.answers = stored.answers;
			this.source = stored.source;
			this.visited = stored.visited;
		}
	}

	#persist(): void {
		writeStored({ answers: this.answers, source: this.source, visited: this.visited });
	}

	/**
	Whether this Practice is one more for a person who works at one already (#4864).
	*/
	get isAnother(): boolean {
		return (this.identity?.practiceCount ?? 0) > 0;
	}

	/**
	 * Takes in who is signed in. Her address is the identity's, whatever an
	 * earlier signed-out draft held, and her name opens on what a Staff row
	 * already holds unless she has typed one. Nobody signed in clears the
	 * address the last identity left. A person who works at a Practice is not
	 * asked their name or state (#4864), so both are what the account holds.
	 */
	setIdentity(identity: SignedInIdentity | undefined): void {
		const previous = this.identity;
		this.identity = identity;
		if (identity) {
			this.update({
				email: identity.email,
				firstName: this.answers.firstName || identity.firstName,
				lastName: this.answers.lastName || identity.lastName
			});
			if (this.isAnother)
				this.update({
					firstName: identity.firstName,
					lastName: identity.lastName,
					workStateName: workStateName(identity.workState)
				});
			this.password = '';
		} else if (previous) {
			this.update({ email: '' });
		}
	}

	/**
	 * Takes the tags from an address that carries any, all four together. An
	 * address with none, such as a Change link's, keeps what is held.
	 */
	takeSource(parameters: Pick<URLSearchParams, 'get' | 'has'>): void {
		if (Object.values(SOURCE_PARAMETERS).every((parameter) => !parameters.has(parameter))) return;
		this.source = sourceFrom(parameters);
		this.#persist();
	}

	update(partial: Partial<SignupAnswers>): void {
		this.answers = { ...this.answers, ...partial };
		this.#persist();
	}

	visit(id: SignupStepId): void {
		if (!this.visited.includes(id)) this.visited = [...this.visited, id];
		this.#persist();
	}

	/**
	 * The refusals that belong to one page's controls, as that page shows
	 * them: linked to its own control, not back to itself.
	 */
	refusalsFor(id: SignupStepId): FormError[] {
		return this.refusals
			.filter((refusal) => isOnStep(refusal, id))
			.map(({ message, targetId }) => ({ message, targetId }));
	}

	/**
	Called when a page continues: its own refusals are answered.
	*/
	settle(id: SignupStepId): void {
		this.refusals = this.refusals.filter((refusal) => !isOnStep(refusal, id));
	}

	/**
	After the Practice is created, and between tests.
	*/
	clear(): void {
		this.identity = undefined;
		this.answers = blankAnswers();
		this.source = sourceFrom();
		this.password = '';
		this.visited = [];
		this.refusals = [];
		clearStored();
	}
}

export const signupDraft = new SignupDraft();

function stepById(id: SignupStepId): SignupStep {
	return SIGNUP_STEPS.find((step) => step.id === id)!;
}

function isOnStep(refusal: FormError, id: SignupStepId): boolean {
	return refusal.targetId !== undefined && stepById(id).fieldIds.includes(refusal.targetId);
}

/**
The rail's data. No `current` on the check page.
*/
export function railSteps(
	currentId: SignupStepId | undefined,
	visited: readonly SignupStepId[],
	isAnother = false
): JourneyStep[] {
	return (isAnother ? ANOTHER_STEPS : SIGNUP_STEPS).map((step) => ({
		label: step.label,
		href: step.href,
		status: step.id === currentId ? 'current' : (visited.includes(step.id) ? 'completed' : 'todo')
	}));
}

/**
A step's href with the query that sends its Continue back to the check page.
*/
export function changeHref(id: SignupStepId): string {
	return `${stepById(id).href}?${CHANGE_QUERY}`;
}

/**
Where Continue goes: the next page, or the check page after the last.
*/
export function nextHref(id: SignupStepId, isFromCheck: boolean): string {
	if (isFromCheck) return CHECK_HREF;
	const index = SIGNUP_STEPS.findIndex((step) => step.id === id);
	return SIGNUP_STEPS[index + 1]?.href ?? CHECK_HREF;
}

/**
Where Cancel goes: the landing. What was typed stays in the tab.
*/
export const CANCEL_HREF = resolve('/(signed-out)');

/*
 * Every message starts with the field's own noun and says what to do,
 * GOV.UK's rule. The Practice name has none: it is optional, and the BFF
 * gives an empty one her own name (#1536).
 */
export async function youRefusals(
	answers: SignupAnswers,
	password: string,
	isSignedIn = false
): Promise<FormError[]> {
	const found: FormError[] = [];
	if (answers.firstName.trim() === '')
		found.push({ message: 'Enter your first name', targetId: FIELD_IDS.firstName });
	if (answers.lastName.trim() === '')
		found.push({ message: 'Enter your last name', targetId: FIELD_IDS.lastName });
	// A signed-in person is asked neither: her address is the account's and
	// the password is the one she signed in with (#3377).
	if (isSignedIn) return found;
	if (answers.email.trim() === '')
		found.push({ message: 'Enter your email address', targetId: FIELD_IDS.email });
	if (password === '') {
		found.push({ message: 'Enter a password', targetId: FIELD_IDS.password });
	} else {
		// #1539: the common-password half of the rule is checked here, in
		// the browser, because Identity Platform has no such list.
		const refusal = await passwordRefusal(password);
		if (refusal) found.push({ message: refusal, targetId: FIELD_IDS.password });
	}
	return found;
}

export function whereRefusals(answers: SignupAnswers): FormError[] {
	const found: FormError[] = [];
	if (answers.workStateName === '')
		found.push({ message: 'Choose the state you work from', targetId: FIELD_IDS.workState });
	if (answers.timezone === '') found.push({ message: TIMEZONE_NEEDED, targetId: FIELD_IDS.timezone });
	return found;
}

/**
 * The check page's refusals, each linked to the page that asks the thing
 * refused (#2049). An entry for no control stays plain text.
 */
export function linkedToSteps(errors: FormError[]): FormError[] {
	return errors.map((error) => {
		const step = SIGNUP_STEPS.find((candidate) => error.targetId !== undefined && candidate.fieldIds.includes(error.targetId));
		return step ? { ...error, href: changeHref(step.id) } : error;
	});
}
