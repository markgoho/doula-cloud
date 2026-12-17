<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import type { IconName } from './Icon/manifest.js';

	interface Properties {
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

	let { message, variant, isFocusedOnAppear = false, children }: Properties = $props();

	let element = $state<HTMLElement>();
	// tabindex -1 and only where asked: reachable from the effect below,
	// never from the Tab key, and absent on every other Notice.
	const focusTarget = $derived(isFocusedOnAppear ? { tabindex: -1 } : {});

	// The shape ErrorSummary's own effect has, for the same reason: a
	// programmatic focus that follows the message, not a keyboard one.
	$effect(() => {
		void message;
		if (isFocusedOnAppear) element?.focus();
	});

	// Matches the role="alert" (assertive) vs role="status" (polite) split
	// already in use ad hoc across the app -- errors interrupt, status/info don't.
	const role = $derived(variant === 'error' ? 'alert' : 'status');

	const iconByVariant: Record<Properties['variant'], IconName> = {
		error: 'warning',
		status: 'check',
		info: 'info',
		warning: 'warning'
	};
</script>

{#if children}
	<div {role} class={variant} bind:this={element} {...focusTarget}>
		<span class="icon"><Icon name={iconByVariant[variant]} size={20} /></span>
		<stack-l space="var(--space-related)">
			<p>{message}</p>
			{@render children()}
		</stack-l>
	</div>
{:else}
	<p {role} class={variant} bind:this={element} {...focusTarget}>
		<span class="icon"><Icon name={iconByVariant[variant]} size={20} /></span>
		{message}
	</p>
{/if}

<style>
	@layer components {
		[role] {
			display: flex;
			align-items: flex-start;
			gap: var(--space-2);
			margin: 0;
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-field);
			font-family: var(--font-family-base);
			font-size: var(--text-body-sm-size);
		}

		p {
			margin: 0;
		}

		.icon {
			display: inline-flex;
			flex: none;
			align-items: center;
			block-size: 1lh;
		}

		/* With something under it, the message is the notice's title. */
		stack-l > p:first-child {
			font-weight: var(--font-weight-semibold);
		}

		/* A tint and no edge (ADR-0077): the tint, the icon and the words
		   carry the meaning, each at text contrast. */
		.error {
			color: var(--color-error);
			background-color: var(--color-error-container);
		}

		.status {
			color: var(--color-status);
			background-color: var(--color-status-container);
		}

		/* Focused from a script on appear (isFocusedOnAppear), not from the
		   keyboard, so the ring is on :focus and does not wait on
		   :focus-visible -- the reason ErrorSummary's own ring is
		   unconditional. currentColor is the variant's own color. */
		[role]:focus {
			outline: var(--focus-ring-width) solid currentColor;
			outline-offset: var(--focus-ring-offset);
		}

		/* Something to know that asks nothing: neutral, never the accent,
		   which is for what a person can press. */
		.info {
			color: var(--color-on-surface-variant);
			background-color: var(--color-surface-container-high);
		}

		/* Asks the reader to act, and nothing has failed (ADR-0077's orange). */
		.warning {
			color: var(--color-warning);
			background-color: var(--color-warning-container);
		}
	}
</style>
