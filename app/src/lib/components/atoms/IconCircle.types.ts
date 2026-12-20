import type { IconName } from './Icon/manifest.js';

export interface Properties {
	icon: IconName;
	tone?: 'neutral' | 'attention' | 'overdue';
	size?: 'md' | 'lg';
}
