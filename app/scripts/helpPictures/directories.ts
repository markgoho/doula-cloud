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
