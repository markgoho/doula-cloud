import { expect, it } from 'vitest';
import { askCopy, pick } from '#lib/server/askCopy.js';

it('reads the copy document, and refuses a name it does not have', () => {
	expect(pick(askCopy.page, ['button'])).toEqual({ button: 'Ask' });
	expect(() => pick(askCopy.lines, ['nothing'])).toThrow('no line named "nothing"');
});
