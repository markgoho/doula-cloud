/**
 * What a birth or postpartum contract usually covers, in words a Practice
 * can keep or change. A `[blank]` is a number only the Practice knows.
 */
import { writeTerms } from './contractProse.js';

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
}

export const TOPICS: readonly Topic[] = [
	{
		key: 'included',
		title: 'What’s included',
		text: '• [prenatal visits] prenatal visits\n• Support at the birth\n• [postpartum visits] postpartum visits',
		asks: [
			{ blank: '[prenatal visits]', question: 'Prenatal visits', example: '3' },
			{ blank: '[postpartum visits]', question: 'Postpartum visits', example: '2' }
		],
		isUsual: true
	},
	{
		key: 'paying',
		title: 'Paying',
		text: 'The price is {{price}}.\n\n• [retainer] is due when you sign\n• The rest is due by [due weeks] weeks',
		asks: [
			{ blank: '[retainer]', question: 'Due when the Client signs', example: '$400' },
			{ blank: '[due weeks]', question: 'Weeks pregnant when the rest is due', example: '36' }
		],
		isUsual: true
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
		asks: [{ blank: '[refund weeks]', question: 'Weeks pregnant when refunds stop', example: '34' }]
	},
	{
		key: 'on-call',
		title: 'On call',
		text: 'Your doula is on call from [on-call weeks] weeks until your baby is born.',
		asks: [{ blank: '[on-call weeks]', question: 'Weeks pregnant when on call starts', example: '38' }],
		isUsual: true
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
