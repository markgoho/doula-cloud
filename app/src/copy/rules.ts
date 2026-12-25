/*
 * The copy rules that more than one place holds its words to: what each refuses
 * in one line a person reads. The app's own checks (`src/lib/copy.*.usage.spec.ts`)
 * say why each rule is there, find the lines, and honor `voice:ignore`; Help on
 * the marketing site (`site/src/lib/help/`) reads the same rules over its pages.
 *
 * It is outside `src/lib` and `src/routes` because those checks read every quoted
 * string there, and the words a rule refuses would be refused here.
 */

const PRONOUNS = ['she', 'her', 'hers', 'herself', 'he', 'him', 'his', 'himself'];

// "them" as the one a message or a reminder goes to: a person, never a
// plural of things (limit 1 in `copy.pronoun.usage.spec.ts`, #2198). Not "ask": "asks them" is
// how a Plan Template says it asks its questions.
const SINGULAR_THEM =
	/\b(?:sends?|sent|emails?|emailed|tells?|told|invites?|invited|reminds?|reminded|messages?|messaged|notify|notifies|notified|lets?)\s+(?:to\s+)?them\b/i;

// "their" before one thing a person has, in the singular: "lists you as their
// Doula", "their name". A singular noun after "their" is one person's, where
// "their invoices" is a plural of things and is left alone (the same limit).
// "they" stays out: only a verb that is singular-only could tell it apart.
const SINGULAR_THEIR =
	/\btheir\s+(?:doula|client|owner|admin|staff member|practice|name|email|phone|contract|invoice|birth plan|due date|engagement)\b(?!s)/i;

/**
The pronouns for a person in one line.
*/
export function pronounsIn(text: string): string[] {
	const found = PRONOUNS.filter((word) => new RegExp(String.raw`\b${word}\b`, 'i').test(text));
	if (SINGULAR_THEM.test(text)) found.push('them');
	if (SINGULAR_THEIR.test(text)) found.push('their');
	return found;
}

// Two hyphens with a space (or the line's edge) either side: a dash typed
// as hyphens, including one that opens or closes a wrapped line of prose.
// `--token` (a CSS custom property) and `a--b` (a BEM modifier) touch a
// word on one side, so neither is a dash.
const DOUBLE_HYPHEN = /(?:^|\s)--(?:\s|$)/;

export function hasDoubleHyphen(text: string): boolean {
	return DOUBLE_HYPHEN.test(text);
}

const DOMAIN_NOUN =
	/\b(?:this|that|these|those|the|each|every|an?|your|its|no|any|one)\s+(?:practice|engagement|invoice|contract|client|visit|credit)s?\b/i;
const LOWERCASE_NOUN = /\s(?:practice|engagement|invoice|contract|client|visit|credit)s?\b/;

/**
The phrases in one line of copy that point at a record in lowercase.
*/
export function lowercasePhrases(text: string): string[] {
	const pattern = new RegExp(DOMAIN_NOUN.source, 'gi');
	return text
		.matchAll(pattern)
		.map((match) => match[0])
		.filter((phrase) => LOWERCASE_NOUN.test(phrase))
		.toArray();
}

// The words of a control agree with what it leads to, and one fact has one name (#3667).
// `isFailureVoice` is the voice of a failure and its contractions, which legal text and screens behind a Flag keep out of.
const REFUSED: readonly { pattern: RegExp; say: string; isFailureVoice?: boolean }[] = [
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
	{ pattern: /^Failed to (?!fetch)/, say: "We couldn't load, We couldn't save", isFailureVoice: true },
	{ pattern: /\b(?:[Cc]ould not|[Cc]annot)\b(?!-)/, say: "couldn't, can't", isFailureVoice: true }
];

/**
What to say in place of each refused form in one line. `hasFailureVoice` is false for a line that has not had that pass.
*/
export function refusedForms(text: string, hasFailureVoice = true): string[] {
	return REFUSED.filter(({ pattern, isFailureVoice }) => pattern.test(text) && (hasFailureVoice || isFailureVoice !== true)).map(({ say }) => say);
}

const LOG_IN = /\blog(?:ged|ging)?[ -](?:in|out)\b/i;

export function hasLogIn(text: string): boolean {
	return LOG_IN.test(text);
}

const LOGIN_NOUN = /(?<![\w/.$-])logins?(?![\w/(=-]|\.\w)/i;
const BARE_TOKEN = /(['"`])login\1/g;
// A Go error opens with its package's name.
const NOT_READ = /^[a-z]+: |^\s*(?:SELECT|INSERT|UPDATE|CREATE ROLE)\b/;

/**
"login" as the thing a person signs in to, which is an account (#2148).
*/
export function hasLoginNoun(text: string): boolean {
	return text.trim() !== 'login' && !NOT_READ.test(text) && LOGIN_NOUN.test(text.replaceAll(BARE_TOKEN, ''));
}

// "Staff" followed by a verb: the Practice's own people as the one who acts (#2221).
export const STAFF_AS_ACTOR_FORM = /\bStaff\s+(?:issues?|sends?|creates?|records?|adds?|approves?|has|have|must|needs?|will|can|should|did|does)\b/;
