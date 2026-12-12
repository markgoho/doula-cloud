import { describe, expect, it } from 'vitest';
import { holdChangeFocus, takeChangeFocus } from './changeFocus.js';

describe('the Change focus hand-off (#2754)', () => {
	it('gives the record the row to focus, once', () => {
		holdChangeFocus('phone');

		expect(takeChangeFocus()).toBe('phone');
		expect(takeChangeFocus()).toBeUndefined();
	});

	it('holds the latest row when Change is pressed twice', () => {
		holdChangeFocus('phone');
		holdChangeFocus('email');

		expect(takeChangeFocus()).toBe('email');
	});

	it('holds nothing before a Change is pressed', () => {
		expect(takeChangeFocus()).toBeUndefined();
	});
});
