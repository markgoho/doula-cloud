import { createRawSnippet } from 'svelte';

/**
The screen's "could not load" snippet, as a section pane's spec stands it in: a Button that reads again.
*/
export const loadFailure = createRawSnippet((what: () => string, retry: () => () => void) => ({
	render: () => `<button type="button">Could not load ${what()}</button>`,
	setup: (node) => node.addEventListener('click', () => retry()())
}));

/**
What a section pane's spec may arrange: the section as it stands, and what the screen passes beside it.
*/
export interface PaneSetup<Properties extends { section: object }> {
	section?: Partial<Properties['section']>;
	properties?: Partial<Omit<Properties, 'section'>>;
}
