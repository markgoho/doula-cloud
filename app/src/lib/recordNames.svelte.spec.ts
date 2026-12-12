import { beforeEach, describe, expect, it } from 'vitest';
import { forgetRecordNames, knownName, rememberRecordNames } from './recordNames.svelte.js';

describe('recordNames', () => {
	beforeEach(forgetRecordNames);

	it('knows no name until a screen has written one', () => {
		expect(knownName('e1')).toBeUndefined();
	});

	it('gives back the name a screen wrote for an Engagement', () => {
		rememberRecordNames([
			{ engagementId: 'e1', name: 'Millie Boyd' },
			{ engagementId: 'e2', name: 'Morgan Grier' }
		]);

		expect(knownName('e1')).toBe('Millie Boyd');
		expect(knownName('e2')).toBe('Morgan Grier');
	});

	it('keeps the latest name written and skips a row with no name or no Engagement', () => {
		rememberRecordNames([
			{ engagementId: 'e1', name: 'Camille Boyd' },
			{ engagementId: 'e1', name: 'Millie Boyd' },
			{ engagementId: 'e3' },
			{ name: 'Nobody' }
		]);

		expect(knownName('e1')).toBe('Millie Boyd');
		expect(knownName('e3')).toBeUndefined();
	});
});
