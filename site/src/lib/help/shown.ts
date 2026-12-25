import { HELP_IS_OPEN } from './open.js';

/**
 * Whether a build makes Help's pages. HELP_TEST_BUILD is for
 * `bun run build:help` alone: it builds all of Help as if it were open,
 * unfinished sections included, into a folder that is never deployed.
 */
// eslint-disable-next-line unicorn-js/consistent-boolean-name -- named after HELP_IS_OPEN, which it follows
export const HELP_IS_SHOWN = HELP_IS_OPEN || process.env['HELP_TEST_BUILD'] === 'true';
