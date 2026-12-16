<script lang="ts">
	import Icon from './Icon.svelte';
	import type { IconName } from './Icon/manifest.js';

	/*
	 * A filled icon in a circle, where a row or a panel's header has no
	 * person to draw an Avatar for: a gap in cover, time away, a request
	 * (ADR-0077). Orange is attention and red is overdue money or what
	 * cannot be undone; neutral is the rest. The tone is never the only
	 * carrier, so the words beside it say what it is, and the circle is
	 * hidden from a screen reader.
	 */
	interface Properties {
		icon: IconName;
		tone?: 'neutral' | 'attention' | 'overdue';
		size?: 'md' | 'lg';
	}

	let { icon, tone = 'neutral', size = 'md' }: Properties = $props();
</script>

<span class="circle {tone} {size}" aria-hidden="true">
	<Icon name={icon} size={size === 'lg' ? 28 : 20} weight="fill" />
</span>

<style>
	@layer components {
		.circle {
			--circle-bg: var(--color-surface-container-high);
			--circle-fg: var(--color-on-surface-variant);
			display: inline-flex;
			flex: none;
			align-items: center;
			justify-content: center;
			inline-size: var(--avatar-size-md);
			block-size: var(--avatar-size-md);
			border-radius: 50%;
			background-color: var(--circle-bg);
			color: var(--circle-fg);
		}

		.lg {
			inline-size: var(--avatar-size-lg);
			block-size: var(--avatar-size-lg);
		}

		.attention {
			--circle-bg: var(--color-warning-container);
			--circle-fg: var(--color-warning);
		}

		.overdue {
			--circle-bg: var(--color-error-container);
			--circle-fg: var(--color-error);
		}
	}
</style>
