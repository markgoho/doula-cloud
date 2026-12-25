/**
 * What no picture of Help may show, and no words of Help may say: the repo's
 * own made-up Practice, and anything that is plainly a test. In public the
 * Practice is Lantern Street Doulas (ADR-0087).
 */
const FORBIDDEN = [
	/\bRooted\s+Birth\b/i,
	/\bexample\.(?:com|net|org)\b/i,
	/[\w-]\.(?:example|invalid|localhost|test)\b/i,
	/\blocalhost\b/i,
	/\b(?:dummy|fake|sample|test)\s+(?:account|admin|address|card|client|contract|data|doula|email|invoice|mode|owner|practice|user)s?\b/i,
	/\blorem ipsum\b/i,
	/\b(?:TBD|TODO)\b/
];

export function forbiddenNames(text: string): string[] {
	return FORBIDDEN.flatMap((pattern) => pattern.exec(text)?.[0] ?? []);
}
