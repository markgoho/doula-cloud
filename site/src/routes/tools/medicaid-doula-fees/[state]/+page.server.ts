import { loadState, stateSlugs } from '../stateData.js';
import type { EntryGenerator, PageServerLoad } from './$types';

// A state's page with no calculator (#3326): plain HTML, no script, like
// every other page on the site.
export const entries: EntryGenerator = () => stateSlugs(false);

export const load: PageServerLoad = ({ params }) => loadState(params.state);
