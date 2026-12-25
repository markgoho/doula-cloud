import { READERS, SECTIONS, SHARED_PAGES } from './content/pages.js';

/**
 * Every address of Help, as the files a build makes for them.
 */
export function helpFiles(): string[] {
	const sections = SECTIONS.map(({ key }) => key);
	const readers = READERS.map(({ key }) => key);
	const pages = [
		...readers,
		...sections,
		...SHARED_PAGES.map(({ key }) => key),
		...readers.flatMap((reader) => sections.map((section) => `${reader}/${section}`))
	];
	return ['help.html', ...pages.map((page) => `help/${page}.html`)];
}

// The tag that counts visits (ADR-0016), as the site's shared head has it.
const PIRSCH = /<script\b[^>]*\bsrc="https:\/\/api\.pirsch\.io\//g;

const PICTURE = /<img\b[^>]*\bsrc="\/([^"]+)"/g;

/**
 * What a build has wrong about Help: a page missing, one whose visits would
 * be counted never or twice, or one that shows a picture the build hasn't got.
 */
export function builtHelpProblems(files: readonly string[], read: (file: string) => string): string[] {
	return helpFiles().flatMap((file) => {
		if (!files.includes(file)) return [`${file} is missing`];
		const page = read(file);
		const tags = page.match(PIRSCH)?.length ?? 0;
		const missing = page
			.matchAll(PICTURE)
			.map((match) => String(match[1]))
			.filter((picture) => !files.includes(picture))
			.toArray();
		return [
			...(tags === 1 ? [] : [`${file} has Pirsch's tag ${tags} times, and needs it once`]),
			...missing.map((picture) => `${file} shows ${picture}, which is missing`)
		];
	});
}
