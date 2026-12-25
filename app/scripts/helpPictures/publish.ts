// What becomes of each picture when two cold runs are held against what is published.

/**
A picture's two files, its bytes and its facts. One that isn't there is empty.
*/
export type Taken = readonly Uint8Array[];

export type Fate = 'as it was' | 'unsteady' | 'added' | 'replaced';

const isSame = (a: Taken, b: Taken) => a.length === b.length && a.every((bytes, index) => Buffer.compare(bytes, b[index] ?? Buffer.alloc(0)) === 0);

/**
A run that took the published picture settles it, whatever the other took.
*/
export function fateOf(taken: Taken, takenAgain: Taken, published: Taken): Fate {
	if (isSame(taken, published) || isSame(takenAgain, published)) return 'as it was';
	if (!isSame(taken, takenAgain)) return 'unsteady';
	return published.every((bytes) => bytes.length === 0) ? 'added' : 'replaced';
}

/**
The published pictures whose shot is gone from a page the runs took.
*/
export function goneFrom(run: { pages: readonly string[]; pictures: readonly string[] }, publishedNames: readonly string[]): string[] {
	return publishedNames.filter((name) => run.pages.includes(name.slice(0, name.lastIndexOf('/'))) && !run.pictures.includes(name));
}
