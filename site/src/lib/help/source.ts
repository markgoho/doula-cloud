import type {
	HelpReader,
	HelpSection,
	HelpSectionPage,
	HelpSharedPage,
	Part,
	Picture,
	PictureFacts,
	StruckLine
} from './section.js';
import { isFor } from './words.js';

/**
 * All of Help before it is a page: what the pages and the checks are made
 * from. The real one is in `written.ts`, and a test makes up its own.
 */
export interface HelpSource {
	readers: readonly HelpReader[];
	sections: readonly HelpSectionPage[];
	sharedPages: readonly HelpSharedPage[];
	menus: Readonly<Record<string, readonly string[]>>;
	firstClientNote: string;
	written: readonly HelpSection[];
	/**
	 * By `<page>/<name>`, for each picture that has its file and its facts.
	 */
	pictures: Readonly<Record<string, PictureFacts>>;
	struckLines: readonly StruckLine[];
	/**
	 * Whether the site has a page at an address outside Help.
	 */
	hasSitePage: (path: string) => boolean;
}

export const HELP_PATH = '/help';

// What is left of an address once /help/ is taken off, for a page of Help's
// own pictures. No reader, section or shared page can have the name.
export const PICTURES_KEY = 'pictures';

export function helpPath(...keys: (string | undefined)[]): string {
	return [HELP_PATH, ...keys.filter((key) => key !== undefined)].join('/');
}

export function picturePath(page: string, name: string): string {
	return helpPath(PICTURES_KEY, page, `${name}.webp`);
}

export function sectionOf(source: HelpSource, page: string): HelpSection | undefined {
	return source.written.find((section) => section.page === page);
}

export function pageNamed(source: HelpSource, page: string): HelpSectionPage | HelpSharedPage | undefined {
	return [...source.sections, ...source.sharedPages].find((each) => each.key === page);
}

export function sectionNamed(source: HelpSource, page: string | undefined): HelpSectionPage | undefined {
	return source.sections.find((each) => each.key === page);
}

export function isShared(source: HelpSource, page: string): boolean {
	return source.sharedPages.some((each) => each.key === page);
}

export function hasInMenu(source: HelpSource, reader: string, page: string): boolean {
	return source.menus[reader]?.includes(page) ?? false;
}

export function partsFor(section: HelpSection, reader: string | undefined): Part[] {
	return section.parts.filter((part) => isFor(part.readers, reader));
}

/**
 * The pages a part lists that this reader has.
 */
export function pagesFor(source: HelpSource, part: Part, reader: string | undefined): string[] {
	return (part.pages ?? []).filter((page) => isShared(source, page) || (reader !== undefined && hasInMenu(source, reader, page)));
}

export function picturesFor(pictures: readonly Picture[] | undefined, reader: string | undefined): Picture[] {
	return (pictures ?? []).filter((picture) => isFor(picture.readers, reader));
}

export function factsOf(source: HelpSource, page: string, picture: Picture): PictureFacts | undefined {
	return source.pictures[`${page}/${picture.name}`];
}

/**
 * A link's target, as a page and the part of it that follows a `#`.
 */
export function splitTarget(target: string): { page: string; part?: string } {
	const [part] = target.split('#').slice(1);
	return { page: target.split('#', 1).join(''), part };
}
