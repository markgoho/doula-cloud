export type NonEmpty<T> = [T, ...T[]];

export type ReadonlyNonEmpty<T> = readonly [T, ...T[]];

export function soleOf<T>(list: readonly T[]): T | undefined {
	return list.length === 1 ? list[0] : undefined;
}

export function nonEmptyOf<T extends NonNullable<unknown>>(list: readonly T[]): NonEmpty<T> | undefined {
	const [first, ...rest] = list;
	return first === undefined ? undefined : [first, ...rest];
}

export function wrapAt<T>(list: ReadonlyNonEmpty<T>, index: number): T {
	const slot = index % list.length;
	let picked = list[0];
	for (const [position, item] of list.entries()) {
		if (position === slot) picked = item;
	}
	return picked;
}

export function firstWord(text: string): string {
	return text.trim().split(/\s+/, 1).join('');
}
