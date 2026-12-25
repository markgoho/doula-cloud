// `bun run --cwd app help:pictures:compare <run> <second run> [published directory]` -- brings Help's published
// pictures up to date from two cold runs of help:pictures (#4662).
//
// A picture is published, new or in place of an old one, when it differs from what is published and both runs took the
// same one. Where they didn't, the published one stays and the picture is named as unsteady. A picture whose shot is
// gone from the lists is removed. Every other file is left byte for byte, and so is a page the runs didn't take.
//
// The published directory is site/src/lib/help/content/pictures unless another is given.
import { rename, rm } from 'node:fs/promises';
import { readJson } from '../src/lib/readJson';
import { directoryAt, PUBLISHED_DIRECTORY } from './helpPictures/directories';
import { fateOf, goneFrom, type Fate } from './helpPictures/publish';

const [firstArgument, secondArgument] = process.argv.slice(2);
if (!firstArgument || !secondArgument) throw new Error('usage: bun run --cwd app help:pictures:compare <run> <second run> [published directory]');
const first = directoryAt(firstArgument);
const second = directoryAt(secondArgument);
if (first === second) throw new Error('help:pictures:compare: it takes two different runs');
const published = directoryAt(process.argv[4] ?? PUBLISHED_DIRECTORY);

interface Run {
	pages: string[];
	pictures: string[];
	isWhole: boolean;
}

async function readRun(directory: string): Promise<Run> {
	const file = Bun.file(`${directory}/run.json`);
	if (!(await file.exists())) throw new Error(`help:pictures:compare: ${directory} holds no finished run`);
	const run = await readJson<Run>(new Response(file));
	if (!run.isWhole) throw new Error(`help:pictures:compare: the run in ${directory} was refused, so nothing in it can be published`);
	return run;
}

const run = await readRun(first);
const other = await readRun(second);
if (run.pictures.join('\n') !== other.pictures.join('\n')) throw new Error('help:pictures:compare: the two runs took different pictures');

const EXTENSIONS = ['webp', 'json'] as const;

async function bytesOf(directory: string, name: string): Promise<Buffer[]> {
	return Promise.all(
		EXTENSIONS.map(async (extension) => {
			const file = Bun.file(`${directory}/${name}.${extension}`);
			return (await file.exists()) ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0);
		})
	);
}

const fates: Record<Fate, string[]> = { 'as it was': [], added: [], replaced: [], unsteady: [] };

for (const name of run.pictures) {
	const [taken, takenAgain, old] = await Promise.all([bytesOf(first, name), bytesOf(second, name), bytesOf(published, name)]);
	const fate = fateOf(taken, takenAgain, old);
	fates[fate].push(name);
	if (fate !== 'added' && fate !== 'replaced') continue;
	for (const [index, extension] of EXTENSIONS.entries()) {
		// Written beside it and moved, so a run that is stopped leaves no half of a picture.
		await Bun.write(`${published}/${name}.${extension}.new`, taken[index] ?? '');
		await rename(`${published}/${name}.${extension}.new`, `${published}/${name}.${extension}`);
	}
}

const publishedNames = [...new Bun.Glob('**/*.webp').scanSync({ cwd: published })].map((file) => file.slice(0, -'.webp'.length));
const gone = goneFrom(run, publishedNames);
for (const name of gone) await Promise.all(EXTENSIONS.map((extension) => rm(`${published}/${name}.${extension}`, { force: true })));

const said: [string, string[]][] = [
	['added', fates.added],
	['replaced', fates.replaced],
	['removed', gone],
	['unsteady, so left alone', fates.unsteady]
];
for (const [what, which] of said) {
	if (which.length > 0) console.log(`help:pictures:compare: ${what} (${which.length}): ${which.join(', ')}`);
}
console.log(`help:pictures:compare: ${fates['as it was'].length} of ${run.pictures.length} pictures are as they were`);
