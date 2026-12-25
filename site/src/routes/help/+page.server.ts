import { pageAt } from '#lib/help/server.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => pageAt('/help');
