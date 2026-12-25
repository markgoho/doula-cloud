import { entriesOf, pageAt } from '#lib/help/server.js';
import type { EntryGenerator, PageServerLoad } from './$types';

export const entries: EntryGenerator = () => entriesOf(2).map(([name = '', section = '']) => ({ name, section }));

export const load: PageServerLoad = ({ params }) => pageAt(`/help/${params.name}/${params.section}`);
