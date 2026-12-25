const HELP_CONTENT = new URL('../../../site/src/lib/help/content/', import.meta.url);

export const SHOTS_DIRECTORY = Bun.fileURLToPath(new URL('shots', HELP_CONTENT));
export const PUBLISHED_DIRECTORY = Bun.fileURLToPath(new URL('pictures', HELP_CONTENT));

/**
A directory named on the command line, from where the command runs.
*/
export function directoryAt(argument: string): string {
	const here = Bun.pathToFileURL(`${process.cwd()}/`);
	return Bun.fileURLToPath(new URL(argument, here)).replace(/\/$/, '');
}

const REPOSITORY = Bun.fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/, '');

const isIn = (inner: string, outer: string) => `${inner}/`.startsWith(outer === '' ? '/' : `${outer}/`);

/**
Why a run can't have this directory, which it empties first: it is in the repository, or holds it.
*/
export function outputProblem(directory: string): string | undefined {
	if (isIn(directory, REPOSITORY)) return `${directory} is in the repository. The command empties its output directory, so give it one outside, such as /tmp/help-a.`;
	if (isIn(REPOSITORY, directory)) return `${directory || '/'} holds the repository. The command empties its output directory, so give it one of its own, such as /tmp/help-a.`;
	return undefined;
}
