import type { PageKey, ReaderKey } from './section.js';

/**
 * What the picture command (`bun run --cwd app help:pictures`) photographs.
 * One file for each page on the list in content/pages.ts, at
 * content/shots/<page>.ts. Each picture lands at
 * content/pictures/<page>/<name>.webp, with its size and its markers in
 * <name>.json beside it. The section's file names it in `screens` and
 * `pictures`.
 *
 *   import type { ShotList } from '../../shots.js';
 *
 *   export default {
 *     page: 'on-call',
 *     shots: [
 *       // The whole screen, once for each reader: screen-run-a-team, screen-contractor.
 *       {
 *         name: 'screen',
 *         eachReader: ['run-a-team', 'contractor'],
 *         path: 'on-call',
 *         markers: [
 *           { part: 'tonight', at: { role: 'region', name: 'Tonight' } },
 *           { part: 'on-call-rule', at: { role: 'link', name: 'On-call rule' }, readers: ['run-a-team'] }
 *         ]
 *       },
 *       // One part of it.
 *       { name: 'tonight', reader: 'run-a-team', path: 'on-call', crop: { to: { role: 'region', name: 'Tonight' } } },
 *       // A state a person reaches by pressing something.
 *       {
 *         name: 'add-time-away',
 *         reader: 'run-a-team',
 *         path: 'on-call',
 *         steps: [{ press: { role: 'button', name: 'Add time away' } }],
 *         crop: { to: { role: 'dialog' } }
 *       }
 *     ]
 *   } satisfies ShotList;
 */
export interface ShotList {
	// Its key on the page list, and the file's own name.
	page: PageKey;
	shots: readonly Shot[];
}

export type Shot = ShotFacts &
	(
		| { reader: ReaderKey; eachReader?: never }
		// One picture for each, named <name>-<reader>.
		| { eachReader: readonly ReaderKey[]; reader?: never }
	);

interface ShotFacts {
	// The picture's file name, in lowercase words joined by hyphens.
	name: string;
	/**
	 * The screen's address in the app. `on-call` is under the Practice,
	 * `''` is the Overview, and one that starts with a slash is taken as it
	 * is: `/account`. `{client}` and `{engagement}` stand for the ids of the
	 * Client named in `client`: `clients/{client}`,
	 * `engagements/{engagement}#visits`.
	 */
	path: string;
	// A Client by the name the reader's Clients list shows. `{engagement}` is the open work, or the newest where all of it has ended.
	client?: string;
	/**
	 * Who is signed in. Left out, it is the reader's own person in
	 * READER_SIGN_INS. `'nobody'` is for a screen seen before signing in.
	 */
	signIn?: SignIn | 'nobody';
	/**
	 * Whose address and password a step types, as `{email}` and `{password}`,
	 * where a screen asks for them. An authenticator app's code is never
	 * right or wrong here, so stop at the screen that asks for one.
	 */
	typedBy?: SignIn;
	// The scenario whose Invitation `{invitation}` in the path stands for, as in `/accept-invite#token={invitation}`.
	invitedBy?: string;
	/**
	 * What reaches the state in the picture, in order. Open things; don't
	 * save anything. Nothing written while pictures are taken is kept, so a
	 * step that saves shows a failure or a change that isn't there.
	 */
	steps?: readonly Step[];
	/**
	 * The part of the screen in the picture. Without it, the picture is the
	 * whole window: 1280 wide, or 480 wide with it, so its words can still be
	 * read when the page is 320 wide.
	 */
	crop?: Crop;
	// How wide the window is, where a part has to be seen wider than 480. Words get smaller on a phone as it grows.
	width?: number;
	// True only for a screen that works differently on a phone. The window is 375 wide.
	isPhone?: true;
	/**
	 * How tall the window is. Left out, it grows until nothing on the screen
	 * scrolls, so the picture holds all of it. Set it, to 800 say, to show
	 * a long list's first screenful only, or a dialog over the screen.
	 */
	height?: number;
	// Where the page draws its numbers. The command reads each place off the screen, so nobody types a position.
	markers?: readonly Marker[];
}

export interface Marker {
	// The key of the part, in the section's file, that the number belongs to.
	part: string;
	// The thing it points at. The number sits over its left edge, near the top, and just left of a heading or a text.
	at: Target;
	// With `eachReader`: the readers whose screen has it. Left out, all of them.
	readers?: readonly ReaderKey[];
	// Moves the number by so many CSS pixels where it would cover a word.
	nudge?: { x?: number; y?: number };
}

export interface Crop {
	// The picture is the box around this, or around all of them.
	to: Target | readonly Target[];
	// Room left around it, in CSS pixels. 16 unless set.
	padding?: number;
	// Cuts a long part after so many CSS pixels.
	height?: number;
}

/**
 * One thing on the screen, found the way a person would name it. Exactly one
 * visible thing has to match, or the run stops and says which shot and what
 * it found. Use a role and a name, a field's label or its text before `css`,
 * which breaks when the markup moves.
 */
export type Target = (
	| { role: string; name?: string }
	| { label: string }
	| { text: string }
	| { css: string }
) & {
	// Match a name, label or text that only contains the words given. Otherwise it is whole and exact.
	isPartial?: true;
	// Look only inside this.
	within?: Target;
	// Of several that match, the one to take, from 0. For the first card of a list.
	nth?: number;
};

export type Step =
	| { press: Target }
	| { fill: Target; with: string }
	| { choose: string; from: Target }
	// Keys as Playwright spells them: 'Escape', 'ArrowDown'.
	| { key: string };

export interface SignIn {
	// 'demo' for the demo Practice, or the name of a scenario in app/scripts/scenarios.ts.
	practice: string;
	/**
	 * The person's whole name: anyone at the demo Practice, or an account the
	 * scenario prints. Left out, it is the Practice's Owner.
	 *
	 * A scenario built on the demo Practice changes it for every picture, so
	 * prefer one with a Practice of its own.
	 */
	person?: string;
}

// Who each reader is in the pictures, unless a shot says otherwise.
export const READER_SIGN_INS: Readonly<Record<ReaderKey, SignIn>> = {
	'work-alone': { practice: 'on-call-one-doula' },
	'run-a-team': { practice: 'demo', person: 'Renata Alvarez' },
	'on-a-team': { practice: 'demo', person: 'Priya Raman' },
	contractor: { practice: 'demo', person: 'Lena Vasquez' }
};

// The Admin who shares a version with the Owner. The command reads this person's menu too.
export const ADMIN_SIGN_IN: SignIn = { practice: 'demo', person: 'Dee Whitlock' };
