import type { Snippet } from 'svelte';

export interface NoticeLink {
	href: string;
	label: string;
	onClick?: () => void;
}

export function wayTo(label: string | undefined, href: string): NoticeLink | undefined {
	return label === undefined ? undefined : { href, label };
}

export interface Properties {
	message: string;
	/**
	 * `warning` is what asks the reader to act and has not failed:
	 * something missing before a step can start (#3617).
	 */
	variant: 'error' | 'status' | 'info' | 'warning';
	/**
	What the message needs said under it: the missing names, the way there.
	*/
	children?: Snippet;
	/**
	The one thing to do about it, drawn inside the Notice.
	*/
	link?: NoticeLink;
	/**
	 * Whether the Notice takes focus when it appears, and again when
	 * its message changes. For a Notice that reports the result of a
	 * control which is gone once it has been pressed: focus would
	 * otherwise fall to the document, and a keyboard user would start
	 * again from the top of the page. It is focusable from a script
	 * only (tabindex -1), so it adds no stop to the tab order.
	 *
	 * First used by the Engagement hub's "Put me on this work"
	 * (#1598). The two Feedback organisms (#1527, #1528) keep a
	 * focusable wrapper of their own: their Notice appears while a
	 * Drawer closes, the closing dialog hands focus back to the control
	 * that opened it, and their own effect must run after that.
	 */
	isFocusedOnAppear?: boolean;
}
