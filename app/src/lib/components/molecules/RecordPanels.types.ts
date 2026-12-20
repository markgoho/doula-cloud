import type { Snippet } from 'svelte';
import type { IconName } from '#lib/components/atoms/Icon/manifest.js';

export interface PanelRow {
	/**
	What the row is: the link's words, the heading of what it opens.
	*/
	name: string;
	icon?: IconName;
	/**
	Stands where `icon` would, for a row that is a person.
	*/
	avatar?: { personId?: string; pictureOf?: string };
	/**
	A short fact after the name. A row with none is its name alone, dimmed.
	*/
	value?: string;
	/**
	Makes the name a link to the thing the row names; without it the name is text.
	*/
	href?: string;
	/**
	`attention` is orange and `overdue` is red, in semibold, with a filled icon.
	*/
	tone?: 'attention' | 'overdue';
}

export interface Panel {
	id: string;
	heading: string;
	/**
	A fact beside the heading, such as the phase of care.
	*/
	status?: string;
	statusId?: string;
	headingId?: string;
	/**
	The panel's one act, drawn beside its heading and inside it when it is folded.
	*/
	act?: Snippet;
	/**
	What matters most in the panel: the one line a folded panel shows.
	*/
	gist?: { text: string; tone?: 'attention' | 'overdue' };
	rows: readonly PanelRow[];
}
