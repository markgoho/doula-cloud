/**
 * Help's one switch. While it is false, a build of the site leaves out
 * everything under /help and the local site shows it. It can only be turned
 * on once every section is finished: the build fails otherwise.
 */
// eslint-disable-next-line unicorn-js/consistent-boolean-name -- the name the daily run's documents and the specs use
export const HELP_IS_OPEN: boolean = false;
