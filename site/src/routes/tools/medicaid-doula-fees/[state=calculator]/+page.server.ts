import { loadState, stateSlugs } from '../stateData.js';
import type { EntryGenerator, PageServerLoad } from './$types';

// A state's page with the calculator (#3086, #3326), the one kind that loads a script.
export const entries: EntryGenerator = () => stateSlugs(true);

export const load: PageServerLoad = ({ params }) => loadState(params.state);
