import { readdirSync, readFileSync } from 'node:fs';
import { structuredDataProblems } from '../src/lib/builtStructuredData.js';
import { layoutNeedingScript } from '../src/lib/layoutScript.js';

const buildRoot = new URL(process.env['HELP_TEST_BUILD'] === 'true' ? '../.svelte-kit/help-test-build/' : '../build/', import.meta.url);
const pages = readdirSync(buildRoot, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.html'));

const offenses = pages.flatMap((page) => layoutNeedingScript(readFileSync(new URL(page, buildRoot), 'utf8')).map((tag) => `${page}: ${tag}`));

if (pages.length === 0) throw new Error('site/build holds no HTML to check');
if (offenses.length > 0) {
	throw new Error(`Built HTML holds a layout element whose attribute only JavaScript applies, and the site loads none (ADR-0003):\n${offenses.slice(0, 20).join('\n')}`);
}

const problems = pages.flatMap((page) => structuredDataProblems(page, readFileSync(new URL(page, buildRoot), 'utf8')).map((problem) => `${page}: ${problem}`));
if (problems.length > 0) {
	throw new Error(`Built HTML with missing or wrong JSON-LD (#4336):\n${problems.slice(0, 20).join('\n')}`);
}
console.log(`${pages.length} pages: no layout element needs a script, and each indexed page carries its JSON-LD.`);
