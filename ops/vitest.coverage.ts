import istanbul from '@vitest/coverage-istanbul';
import { withoutSvelteCompilerBranches } from '../scripts/svelte-generated-branches.ts';

export default withoutSvelteCompilerBranches(istanbul);
