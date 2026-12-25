import { existsSync } from 'node:fs';
import { checked } from './checks.js';
import { FIRST_CLIENT_NOTE, MENUS, READERS, SECTIONS, SHARED_PAGES } from './content/pages.js';
import { STRUCK_LINES } from './content/struckLines.js';
import { HELP_IS_OPEN } from './open.js';
import { helpPages } from './pages.js';
import { readPictures } from './pictures.js';
import type { HelpSection } from './section.js';
import type { HelpSource } from './source.js';

// From site/, where every build and spec of the site runs.
export const PICTURES_FOLDER = 'src/lib/help/content/pictures';

/**
 * Help as it is written. A section is here by having a file, and a mistake in
 * one stops the build.
 */
export const help: HelpSource = checked({
	readers: READERS,
	sections: SECTIONS,
	sharedPages: SHARED_PAGES,
	menus: MENUS,
	firstClientNote: FIRST_CLIENT_NOTE,
	written: Object.values(import.meta.glob<HelpSection>('./content/sections/*.ts', { eager: true, import: 'default' })),
	pictures: readPictures(PICTURES_FOLDER),
	struckLines: STRUCK_LINES,
	hasSitePage: (path) => existsSync(`src/routes${path.split('#', 1).join('')}/+page.svelte`)
}, HELP_IS_OPEN);

export const pages = helpPages(help);
