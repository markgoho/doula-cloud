import { entriesOf, pageAt } from '#lib/help/server.js';
import type { EntryGenerator, PageServerLoad } from './$types';

// A reader's list, one of the pages that are the same for everyone, or a
// section with no reader chosen. No name is on two of those lists.
export const entries: EntryGenerator = () => entriesOf(1).map(([name = '']) => ({ name }));

export const load: PageServerLoad = ({ params }) => pageAt(`/help/${params.name}`);
