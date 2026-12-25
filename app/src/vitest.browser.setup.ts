/*
 * Runs before each browser spec's own imports (#1856). The cascade layer
 * order has to reach the document before any component's stylesheet does,
 * or `components` becomes the lowest layer once a spec loads `app.css`
 * (`#lib/styles/layers.css` says why). Only the order, not the app's
 * rules: a spec that wants the real cascade imports `app.css` itself.
 */
import '#lib/styles/layers.css';
import { afterEach } from 'vitest';
import { forgetHeldReads } from '#lib/heldReadStore.svelte.js';

// What one spec's pages read is never drawn by the next (#3603).
afterEach(forgetHeldReads);

/*
 * A derived value read after its component is gone may be stale (#4005), and
 * Svelte only warns. The cleanup that destroys a component runs before the
 * next test, so the one that fails here can be the one after.
 */
const inertReads: string[] = [];
const { warn } = console;
console.warn = (...said: unknown[]) => {
	if (String(said[0]).includes('derived_inert')) inertReads.push(new Error('derived_inert').stack ?? '');
	warn(...said);
};
afterEach(() => {
	const found = inertReads.join('\n');
	inertReads.length = 0;
	if (found !== '') throw new Error(`Svelte's derived_inert, in this test or the one before it:\n${found}`);
});
