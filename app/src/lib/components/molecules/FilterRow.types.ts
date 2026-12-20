import type { Snippet } from 'svelte';
import type { OnChangeApply } from '#lib/changeApply.js';

export interface Properties {
	/**
	 * The list's own address: where the form goes with no script running.
	 */
	action: string;
	/**
	 * The route's client-side navigation. It owns `preventDefault()`.
	 */
	onSubmit?: (event: SubmitEvent) => void;
	onChangeApply?: OnChangeApply;
	/**
	 * Names the group of pills for a screen reader ("Which Clients").
	 */
	label: string;
	/**
	 * The result in a few words, as a fact. Absent, no line is drawn.
	 */
	status?: string;
	/**
	 * The line is for a screen reader only.
	 */
	isStatusHidden?: boolean;
	statusId?: string;
	/**
	 * How many filters in the fold are on: "More filters (2)".
	 */
	moreCount?: number;
	isForcedOpen?: boolean;
	isBusy?: boolean;
	/**
	 * Where "Clear filters" goes, drawn after Apply in the fold while a
	 * filter is on.
	 */
	clearHref?: string;
	onClear?: (event: MouseEvent) => void;
	/**
	 * The search box, first in the row, drawn by the route only where the
	 * list is long enough to need one.
	 */
	search?: Snippet;
	/**
	 * The pills and selects: `Link` chips, `Select` pills.
	 */
	children?: Snippet;
	/**
	 * The one choice the list is of, as chips in a tinted capsule, named by
	 * `label`: each is a link to its own address, and the chosen one is
	 * `current`.
	 */
	picks?: Snippet;
	/**
	 * What narrows the chosen list: switches (`Link` chips with `pressed`)
	 * and selects. In the row from 43rem of the row's own width; under
	 * that, behind "Filters", which says how many are on (`narrowCount`).
	 */
	narrow?: Snippet;
	narrowCount?: number;
	/**
	 * How many controls `narrow` draws. With one there is nothing to fold:
	 * it is drawn in the row, at every width, with no "Filters" button.
	 */
	narrowControls?: number;
	/**
	 * Typed fields that wait for Apply, under the row with the Apply.
	 */
	typed?: Snippet;
	/**
	 * What the fold holds. Absent, no fold is drawn.
	 */
	more?: Snippet;
	/**
	 * Acts that follow Apply in the fold, such as a download.
	 */
	moreActions?: Snippet;
}
