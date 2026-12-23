import { describe, expect, it } from 'vitest';

import { actionTitle, titledActions } from './activityEntry.js';

/*
 * #3624's checks on activity titles: no title is a sentence. Which actions
 * need a title is the type check's: the table is keyed by `ActivityAction`,
 * written from the Go catalog.
 */

describe('every action title (#3624)', () => {
	it('keeps every title short, with no full stop and no person named in it', () => {
		const long = titledActions().filter((action) => actionTitle(action).split(' ').length > 5);
		const sentences = titledActions().filter((action) => /[.:;]|\b(the Client|you|her|his|their)\b/i.test(actionTitle(action)));

		expect(long).toEqual([]);
		expect(sentences).toEqual([]);
	});
});
