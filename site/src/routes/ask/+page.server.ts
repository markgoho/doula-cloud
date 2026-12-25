import type { AskPageCopy } from '#lib/ask.js';
import { askCopy, pick } from '#lib/server/askCopy.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = (): { copy: AskPageCopy } => ({
	copy: {
		page: pick(askCopy.page, ['title', 'description', 'heading', 'lead', 'notice', 'notice-link', 'starters', 'label', 'button', 'writing', 'ready', 'source']),
		lines: pick(askCopy.lines, ['try-again', 'empty', 'too-long', 'limit-hour', 'limit-day', 'unavailable', 'no-script']),
		questions: askCopy.questions
	}
});
