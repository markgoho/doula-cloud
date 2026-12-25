/*
 * What no picture of Help may show and none of its words may say (ADR-0087):
 * the repo's own made-up Practice, whose name real doula groups go by, a made
 * up address, and anything that is plainly a test. Help's words are held to it
 * by `site/src/lib/help/wordChecks.ts`, and the screens in its pictures by
 * `app/scripts/helpPictures/forbidden.ts`.
 */
const NEVER_PUBLIC: readonly { what: string; pattern: RegExp }[] = [
	{ what: "the repo's own Practice name", pattern: /\brooted\b/i },
	{ what: 'a test address', pattern: /\bsim\.doula\.cloud\b|\bexample\.(?:com|net|org)\b|[\w-]\.(?:example|invalid|test)\b/i },
	{ what: "this machine's address", pattern: /\blocalhost\b|\b127\.0\.0\.1\b/i },
	{
		what: 'test wording',
		pattern:
			/\b(?:sandbox|emulator|demo|e2e|lorem ipsum)\b|\b(?:dummy|fake|sample|test)\s+(?:account|address|admin|card|client|contract|data|doula|email|invoice|mode|owner|practice|prose|street|user)s?\b|<\/?script/i
	},
	{ what: 'an unfinished note', pattern: /\b(?:TBD|TODO)\b/ }
];

/**
What one line holds that is never public, each with the words found.
*/
export function neverPublicIn(text: string): { what: string; found: string }[] {
	return NEVER_PUBLIC.flatMap(({ what, pattern }) => {
		const found = pattern.exec(text)?.[0];
		return found === undefined ? [] : [{ what, found }];
	});
}

/**
The demo Practice's Client whose pregnancy ended. Help explains a loss in words, and no picture shows a Client after one.
*/
export const CLIENT_AFTER_A_LOSS = { givenName: 'Mira', familyName: 'Castellanos' };

/**
Finds that Client, by the given name alone.
*/
export const NAMES_CLIENT_AFTER_A_LOSS = new RegExp(String.raw`\b${CLIENT_AFTER_A_LOSS.givenName}\b`);
