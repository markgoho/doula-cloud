import { getContext, setContext } from 'svelte';

const FEEDBACK = Symbol('feedback');

/**
What opens the Feedback drawer, for a page inside the Staff shell that asks
for a message to DoulaCloud (#4608).
*/
export function provideFeedback(open: () => void): void {
	setContext(FEEDBACK, open);
}

/**
The function that opens the Feedback drawer; nothing outside the Staff shell.
*/
export function feedbackOpener(): (() => void) | undefined {
	return getContext<(() => void) | undefined>(FEEDBACK);
}
