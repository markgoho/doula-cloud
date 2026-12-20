export type NonEmpty<T> = [T, ...T[]];

export type ReadonlyNonEmpty<T> = readonly [T, ...T[]];

export function soleOf<T>(list: readonly T[]): T | undefined {
	return list.length === 1 ? list[0] : undefined;
}

export function firstWord(text: string): string {
	return text.trim().split(/\s+/, 1).join('');
}
