import type { MENUS, READERS, SECTIONS, SHARED_PAGES } from './content/pages.js';

/**
 * What a Help section's file holds. One file for each page on the list in
 * content/pages.ts, at content/sections/<key>.ts, for all of its readers:
 *
 *   import type { HelpSection } from '../../section.js';
 *
 *   export default {
 *     page: 'on-call',
 *     purpose: 'See who is on call for every birth.',
 *     parts: [
 *       {
 *         key: 'add-time-away',
 *         heading: 'Add time away',
 *         words: "Press **Add time away** when you can't be reached.",
 *         notes: [
 *           {
 *             readers: ['on-a-team', 'contractor'],
 *             question: 'No **On-call rule** button?',
 *             answer: 'Only an Owner or an Admin can change it.'
 *           }
 *         ]
 *       }
 *     ],
 *     related: [{ to: 'schedule' }]
 *   } satisfies HelpSection;
 *
 * One rule runs through it: `readers` says who gets a thing, and leaving it
 * out means everyone who has what it is in. So a line that differs for one
 * reader is two lines, each with its readers, and a shared line is there once.
 */

export type ReaderKey = (typeof READERS)[number]['key'];
export type SectionKey = (typeof SECTIONS)[number]['key'];
export type SharedPageKey = (typeof SHARED_PAGES)[number]['key'];
export type PageKey = SectionKey | SharedPageKey;
export type Menus = typeof MENUS;

/**
 * Words a person reads: one line, or several in order. In a line,
 *
 * - `**Add a Doula**` is a button or label, quoted exactly as the app has it;
 * - `[Contracts](contracts)` links to a Help page by its key, for the same
 *   reader, and `[Births](on-call#births)` to one part of it;
 * - `[pricing page](/pricing)` links to another page of the site.
 *
 * A place that holds one line (a heading, a purpose, a question, an answer or
 * a text alternative) can still list several, as long as each reader gets one.
 */
export type Words = string | Line | readonly (string | Line)[];

// A line with something to say about it. A plain string is one with nothing.
export interface Line {
	text: string;
	// Who reads it, when not everyone does.
	readers?: readonly ReaderKey[];
	// The founder worded it: when, and what was asked. Leave it alone while it is true.
	foundersWords?: string;
	// Why a sentence over 20 words has to stay.
	longSentence?: string;
	// Bold labels the app puts together from parts, so its text never has them whole: each label, and how the app makes it.
	builtLabels?: Readonly<Record<string, string>>;
}

export interface HelpSection {
	// Its key on the page list, and the file's own name.
	page: PageKey;
	// One line under the title: what the section is for.
	purpose: Words;
	// The whole screen, one for each reader. Its numbers point at the parts. Leave it out where there is no one screen.
	screens?: readonly Picture[];
	// In the order a person looks: what the screen shows, from the top down, then the buttons beside its title.
	parts: readonly Part[];
	// Up to three pages about the same thing, for each reader. The page before and
	// the page after come from the menu.
	related?: readonly RelatedPage[];
	// For the readers whose menu doesn't have the section: that it isn't there, why, and who to ask.
	notInMenu?: Words;
}

export interface Part {
	/**
	 * Its anchor, as in /help/run-a-team/on-call#tonight, so it never
	 * changes once published. It is also the key of its marker beside the
	 * whole screen's picture.
	 */
	key: string;
	readers?: readonly ReaderKey[];
	heading: Words;
	// A heading over this part and the ones after it with the same group.
	group?: string;
	// Paragraphs.
	words?: Words;
	// Numbered steps, after the words, in the order the screen asks for them.
	steps?: Words;
	// Other pages, each listed with its purpose, for the readers whose menu has it. A page that is a list, such as Settings, is made of these.
	pages?: readonly PageKey[];
	// One for each reader, or two where a phone works differently.
	pictures?: readonly Picture[];
	// What may be missing from the reader's screen.
	notes?: readonly Note[];
	// False for a part that no number on the whole screen points at, such as a loss.
	isOnScreen?: false;
}

// The file is content/pictures/<page>/<name>.webp, with its size and markers in <name>.json.
export interface Picture {
	name: string;
	readers?: readonly ReaderKey[];
	// What the picture shows, in the words the screen uses.
	alt: Words;
}

// "No Add a Doula button?" and its answer.
export interface Note {
	readers?: readonly ReaderKey[];
	question: Words;
	answer: Words;
}

export interface RelatedPage {
	to: PageKey;
	readers?: readonly ReaderKey[];
}

// content/pictures/<page>/<name>.json, written by the picture command.
export interface PictureFacts {
	// In CSS pixels.
	width: number;
	height: number;
	// The middle of each marker, from 0 to 100 percent of the width and the height. `key` is a part's.
	markers: readonly { key: string; x: number; y: number }[];
}

// One entry of content/struckLines.ts.
export interface StruckLine {
	// The line as it stood, whole.
	text: string;
	// The founder's reason, in the founder's words where there are some.
	why: string;
	// What stands there now, or nothing where the line was only taken out.
	replacedBy?: string;
	// A bare date, as in 2027-01-04.
	on: string;
}

// The shapes of the three lists in content/pages.ts.
export interface HelpReader {
	key: string;
	name: string;
	hint: string;
}

export interface HelpSectionPage {
	key: string;
	name: string;
	// True for a page the app's own menu has no item for.
	isHelpOnly?: true;
	// The section it is set in under, in the menu.
	under?: string;
	// True where the menu lists it only while the section it is under, or another page under that one, is open.
	isFolded?: true;
	// True where the app hides the section until the Practice has a Client.
	startsWithFirstClient?: true;
	// False for a page about no one screen, so it needs no picture of the whole of it.
	hasScreen?: false;
}

export interface HelpSharedPage {
	key: string;
	name: string;
	under?: never;
	isFolded?: never;
	hasScreen?: false;
}
