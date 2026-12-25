import { entriesOf, pageAt } from '#lib/help/server.js';
import type { EntryGenerator, PageServerLoad } from './$types';

// One setting, whose own address has two steps: settings/rates.
export const entries: EntryGenerator = () => entriesOf(3).map(([name = '', section = '', setting = '']) => ({ name, section, setting }));

export const load: PageServerLoad = ({ params }) => pageAt(`/help/${params.name}/${params.section}/${params.setting}`);
