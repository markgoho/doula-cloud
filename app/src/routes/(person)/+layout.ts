import { openTypedForms } from '#lib/typedForms.js';
import type { LayoutLoad } from './$types';

// Before a form is drawn, so it opens with what was typed before a reload.
export const load: LayoutLoad = () => openTypedForms();
