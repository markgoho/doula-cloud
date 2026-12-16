<script lang="ts">
	import Icon from './Icon.svelte';
	import type { IconName } from './Icon/manifest.js';

	/*
	 * Each color means one thing, on every screen (ADR-0077):
	 * - warning (orange): needs someone to act: onboarding left
	 *   unfinished, payouts on hold, a gap in cover. Money owed and not yet due
	 *   asks nothing, so it is neutral (#2891); it turns red when it is late.
	 * - error (red): overdue money, a failure, or an act that cannot be undone. An
	 *   overdue Invoice is late; an email that could not be delivered and a
	 *   collection that failed are failures.
	 * - success (green): done and well.
	 * - accent (mulberry): in flight or current, nobody has to act yet: sent and
	 *   waiting, new, live. It is the old `info`, mapped here and retired by name.
	 * - neutral: settled, or no state worth a color.
	 * A new badge picks the color by that meaning, never by how loud it
	 * should look.
	 */
	interface Properties {
		label: string;
		variant: 'success' | 'warning' | 'error' | 'neutral' | 'accent';
		icon?: IconName;
	}

	let { label, variant, icon }: Properties = $props();

	const iconByVariant: Record<Properties['variant'], IconName> = {
		success: 'check-circle',
		warning: 'warning',
		error: 'warning-circle',
		neutral: 'minus-circle',
		accent: 'info'
	};
</script>

<span class={variant}>
	<Icon name={icon ?? iconByVariant[variant]} size={16} weight="fill" />
	{label}
</span>

<style>
	@layer components {
		/* The intrinsic-width rule `Button.svelte` explains in full, for the
		   same reason: a badge is a pill around one short status word, and a
		   pill stretched across a whole row is not a pill. */
		:global(stack-l) > span {
			align-self: start;
		}

		/* A soft filled pill and no outline: the tint is the whole of its
		   edge, the text is the meaning's own color on it. */
		span {
			display: inline-flex;
			align-items: center;
			gap: var(--space-1);
			/* Half a step of vertical padding, so a pill stands no taller
			   than a line of body text and a table row with a badge keeps
			   the rhythm of the rows around it. */
			padding: calc(var(--space-1) / 2) var(--space-3);
			border-radius: var(--radius-pill);
			font-family: var(--font-family-base);
			font-size: var(--text-body-sm-size);
			font-weight: var(--font-weight-semibold);
			line-height: 1.2;
			color: var(--badge-hue);
			background-color: var(--badge-tint);
		}

		span.warning {
			--badge-hue: var(--color-warning);
			--badge-tint: var(--color-warning-container);
		}

		span.error {
			--badge-hue: var(--color-error);
			--badge-tint: var(--color-error-container);
		}

		/* --color-status is the shared green "positive" token (Notice's status
		   variant uses it too) -- no separate --color-success token needed. */
		span.success {
			--badge-hue: var(--color-status);
			--badge-tint: var(--color-status-container);
		}

		span.accent {
			--badge-hue: var(--color-on-primary-container);
			--badge-tint: var(--color-primary-container);
		}

		span.neutral {
			--badge-hue: var(--color-on-surface-variant);
			--badge-tint: var(--color-surface-container-high);
		}
	}
</style>
