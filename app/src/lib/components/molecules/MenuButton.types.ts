import type { Snippet } from 'svelte';
import type { IconName } from '#lib/components/atoms/Icon/manifest.js';

export interface Properties {
	/*
	 * The trigger's accessible name, always real DOM text.
	 */
	label: string;
	icon?: IconName;
	iconPosition?: 'start' | 'end';
	/*
	 * Hide the trigger's label visually; the visual or icon carries it.
	 */
	iconOnly?: boolean;
	visual?: Snippet;
	/*
	 * Which edge of the trigger the panel lines up with.
	 */
	align?: 'start' | 'end';
	/*
	 * Which way the panel opens. A menu at the foot of the Staff nav
	 * has no room below it, so it opens above.
	 */
	direction?: 'down' | 'up';
	/*
	 * A button pressed in the panel shuts it, as a link does, for a menu
	 * of acts that each do their work where the page is.
	 */
	closesOnButtonPress?: boolean;
	children: Snippet;
}
