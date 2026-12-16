import { readdirSync, readFileSync } from 'node:fs';
import { layoutNeedingScript } from '../src/lib/layoutScript.js';

const buildRoot = new URL('../build/', import.meta.url);
const pages = readdirSync(buildRoot, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.html'));

const offenses = pages.flatMap((page) => layoutNeedingScript(readFileSync(new URL(page, buildRoot), 'utf8')).map((tag) => `${page}: ${tag}`));

if (pages.length === 0) throw new Error('site/build holds no HTML to check');
if (offenses.length > 0) {
	throw new Error(`Built HTML holds a layout element whose attribute only JavaScript applies, and the site loads none (ADR-0003):\n${offenses.slice(0, 20).join('\n')}`);
}
console.log(`${pages.length} pages: no layout element needs a script.`);
