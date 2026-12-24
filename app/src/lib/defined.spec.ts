import { describe, expect, it } from 'vitest';
import { defined } from './defined.js';
import { parseJson } from './readJson.js';

describe('defined', () => {
	it.each([0, '', false])('gives back %j, which is a value', (value) => {
		expect(defined(value)).toBe(value);
	});

	it.each([undefined, parseJson<unknown>('null')])('throws on %j, naming what is missing', (value) => {
		expect(() => defined(value, 'the next step')).toThrow('expected the next step to be defined');
	});
});
