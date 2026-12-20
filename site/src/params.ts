/* eslint-disable unicorn-js/name-replacements -- SvelteKit reads its route matchers from src/params.ts, from an export named params */
import { CALCULATOR_STATE_SLUGS } from '#lib/medicaidCalculatorStates.js';

type Result = { value: string; issues?: undefined } | { issues: { message: string }[] };

// The site's route matchers, each a Standard Schema validator as SvelteKit 3
// takes them. `calculator`: a state whose Medicaid fees page has the
// calculator (#3326), so that route alone loads a script.
export const params = {
	calculator: {
		'~standard': {
			version: 1 as const,
			vendor: 'doula.cloud',
			validate: (value: unknown): Result =>
				typeof value === 'string' && CALCULATOR_STATE_SLUGS.includes(value)
					? { value }
					: { issues: [{ message: 'Not a state with a calculator.' }] }
		}
	}
};
