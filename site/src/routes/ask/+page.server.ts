import type { AskPageCopy } from '#lib/ask.js';
import { askCopy, pick } from '#lib/askWords.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = (): { copy: AskPageCopy } => ({
	copy: {
		page: pick(askCopy.page, ['title', 'description', 'heading', 'lead', 'notice', 'notice-link', 'starters', 'label', 'button', 'writing', 'ready', 'source', 'more', 'asked', 'key-enter', 'key-down', 'key-down-name', 'key-escape']),
		lines: pick(askCopy.lines, ['try-again', 'empty', 'too-long', 'limit-hour', 'limit-day', 'unavailable', 'no-script']),
		questions: askCopy.questions,
		saved: askCopy.saved.filter(({ question }) => askCopy.questions.some((pressed) => pressed.question === question))
	}
});
