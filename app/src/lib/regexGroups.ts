export function groupsOf<Name extends string>(match: RegExpExecArray, ...names: Name[]): Record<Name, string> {
	const groups: Record<string, string> = {};
	for (const name of names) {
		const value = match.groups?.[name];
		if (value === undefined) throw new Error(`The pattern ${match[0]} matched without the group ${name}`);
		groups[name] = value;
	}
	return groups;
}
