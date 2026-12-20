import type { IconName } from './Icon/manifest.js';

export interface Properties {
	label: string;
	variant: 'success' | 'warning' | 'error' | 'neutral' | 'accent';
	icon?: IconName;
}
