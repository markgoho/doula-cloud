// Where a build of the site goes: build/, or a folder of its own for `bun run build:help`,
// which is for looking at Help's pages while build/ stays as it was.
export const HELP_TEST_BUILD_FOLDER = '.svelte-kit/help-test-build';

export const BUILD_FOLDER = process.env['HELP_TEST_BUILD'] === 'true' ? HELP_TEST_BUILD_FOLDER : 'build';
