import { getContext, setContext } from 'svelte';

const IN_PANEL = Symbol('in-panel');

/**
What a Template that draws a page does when the page is drawn inside the
panel of a two-layer screen: its title is a level 2 heading under the
screen's level 1, and the page's own top padding and gutters are the
panel's.
*/
export function provideInPanel(): void {
	setContext(IN_PANEL, true);
}

export function isInPanel(): boolean {
	return getContext<boolean | undefined>(IN_PANEL) === true;
}
