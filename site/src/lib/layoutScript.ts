import { groupsOf } from '../../../app/src/lib/regexGroups.js';
import { primitiveSpecs } from '../../../app/src/lib/primitives/primitives.js';

const ATTRIBUTES_BY_TAG = new Map<string, Set<string>>([
	...primitiveSpecs.map((spec): [string, Set<string>] => [spec.tagName, new Set(Object.keys(spec.defaults))]),
	['icon-l', new Set(['space', 'label'])]
]);

const OPENING_TAG = /<(?<tag>[a-z]+-l)(\s[^>]*)?>/g;
const QUOTED_VALUE = /="[^"]*"|='[^']*'/g;
const ATTRIBUTE_NAME = /[a-z][a-z-]*/g;

export function layoutNeedingScript(html: string): string[] {
	const found: string[] = [];
	for (const match of html.matchAll(OPENING_TAG)) {
		const needing = ATTRIBUTES_BY_TAG.get(groupsOf(match, 'tag').tag);
		const names = (match.at(2) ?? '').replaceAll(QUOTED_VALUE, '').match(ATTRIBUTE_NAME) ?? [];
		if (needing !== undefined && names.some((name) => needing.has(name))) found.push(match[0]);
	}
	return found;
}
