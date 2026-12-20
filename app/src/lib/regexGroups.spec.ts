import { describe, expect, it } from 'vitest';
import { groupsOf } from './regexGroups.js';

const exec = (pattern: RegExp, text: string) => {
	const match = pattern.exec(text);
	if (match === null) throw new Error('no match');
	return match;
};

describe('groupsOf', () => {
	it('names each group the pattern captured', () => {
		const match = exec(/(?<year>\d{4})-(?<month>\d{2})/, '2027-01');
		expect(groupsOf(match, 'month', 'year')).toEqual({ month: '01', year: '2027' });
	});

	it('refuses a group that took no part in the match', () => {
		const match = exec(/(?<head>a)(?<tail>b)?/, 'a');
		expect(() => groupsOf(match, 'head', 'tail')).toThrow('matched without the group tail');
	});

	it('refuses a group the pattern does not have', () => {
		const match = exec(/a/, 'a');
		expect(() => groupsOf(match, 'head')).toThrow('matched without the group head');
	});
});
