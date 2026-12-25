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

const SAVED = Symbol('saved');

/**
What a panel does when a page in it has saved: Settings forgets what was
typed, so leaving no longer asks (#3617). Only a save that succeeded says
so; a refused one leaves the typing to be asked about.
*/
export function provideOnSaved(onSaved: () => void): void {
	setContext(SAVED, onSaved);
}

/**
The function a page calls once its save succeeded; nothing outside a
panel that listens.
*/
export function onSavedInPanel(): () => void {
	return getContext<(() => void) | undefined>(SAVED) ?? (() => {});
}

const CHANGED = Symbol('changed');

/**
What a panel does when a page in it holds a change made by a button, which
sends no typing for Settings to hear: leaving asks first, as after typing.
*/
export function provideOnChanged(onChanged: () => void): void {
	setContext(CHANGED, onChanged);
}

/**
The function a page calls while it holds a change that is not saved; nothing
outside a panel that listens.
*/
export function onChangedInPanel(): () => void {
	return getContext<(() => void) | undefined>(CHANGED) ?? (() => {});
}

const LEAVE_HELD = Symbol('leave-held');

/**
Whether a move out of the panel is held while Settings asks "Leave without
saving?", or going ahead after it: a drawer closed by that move waits, and
opens again only once the answer kept the person where they were.
*/
export function provideLeaveHeld(isHeld: () => boolean): void {
	setContext(LEAVE_HELD, isHeld);
}

export function leaveHeldInPanel(): () => boolean {
	return getContext<(() => boolean) | undefined>(LEAVE_HELD) ?? (() => false);
}
