import { getContext, setContext } from 'svelte';

const SAVED = Symbol('saved');

/**
What Settings does when one of its pages has saved: it forgets what was
typed, so leaving no longer asks (#3617). Only a save that succeeded says
so; a refused one leaves the typing to be asked about.
*/
export function provideOnSaved(onSaved: () => void): void {
	setContext(SAVED, onSaved);
}

/**
The function a page calls once its save succeeded; nothing outside
Settings.
*/
export function onSettingSaved(): () => void {
	return getContext<(() => void) | undefined>(SAVED) ?? (() => {});
}

const CHANGED = Symbol('changed');

/**
What Settings does when one of its pages holds a change made by a button, which
sends no typing for Settings to hear: leaving asks first, as after typing.
*/
export function provideOnChanged(onChanged: () => void): void {
	setContext(CHANGED, onChanged);
}

/**
The function a page calls while it holds a change that is not saved; nothing
outside Settings.
*/
export function onSettingChanged(): () => void {
	return getContext<(() => void) | undefined>(CHANGED) ?? (() => {});
}

const LEAVE_HELD = Symbol('leave-held');

/**
Whether a move out of a setting is held while Settings asks "Leave without
saving?", or going ahead after it: a drawer closed by that move waits, and
opens again only once the answer kept the person where they were.
*/
export function provideLeaveHeld(isHeld: () => boolean): void {
	setContext(LEAVE_HELD, isHeld);
}

export function settingLeaveHeld(): () => boolean {
	return getContext<(() => boolean) | undefined>(LEAVE_HELD) ?? (() => false);
}
