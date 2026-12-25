/**
 * What a birth or postpartum contract usually covers, in words a Practice
 * can keep or change. A `[blank]` is a number only the Practice knows.
 */
import { writeTerms } from './contractProse.js';
import type { RatesResponse } from './rates.js';

/**
What a Practice sells, which decides the topics that fit its one Contract.
*/
export type CareSold = 'birth' | 'postpartum' | 'both';

interface Ask {
	blank: string;
	question: string;
	example: string;
}

export interface Topic {
	key: string;
	title: string;
	text: string;
	asks?: readonly Ask[];
	/**
	Ticked when the question opens: most contracts have it.
	*/
	isUsual?: boolean;
	/**
	The Practices these words fit, where they do not fit every one.
	*/
	soldAs?: readonly CareSold[];
}

const WITH_POSTPARTUM: readonly CareSold[] = ['postpartum', 'both'];

const RETAINER: Ask = { blank: '[retainer]', question: 'Due when the Client signs', example: '$400' };
const DUE_WEEKS: Ask = { blank: '[due weeks]', question: 'Weeks pregnant when the rest is due', example: '36' };
const REFUND_WEEKS: Ask = { blank: '[refund weeks]', question: 'Weeks pregnant when refunds stop', example: '34' };
const ON_CALL_WEEKS: Ask = { blank: '[on-call weeks]', question: 'Weeks pregnant when on call starts', example: '38' };
const PAY_DAYS: Ask = { blank: '[pay days]', question: 'Days to pay each Invoice', example: '7' };

/*
 * A Practice that sells both has one Contract Template (#4625). Its topics
 * name the kind of care wherever a rule belongs to one, and what is included
 * is asked on each Contract. ADR-0084: nothing refunds or expires unused
 * hours by itself, so no words here say it does.
 */
export const TOPICS: readonly Topic[] = [
	{
		key: 'included',
		title: 'What’s included',
		text: '• [prenatal visits] prenatal visits\n• Support at the birth\n• [postpartum visits] postpartum visits',
		asks: [
			{ blank: '[prenatal visits]', question: 'Prenatal visits', example: '3' },
			{ blank: '[postpartum visits]', question: 'Postpartum visits', example: '2' }
		],
		isUsual: true,
		soldAs: ['birth']
	},
	{
		key: 'included',
		title: 'What’s included',
		text: '• Care for you and your baby at home\n• Help with feeding, sleep and recovery\n• Light help around the house',
		isUsual: true,
		soldAs: ['postpartum']
	},
	{ key: 'included', title: 'What’s included', text: '{{scope_of_service}}', isUsual: true, soldAs: ['both'] },
	{
		key: 'paying',
		title: 'Paying',
		text: 'The price is {{price}}.\n\n• [retainer] is due when you sign\n• The rest is due by [due weeks] weeks',
		asks: [RETAINER, DUE_WEEKS],
		isUsual: true,
		soldAs: ['birth']
	},
	{
		key: 'paying',
		title: 'Paying',
		text: 'The price is {{price}}.\n\n• [retainer] is due when you sign\n• The rest is due within [pay days] days of each invoice',
		asks: [RETAINER, PAY_DAYS],
		isUsual: true,
		soldAs: ['postpartum']
	},
	{
		key: 'paying',
		title: 'Paying',
		text: 'The price is {{price}}.\n\n• [retainer] is due when you sign\n• For a birth, the rest is due by [due weeks] weeks\n• For postpartum care, the rest is due within [pay days] days of each invoice',
		asks: [RETAINER, DUE_WEEKS, PAY_DAYS],
		isUsual: true,
		soldAs: ['both']
	},
	{
		key: 'shifts',
		title: 'Shifts',
		text: 'Each shift is at least [shift hours] hours.',
		asks: [{ blank: '[shift hours]', question: 'Shortest shift, in hours', example: '4' }],
		isUsual: true,
		soldAs: WITH_POSTPARTUM
	},
	{
		key: 'changing-a-shift',
		title: 'Changing a shift',
		text: 'To change or cancel a shift, let us know at least [shift notice] hours ahead.',
		asks: [{ blank: '[shift notice]', question: 'Hours of notice to change a shift', example: '24' }],
		isUsual: true,
		soldAs: WITH_POSTPARTUM
	},
	{
		key: 'hours-left',
		title: 'Hours not used',
		text: 'If there are hours left when your care ends, we’ll agree together what to do about them.',
		isUsual: true,
		soldAs: WITH_POSTPARTUM
	},
	{
		key: 'early-or-late',
		title: 'If your baby comes early or late',
		text: 'Postpartum care starts when your baby comes home. If that’s earlier or later than we planned, we’ll agree on new dates together.',
		isUsual: true,
		soldAs: WITH_POSTPARTUM
	},
	{
		key: 'sickness',
		title: 'If someone is sick',
		text: 'If anyone at home is sick, let us know before the shift. If your doula is sick, we’ll let you know and find another time or another doula.',
		isUsual: true,
		soldAs: WITH_POSTPARTUM
	},
	{
		key: 'canceling',
		title: 'Canceling',
		text: 'If you need to cancel, let us know at least [days] days ahead.',
		asks: [{ blank: '[days]', question: 'Days of notice to cancel', example: '14' }],
		isUsual: true
	},
	{
		key: 'refunds',
		title: 'Refunds',
		text: 'If you cancel before [refund weeks] weeks, we’ll refund what you’ve paid, less what was due when you signed.',
		asks: [REFUND_WEEKS],
		soldAs: ['birth']
	},
	{
		key: 'refunds',
		title: 'Refunds',
		text: 'For a birth, if you cancel before [refund weeks] weeks, we’ll refund what you’ve paid, less what was due when you signed.',
		asks: [REFUND_WEEKS],
		soldAs: ['both']
	},
	{
		key: 'on-call',
		title: 'On call',
		text: 'Your doula is on call from [on-call weeks] weeks until your baby is born.',
		asks: [ON_CALL_WEEKS],
		isUsual: true,
		soldAs: ['birth']
	},
	{
		key: 'on-call',
		title: 'On call',
		text: 'For a birth, your doula is on call from [on-call weeks] weeks until your baby is born.',
		asks: [ON_CALL_WEEKS],
		isUsual: true,
		soldAs: ['both']
	},
	{
		key: 'backup',
		title: 'Backup doula',
		text: 'If your doula can’t be there, a backup doula from {{practice_name}} will come. The price stays the same.',
		isUsual: true
	},
	{
		key: 'not-medical',
		title: 'What a doula doesn’t do',
		text: 'Your doula doesn’t give medical care or medical advice. Your midwife or doctor does.',
		isUsual: true
	},
	{ key: 'photos', title: 'Photos', text: 'We’ll ask you before we share any photo of you or your family.' },
	{ key: 'privacy', title: 'Privacy', text: 'We keep what you tell us private, and share it only with the people caring for you.' }
];

export const topicsFor = (care?: CareSold): readonly Topic[] => TOPICS.filter(({ soldAs }) => soldAs?.some((sold) => sold === care) ?? true);

/**
What the Practice sells, by the Rates it has set; nothing before it sets one.
*/
export function careSold({ rates, postpartumHours }: RatesResponse): CareSold | undefined {
	const isSold = (kind: string) => rates.some((rate) => rate.kind === kind && rate.amountCents !== undefined);
	const hasPostpartum = isSold('postpartum') || postpartumHours.hourlyCents !== undefined;
	if (isSold('birth')) return hasPostpartum ? 'both' : 'birth';
	return hasPostpartum ? 'postpartum' : undefined;
}

const OPENING = 'This agreement is between {{practice_name}} and {{client_name}} for doula services.';
const DATES = { title: 'Dates of care', text: '{{engagement_start_date}} through {{engagement_end_date}}' };
const PRICE = { title: 'Price', text: '{{price}}' };
export const SIGNING = { title: 'Signing', text: 'By signing below, we both agree to these terms.' };

/**
A topic's words with its blanks filled from what was answered; one with no answer stays a blank.
*/
export function topicText({ text, asks = [] }: Topic, answers: Record<string, string>): string {
	let filled = text;
	for (const { blank } of asks) filled = filled.replace(blank, () => answers[blank]?.trim() || blank);
	return filled;
}

export const exampleAnswers = (topic: Topic): Record<string, string> =>
	Object.fromEntries((topic.asks ?? []).map(({ blank, example }) => [blank, example]));

/**
The first draft of a Practice's terms, from the topics picked and the numbers typed.
*/
export function draftTerms(picked: readonly Topic[], answers: Record<string, string>): string {
	const sections = picked.map((topic) => ({ title: topic.title, text: topicText(topic, answers) }));
	const hasPrice = picked.some(({ text }) => text.includes('{{price}}'));
	return writeTerms({ opening: OPENING, sections: [DATES, ...(hasPrice ? [] : [PRICE]), ...sections, SIGNING] });
}
