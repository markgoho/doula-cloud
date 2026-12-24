// PROTOTYPE (#4427). Every answer is written by hand from the site's own
// pages. No model has been called.
import { TERMS, creditPriceForCopy, versionInForce } from '../src/lib/legal.js';

const price = creditPriceForCopy(versionInForce(TERMS, new Date()));

export interface Source {
	name: string;
	path: string;
}

export interface Reply {
	kind: 'answer' | 'unknown' | 'care' | 'law' | 'person' | 'else' | 'limit' | 'spent';
	text: string[];
	sources?: Source[];
}

const PRICING = { name: 'What DoulaCloud costs', path: '/pricing' };
const HOME = { name: 'What DoulaCloud does', path: '/' };
const SUPPORT = { name: 'Support and billing', path: '/support' };
const ON_CALL = { name: 'Doula on-call schedule', path: '/doula-on-call-schedule' };
const HONEYBOOK = { name: 'DoulaCloud and HoneyBook for a doula practice', path: '/compare/honeybook' };

const answer = (text: string[], ...sources: Source[]): Reply => ({ kind: 'answer', text, sources });

export const ANSWERS: Record<string, Reply> = {
	'What does it cost?': answer(
		[`${price} for each birth you take on, with the visits before and after it. Your first three are free.`, "There's no monthly fee. Sales tax is added where it applies."],
		PRICING
	),
	'What counts as a birth?': answer(
		[
			'Each birth you take on is one Credit, with the visits before and after it. Twins are one birth.',
			`Postpartum care you start separately from a birth is another ${price}. So is a past client's next baby.`
		],
		PRICING
	),
	'Do I pay in a month with no births?': answer(["No. There's no subscription, so if you don't take on anyone in a month, you pay nothing."], PRICING),
	'Can I get a refund?': answer(
		[
			"Yes, for any Credit you've bought and haven't used, up to three years after the day you bought it. A Credit pays for one birth.",
			"Email hello@doula.cloud. You don't need a reason. Free Credits can't be refunded."
		],
		PRICING,
		SUPPORT
	),
	'Does it do birth plans?': answer(['Yes. You write the birth plan, and your client downloads it as a PDF.'], HOME),
	'Can my second doula share on-call?': answer(
		[
			"Yes, if you're both in the same practice. You can each take different days of the same birth, or alternate nights or weeks.",
			'An owner or an admin sets the days. The On call screen shows any day nobody is on call.'
		],
		ON_CALL
	),
	'Can my clients book a visit?': answer(
		["No. DoulaCloud has no page where a client books a visit. Your client can ask for one, and you add it to the schedule."],
		HOME,
		HONEYBOOK
	),
	'Can I get my data out if I leave?': answer(['Yes. You can download everything and delete your practice yourself, without a call.'], HOME),
	'How is it different from HoneyBook?': answer(
		[
			`DoulaCloud charges ${price} for each birth. HoneyBook charges a flat price, which can cost less if you take on a lot of births.`,
			'HoneyBook is open today. DoulaCloud opens in January 2027. The comparison page says where HoneyBook is the better pick.'
		],
		HONEYBOOK
	)
};

export const GROUPS = [
	{ name: 'Price', questions: ['What does it cost?', 'What counts as a birth?', 'Do I pay in a month with no births?', 'Can I get a refund?'] },
	{ name: 'What it does', questions: ['Does it do birth plans?', 'Can my second doula share on-call?', 'Can my clients book a visit?'] },
	{ name: 'Switching and leaving', questions: ['How is it different from HoneyBook?', 'Can I get my data out if I leave?'] }
];

export const STARTERS = ['What does it cost?', 'Can my second doula share on-call?', 'Can I get my data out if I leave?'];

// The fixed lines decided on #4426, and the three this page adds.
export const FIXED = {
	unknown: { kind: 'unknown', text: ["This site doesn't say. Email hello@doula.cloud. A person reads every email."] },
	care: {
		kind: 'care',
		text: ["This can't advise on care in pregnancy, birth or after. Ask a midwife, doctor or nurse. If someone is in danger now, call 911."]
	},
	law: { kind: 'law', text: ["This can't say what the law means for your practice. A lawyer in your state can."], sources: [{ name: 'Contractor doulas', path: '/contractor-doulas' }] },
	person: { kind: 'person', text: ['Email hello@doula.cloud. A person reads every email.'] },
	else: { kind: 'else', text: ["This answers questions about DoulaCloud and the site's guides, like what it does and what it costs."] },
	limit: { kind: 'limit', text: ["You've asked 10 questions in the last hour. Try again later, or email hello@doula.cloud."] },
	spent: { kind: 'spent', text: ["Questions can't be answered here right now. Email hello@doula.cloud. A person reads every email."] }
} satisfies Record<string, Reply>;

export const SAMPLE: Record<Reply['kind'], string> = {
	answer: 'Can my second doula share on-call?',
	unknown: 'Does it connect to Google Calendar?',
	care: 'How do I help with back labor?',
	law: 'Do I have to treat my contractor as an employee in California?',
	person: 'Can I get a discount?',
	else: 'Write me an Instagram post',
	limit: 'Does it do birth plans?',
	spent: 'Does it do birth plans?'
};

const KEYWORDS: [RegExp, string][] = [
	[/honeybook|different|dubsado|doulado|compare/i, 'How is it different from HoneyBook?'],
	[/refund|money back/i, 'Can I get a refund?'],
	[/no births|slow month|monthly|subscription/i, 'Do I pay in a month with no births?'],
	[/twins|counts as/i, 'What counts as a birth?'],
	[/cost|price|pay|how much|free/i, 'What does it cost?'],
	[/birth plan/i, 'Does it do birth plans?'],
	[/on.?call|backup|second doula/i, 'Can my second doula share on-call?'],
	[/book|intake/i, 'Can my clients book a visit?'],
	[/data|export|leave|cancel|download/i, 'Can I get my data out if I leave?']
];

export function replyTo(question: string): Reply {
	if (ANSWERS[question]) return ANSWERS[question];
	for (const [kind, sample] of Object.entries(SAMPLE)) {
		if (sample === question && kind !== 'answer') return FIXED[kind as keyof typeof FIXED];
	}
	if (/labor|bleed|pain|contraction/i.test(question)) return FIXED.care;
	if (/discount|sign in|partner/i.test(question)) return FIXED.person;
	const known = KEYWORDS.find(([pattern]) => pattern.test(question));
	return known ? ANSWERS[known[1]]! : FIXED.unknown;
}
