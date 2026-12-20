import type { PageReadState } from '#lib/pageRead.svelte.js';

export interface Properties {
	title: string;
	read: Exclude<PageReadState, { status: 'loaded' }>;
	/**
	`row` for a page of tables, `text` for one of prose and facts.
	*/
	skeleton: 'row' | 'text';
	/**
	Draws the title in a Staff nav page's heading row, so it stands where
	the landed page's heading will.
	*/
	inHeaderRow?: boolean;
}
