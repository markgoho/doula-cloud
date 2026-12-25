import { describe, expect, it } from 'vitest';

/*
 * A Client keeps one color on every screen, so it comes from the Client's own
 * id. An Engagement's id gave the same Client a second color, and a third on
 * the next Engagement.
 */
const sources = import.meta.glob<string>('/src/**/*.svelte', { query: '?raw', import: 'default', eager: true });

const COLORED_BY_ENGAGEMENT = /(?:personId=\{|clientHueId:|(?:avatarId|personOf)\b\s*(?:=|\())[^\n]*\bengagementId\b/;

describe("a Client's color", () => {
	it('comes from no Engagement', () => {
		const offenders = Object.entries(sources).filter(([, source]) => COLORED_BY_ENGAGEMENT.test(source)).map(([path]) => path);

		expect(Object.keys(sources).length).toBeGreaterThan(100);
		expect(offenders).toEqual([]);
	});

	it.each(['<Avatar personId={visit.engagementId} />', 'const personOf = (visit) => visit.engagementId;', 'clientHueId: row.engagementId'])('refuses %s', (line) => {
		expect(COLORED_BY_ENGAGEMENT.test(line)).toBe(true);
	});
});
