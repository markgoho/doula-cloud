import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { globFiles } from './globFiles';
import { QUOTED, quotedStringsInSource, regionLines } from './quotedCopy';
import { defined } from '#testing/defined.js';

/*
 * #3667's rule (`docs/design/brief.md`, Voice rule 11): the words of a
 * control, the heading where it goes, its submit button and the words that
 * confirm it agree, and one fact has one name on every screen.
 *
 * It holds the pairs that were chosen, one per fact, by refusing the loser:
 *
 * - a Doula missing from a birth is "No Doula", never "No Doula yet" or
 *   "Nobody yet"; days nobody is on call are "Nobody on call";
 * - adding a Doula is "Add", never "Put on call", "Put a Doula on" or "Give";
 *   taking one off is "Remove", never "Take off";
 * - the due date is "Add due date", "Change due date" and "Save due date",
 *   without "the";
 * - reopening completed care is "Reopen care", not "Reopen (correction)";
 * - a time a Doula cannot be reached is "time away";
 * - a payment is recorded with "Record payment", an Offer sent with "Send Offer";
 * - a Client with no birth plan reads "No birth plan yet" on every screen, and
 *   with nothing billed "No invoices yet" and "No payments yet" (#3695);
 * - "Add a Visit" opens a form whose button says "Add a Visit" too, never "Add Visit" or "Save Visit" (#4466);
 * - the Client's invite is "Accept your invite", not a portal invite;
 * - a Doula is added to or removed from a Client or a Visit, never "put on" or
 *   "taken off", in a screen or a Staff email (the Go side holds the emails).
 *
 * Read the way `copy.signIn.usage.spec.ts` reads: markup lines whole, script
 * strings only, comments stripped. A line that has to keep a refused form puts
 * `voice:ignore` and the reason on the same line.
 */

// Medicaid claims screens sit behind a Flag and contract wording is legal text, so neither has had this pass; the rest is no copy.
const NOT_REWRITTEN = /claim|billing-setup|enrollment|sign-?contract|style-guide|readFailureSpec|assistants\/connect/i;

const REFUSED: readonly { pattern: RegExp; say: string; except?: RegExp }[] = [
	{ pattern: /\bNo Doula yet\b/, say: 'No Doula' },
	{ pattern: /\bNobody yet\b/, say: 'No Doula, or Nobody on call for days with nobody' },
	{ pattern: /\bNobody on call now\b/, say: 'Nobody on call' },
	{ pattern: /\bPut on call\b/, say: 'Add' },
	{ pattern: /\bPut (?:a Doula|yourself|me) on\b/, say: 'Add a Doula, Add yourself, Add me' },
	{ pattern: /\bTake (?:off|\S+ off)\b/, say: 'Remove' },
	{ pattern: /\b(?:Add|Change|Save) the due date\b/, say: 'Add due date, Change due date, Save due date' },
	{ pattern: /\bReopen \(correction\)/, say: 'Reopen care' },
	{ pattern: /\ba time a Doula cannot be reached\b/i, say: 'time away' },
	{ pattern: /\bRecord a payment\b/, say: 'Record payment' },
	{ pattern: /\bSend the Offer\b/, say: 'Send Offer' },
	{ pattern: /\bGive (?:a|an|the|your|this) \b/, say: 'Add' },
	{ pattern: /\bTime off call\b/i, say: 'Time away' },
	{ pattern: /\bPut on this work\b/, say: 'Doula added' },
	{ pattern: /\bSign-in email\b/i, say: 'Sign-in address, or Email you sign in with on the portal' },
	{ pattern: /\bDoula taken off\b/, say: 'Doula removed' },
	{ pattern: /\bBirth plan, not written yet\b/i, say: 'No birth plan yet' },
	{ pattern: /\bhas been created for (?:your care|this work)\b/, say: 'No birth plan yet' },
	{ pattern: /\bThere are no (?:invoices|Payments) for this care\b/, say: 'No invoices yet, No payments yet' },
	{ pattern: /\bAccept your portal invite\b/, say: 'Accept your invite' },
	{ pattern: /\b(?:Save|Add) Visit\b/, say: 'Add a Visit, as the opener says' },
	{ pattern: /\bYou.ve been (?:put on|taken off)\b/, say: "You've been added to, removed from" },
	{ pattern: /\b[Ss]tart(?:s|ed|ing)? (?:new |birth |postpartum )?work\b/, say: 'Add care' },
	{ pattern: /\b(?:[Nn]o work yet|Kind of work|[Oo]n this work|[Oo]ffer this work)\b/, say: 'No care yet, Kind of care, one of the Doulas here, Offer to a Doula' },
	{ pattern: /\b(?:Refuse(?:d by)?\b(?! to\b)|or refuse\b)/, say: 'Decline, Declined by' },
	{ pattern: /^Failed to (?!fetch)/, say: "We couldn't load, We couldn't save", except: NOT_REWRITTEN },
	{ pattern: /\b(?:[Cc]ould not|[Cc]annot)\b(?!-)/, say: "couldn't, can't", except: NOT_REWRITTEN }
];
const MARKER_WITH_REASON = /voice:ignore\W*\w/;

const appRoot = fileURLToPath(new URL('../../', import.meta.url));

const svelteFiles = globFiles('src/{lib/components,routes}/**/*.svelte', { cwd: appRoot }).filter((file) => !file.includes('/style-guide/'));
const moduleFiles = globFiles('src/{lib,routes}/**/*.ts', { cwd: appRoot }).filter(
	(file) => !/\.(?:test|spec)\.ts$/.test(file) && !file.endsWith('.d.ts') && !file.endsWith('.fixture.ts') && !file.endsWith('copy.agreement.usage.spec.ts')
);

interface Offense {
	file: string;
	line: number;
	text: string;
	say: string;
}

function isMarked(source: string, line: number): boolean {
	return MARKER_WITH_REASON.test(defined(source.split('\n')[line - 1]));
}

function refusedIn(file: string, line: number, text: string): Offense[] {
	return REFUSED.filter(({ pattern, except }) => pattern.test(text) && except?.test(file) !== true).map(({ say }) => ({ file, line, text, say }));
}

// jscpd:ignore-start -- the same markup-and-script-string reader every copy.*.usage.spec.ts carries, over a different list of words
function findInSvelte(file: string, source: string): Offense[] {
	return regionLines(source).flatMap(({ line, text, region }) => {
		if (region === 'style' || isMarked(source, line)) return [];
		const candidates =
			region === 'script'
				? text
						.matchAll(QUOTED)
						.map((match) => (match.at(1) ?? match.at(2) ?? match.at(3))!)
						.toArray()
				: [text];
		return candidates.flatMap((candidate) => refusedIn(file, line, candidate));
	});
}

function findInStrings(file: string, source: string): Offense[] {
	return quotedStringsInSource(source).flatMap(({ line, text }) => (isMarked(source, line) ? [] : refusedIn(file, line, text)));
}

const offenses = [
	...svelteFiles.flatMap((file) => findInSvelte(file, readFileSync(`${appRoot}${file}`, 'utf8'))),
	...moduleFiles.flatMap((file) => findInStrings(file, readFileSync(`${appRoot}${file}`, 'utf8')))
];
// jscpd:ignore-end

describe('words agree, and one fact has one name (#3667)', () => {
	it('reads every screen and module', () => {
		expect(svelteFiles).toContain('src/lib/components/molecules/AvailableDoulaRows.svelte');
		expect(moduleFiles).toContain('src/lib/clientCard.ts');
	});

	it('finds a refused form in markup, a script string and a module string', () => {
		const svelte = ['<script>', "const label = 'Put on call';", '</script>', '<h1>Add the due date</h1>'].join('\n');
		expect(findInSvelte('a.svelte', svelte).map((offense) => offense.line)).toEqual([2, 4]);
		expect(findInStrings('a.ts', "const a = 'No Doula yet';\nconst b = 'Take off';")).toHaveLength(2);
	});

	it('leaves the chosen words, a comment and a line that carries the marker', () => {
		const svelte = ['<!-- was "Put on call" -->', '<p>No Doula</p>', '<p>Take off</p> <!-- voice:ignore: a quotation -->'].join('\n');
		expect(findInSvelte('a.svelte', svelte)).toEqual([]);
		expect(findInStrings('a.ts', "// 'Nobody yet'\nconst a = 'Add due date';")).toEqual([]);
	});

	it('finds no refused form anywhere a person reads', () => {
		expect(offenses.map((offense) => `${offense.file}:${offense.line} "${offense.text}" -- say "${offense.say}"`)).toEqual([]);
	});
});
