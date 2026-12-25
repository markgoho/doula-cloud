import { registerDataPrimitives } from './primitives.js';
import { defineIcon } from './icon.js';

/**
Registers all 13 Every Layout-inspired custom elements. Browser-only -- call it before the first page is drawn and never during SSR, so nothing measures an element whose attributes are not applied yet.
*/
export function registerLayoutPrimitives(): void {
	registerDataPrimitives();
	defineIcon();
}
