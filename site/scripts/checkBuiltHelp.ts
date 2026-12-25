import { readdirSync, readFileSync } from 'node:fs';
import { builtHelpProblems, helpFiles } from '../src/lib/help/built.js';
import { HELP_IS_SHOWN } from '../src/lib/help/shown.js';

const buildRoot = new URL(process.env['HELP_TEST_BUILD'] === 'true' ? '../.svelte-kit/help-test-build/' : '../build/', import.meta.url);
const files = readdirSync(buildRoot, { recursive: true, encoding: 'utf8' });
const problems = builtHelpProblems(files, (file) => readFileSync(new URL(file, buildRoot), 'utf8'), HELP_IS_SHOWN);

if (problems.length > 0) throw new Error(`The build is wrong about Help (#4664):\n${problems.slice(0, 20).join('\n')}`);
console.log(HELP_IS_SHOWN ? `Help is built: ${helpFiles().length} pages.` : 'Help is closed: nothing built is under /help or names it.');
