/**
 * The states whose page carries the calculator (#3326), by the slug of their page. Kept apart from
 * medicaidFeeStates.ts because the route matcher reads it in the browser, and the browser should not
 * load every state's figures to tell one route from the other. medicaidFeeStates.ts checks the two
 * agree, so a build with a state in one list and not the other fails.
 */
export const CALCULATOR_STATE_SLUGS: readonly string[] = [
	'arizona',
	'colorado',
	'connecticut',
	'delaware',
	'illinois',
	'kansas',
	'louisiana',
	'maryland',
	'michigan',
	'minnesota',
	'missouri',
	'montana',
	'nevada',
	'new-hampshire',
	'new-mexico',
	'new-york',
	'ohio',
	'oregon',
	'pennsylvania',
	'rhode-island',
	'utah',
	'virginia',
	'washington'
];
