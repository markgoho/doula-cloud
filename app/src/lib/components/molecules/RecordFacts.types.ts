import type { Snippet } from 'svelte';
import type { IconName } from '#lib/components/atoms/Icon/manifest.js';

export interface RecordFact {
	/**
	 * What the fact is. Drawn above the value where the fact has no `icon`
	 * or `lead`; with one, it is visually hidden text that still names the
	 * fact ("Phone", "Visit", "Invoice") where sight would rely on the icon.
	 */
	label: string;
	/**
	 * The id of the cell's label, for an act that points `describedBy` at it.
	 */
	labelId?: string;
	/**
	 * A small icon that stands where the label would, for a value that says
	 * what it is: "Today, 5:30pm", "418 Meigs Street, Rochester".
	 */
	icon?: IconName;
	/**
	 * Stands where `icon` would, for a fact that is a person: a small Avatar.
	 */
	lead?: Snippet;
	/**
	 * Stands where `icon` would, for a fact that is a person's name: the
	 * Avatar from the name. With a `personId` the circle takes that person's
	 * hue; without, it is neutral.
	 */
	avatar?: { name: string; personId?: string; pictureOf?: string };
	/**
	 * The fact in words, medium weight. A fact that draws `rich` has none.
	 */
	value?: string;
	/**
	 * Makes the value a link to here. The link's name carries the label too.
	 */
	href?: string;
	/**
	 * `attention` is orange and `overdue` is red, in semibold, with a filled
	 * icon: a tone is never the only carrier.
	 */
	tone?: 'attention' | 'overdue';
	/**
	 * A calendar day, `YYYY-MM-DD`, when `value` is one: drawn as a `<time>`.
	 */
	datetime?: string;
	/**
	 * A second, lighter phrase after the value: "37 weeks" after a due day.
	 */
	more?: string;
	/**
	 * Replaces the value and `more` with a richer cell, such as words over a line.
	 */
	rich?: Snippet;
	/**
	 * A list of names in place of `value`, comma-joined, each kept whole on
	 * one line. The cell takes its names' width and its acts stand beside
	 * them, wrapping under them only where they do not fit.
	 */
	names?: readonly string[];
	/**
	 * Takes the room the other cells leave, for a value that is a list of names.
	 */
	isGrowing?: boolean;
	/**
	 * Takes more of the row than a plain cell, for a cell that holds a line.
	 */
	isWide?: boolean;
	/**
	 * The acts that change this fact, drawn after it: one link-variant
	 * `Button` per move, each naming what it does.
	 */
	acts?: Snippet;
}
