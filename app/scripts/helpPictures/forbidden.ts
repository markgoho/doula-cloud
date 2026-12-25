import type { FlagKey } from '../../src/lib/bff.generated';
import { neverPublicIn } from '../../src/copy/neverPublic';

// What only shows with each Flag on. Help says nothing about work behind a Flag. Settings' "Medicaid billing, Off" is what everyone has with that one off, so it is no sign of it.
const FLAGGED: Readonly<Partial<Record<FlagKey, RegExp>>> = {
	'medicaid-billing': /^Claims$|\bclaim (?:payments|charges)\b|\bprogram enrollments?\b/i,
	assistants: /\bAI assistants?\b/i
};

/**
Each line of a screen's text that no public picture may hold, with the reason.
*/
export function forbiddenLines(text: string): string[] {
	const found: string[] = [];
	for (const line of text.split('\n')) {
		for (const { what } of neverPublicIn(line)) found.push(`${what}: "${line.trim()}"`);
		for (const [flag, pattern] of Object.entries(FLAGGED)) {
			if (pattern.test(line)) found.push(`work behind the ${flag} Flag: "${line.trim()}"`);
		}
	}
	return found;
}
