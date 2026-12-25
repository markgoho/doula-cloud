import { readdirSync } from 'node:fs';
import { parseAskCopy } from '../src/lib/askCopy.js';
import { buildAskSource } from '../src/lib/askSource.js';

// Writes /ask-source.json into the built site (#4573), after every page is
// there to be read.
const read = (path: string) => Bun.file(new URL(path, import.meta.url)).text();
const pathOf = (file: string) => (file === 'index.html' ? '/' : `/${file.slice(0, -'.html'.length)}`);

const files = readdirSync(new URL('../build/', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.html'));
const pages = new Map(await Promise.all(files.map(async (file): Promise<[string, string]> => [pathOf(file), await read(`../build/${file}`)])));
const sitemap = await read('../build/sitemap.xml');
const listed = new Set(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g).map((match) => new URL(String(match[1])).pathname));

const source = buildAskSource({
	pages,
	listed,
	facts: await read('../../docs/copy/qa-facts.md'),
	copy: parseAskCopy(await read('../../docs/copy/ask-page.md')),
	warn: (message) => {
		console.warn(`::warning::${message}`);
	},
	digest: (text) => new Bun.CryptoHasher('sha256').update(text).digest('hex')
});
await Bun.write(new URL('../build/ask-source.json', import.meta.url), JSON.stringify(source));
console.log(`ask-source.json: version ${source.version}, ${source.pages.length} pages for every question and ${Object.keys(source.places).length} places.`);
