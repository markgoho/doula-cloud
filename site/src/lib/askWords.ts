import markdown from '../../../docs/copy/ask-page.md?raw';
import { parseAskCopy } from '#lib/askCopy.js';

/**
 * The Q&A's words, read once at build time. A page that ships JavaScript takes
 * them from its server `load`, so the whole document is never sent.
 */
export const askCopy = parseAskCopy(markdown);

/**
 * The lines asked for by name. A name the copy doesn't have fails the build.
 */
export function pick<Name extends string>(from: Record<string, string>, names: readonly Name[]): Record<Name, string> {
	const picked: Partial<Record<Name, string>> = {};
	for (const name of names) {
		const line = from[name];
		if (line === undefined) throw new Error(`docs/copy/ask-page.md has no line named "${name}".`);
		picked[name] = line;
	}
	return picked as Record<Name, string>;
}
