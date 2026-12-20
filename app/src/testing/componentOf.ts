import type { Component } from 'svelte';

/**
 * A component imported from a `.svelte` file reads as `any` to Bun's lint, so a spec names its
 * props type (from a `*.types.ts` beside the component) here and builds props against it.
 * `Exports` types what the component exports (`export function focusStatus()`), which a spec
 * reaches through the render result's `component`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Component's own bound
export function componentOf<Properties extends Record<string, any>, Exports extends Record<string, any> = Record<string, never>>(
	component: unknown
): Component<Properties, Exports> {
	return component as Component<Properties, Exports>;
}
