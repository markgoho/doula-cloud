<script lang="ts">
	import Icon from './Icon.svelte';
	import Link from './Link.svelte';
	import type { IconName } from './Icon/manifest.js';
	import type { Properties } from './Notice.types.js';

	let { message, variant, isFocusedOnAppear = false, children, link }: Properties = $props();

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

{#if children || link}
	<div {role} class={variant} bind:this={element} {...focusTarget}>
		<span class="icon"><Icon name={iconByVariant[variant]} size={20} /></span>
		<stack-l space="var(--space-related)">
			<p class:title={children}>{message}</p>
			{@render children?.()}
			{#if link}<Link
					href={link.href}
					label={link.label}
					variant={variant === 'error' ? 'error' : 'primary'}
					onClick={link.onClick}
				/>{/if}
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
			overflow-wrap: anywhere;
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
		.title {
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
