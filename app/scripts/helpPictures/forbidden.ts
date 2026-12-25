import type { FlagKey } from '../../src/lib/bff.generated';

// What no public picture may show. ADR-0087: real doula groups go by nearly the repo's own Practice name.
const NEVER_SHOWN: readonly { what: string; pattern: RegExp }[] = [
	{ what: "the repo's own Practice name", pattern: /\brooted\b/i },
	{ what: 'a test address', pattern: /\bsim\.doula\.cloud|\bexample\.(?:com|org|net)|\.invalid\b|\.test\b/i },
	{ what: "this machine's address", pattern: /localhost|127\.0\.0\.1/i },
	{
		what: 'test wording',
		pattern: /\b(?:sandbox|test mode|emulator|demo|e2e|lorem ipsum|test (?:prose|practice|street|client|address|data))\b|demo-seed|<\/?script/i
	}
];

// What only shows with each Flag on. Help says nothing about work behind a Flag. Settings' "Medicaid billing, Off" is what everyone has with that one off, so it is no sign of it.
const FLAGGED: Readonly<Record<FlagKey, RegExp | undefined>> = {
	example: undefined,
	'medicaid-billing': /^Claims$|\bclaim (?:payments|charges)\b|\bprogram enrollments?\b/i,
	assistants: /\bAI assistants?\b/i
};

/**
Each line of a screen's text that no public picture may hold, with the reason.
*/
export function forbiddenLines(text: string): string[] {
	const found: string[] = [];
	for (const line of text.split('\n')) {
		for (const { what, pattern } of NEVER_SHOWN) {
			if (pattern.test(line)) found.push(`${what}: "${line.trim()}"`);
		}
		for (const [flag, pattern] of Object.entries(FLAGGED)) {
			if (pattern?.test(line)) found.push(`work behind the ${flag} Flag: "${line.trim()}"`);
		}
	}
	return found;
}
