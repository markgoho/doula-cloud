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

/**
 * What a build has wrong about Help: with Help closed, any file of its own or
 * any address of its in another file, and with Help built, a page missing.
 */
export function builtHelpProblems(files: readonly string[], read: (file: string) => string, isShown: boolean): string[] {
	if (isShown) {
		return helpFiles()
			.filter((file) => !files.includes(file))
			.map((file) => `${file} is missing`);
	}
	return files.flatMap((file) => {
		if (/^help(?:[./]|$)/.test(file)) return [`${file} is built, and Help is closed`];
		const isText = /\.(?:html|js|json|xml|txt|css)$/.test(file);
		return isText && /(?:["'`\s(]|doula\.cloud)\/help(?:["'`\s)<#?/]|$)/m.test(read(file)) ? [`${file} names /help, and Help is closed`] : [];
	});
}
