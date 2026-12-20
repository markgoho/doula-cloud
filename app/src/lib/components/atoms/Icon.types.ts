import type { IconName } from './Icon/manifest.js';

export interface Properties {
	name: IconName;
	size?: number;
	label?: string;
	/**
	`fill` is for the current place and for a status; everything at rest is `regular` (#3627). `dots-three` has no fill worth drawing (Phosphor's is a solid bar), so it stays `regular`.
	*/
	weight?: 'regular' | 'fill';
}
