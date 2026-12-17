<script lang="ts">
	import Icon from '#lib/components/atoms/Icon.svelte';
	import { hueOfPerson } from '#lib/personHue.js';

	const iconSizes = { xs: 16, sm: 20, md: 24, lg: 28, xl: 36 } as const;

	interface Properties {
		size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
		/**
		 * The person's id. Its presence is what colors the circle, by a stable
		 * function of the id (`personHue.ts`), never by position and never for
		 * status. The caller decides who is colored: the Clients of a one-doula
		 * Practice, the Doulas of a larger one. Left out, the circle is neutral.
		 */
		personId?: string;
	}

	let { size = 'sm', personId }: Properties = $props();

	const hue = $derived(personId === undefined ? 'neutral' : hueOfPerson(personId));
</script>

<!--
	aria-hidden, always: the circle never names anyone. A person icon says
	"a person" and nothing else, so whoever draws it puts the name in real
	text beside it, or in the accessible name of the control around it.
	This is the one place that decides what the circle holds; a picture a
	person uploaded would replace the icon here.
-->
<span class="avatar {size} {hue}" aria-hidden="true"><Icon name="user" size={iconSizes[size]} /></span>

<style>
	@layer components {
		.avatar {
			--avatar-box: var(--avatar-size);
			--avatar-font: var(--text-label-size);
			--avatar-bg: var(--color-surface-container-highest);
			--avatar-fg: var(--color-on-surface-variant);
			display: inline-flex;
			flex: none;
			align-items: center;
			justify-content: center;
			inline-size: var(--avatar-box);
			block-size: var(--avatar-box);
			border-radius: 50%;
			background-color: var(--avatar-bg);
			color: var(--avatar-fg);
			font-family: var(--font-family-base);
			font-size: var(--avatar-font);
			font-weight: var(--font-weight-semibold);
			/* A circle of two letters is the one place in the app where a
			   glyph must not reflow: `line-height: 1` keeps the pair on the
			   optical center whatever the fallback font's metrics are. */
			line-height: 1;
			white-space: nowrap;
		}

		.xs {
			--avatar-box: var(--avatar-size-xs);
		}

		.md {
			--avatar-box: var(--avatar-size-md);
		}

		.lg {
			--avatar-box: var(--avatar-size-lg);
			--avatar-font: var(--text-subheading-size);
		}

		.xl {
			--avatar-box: var(--avatar-size-xl);
			--avatar-font: var(--text-subheading-size);
		}

		.teal {
			--avatar-bg: var(--color-person-teal);
			--avatar-fg: var(--color-on-person-teal);
		}

		.blue {
			--avatar-bg: var(--color-person-blue);
			--avatar-fg: var(--color-on-person-blue);
		}

		.green {
			--avatar-bg: var(--color-person-green);
			--avatar-fg: var(--color-on-person-green);
		}

		.violet {
			--avatar-bg: var(--color-person-violet);
			--avatar-fg: var(--color-on-person-violet);
		}

		.olive {
			--avatar-bg: var(--color-person-olive);
			--avatar-fg: var(--color-on-person-olive);
		}
	}
</style>
