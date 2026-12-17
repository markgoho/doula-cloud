<script lang="ts">
	import Icon from '#lib/components/atoms/Icon.svelte';
	import { hueOfPerson } from '#lib/personHue.js';
	import { pictureAddress } from '#lib/personPictures.svelte.js';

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
		/**
		 * The person whose picture replaces the icon, when they have one: a
		 * Staff member's id, or for a Client the version a Visit names her
		 * Doula's picture by. It is never the hue's key, which a screen may
		 * leave out on purpose (`personId`). The circle is drawn at its own
		 * size and shows the icon whatever happens to the picture: until it
		 * has loaded, and for good if it does not.
		 */
		pictureOf?: string;
	}

	let { size = 'sm', personId, pictureOf }: Properties = $props();

	const hue = $derived(personId === undefined ? 'neutral' : hueOfPerson(personId));
	const address = $derived(pictureOf === undefined ? undefined : pictureAddress(pictureOf));

	let outcome = $state<{ address: string; isLoaded: boolean } | undefined>();
	const isLoaded = $derived(outcome?.address === address && outcome?.isLoaded === true);
	const hasFailed = $derived(outcome?.address === address && outcome?.isLoaded === false);
</script>

<!--
	aria-hidden, always: the circle never names anyone. A person icon says
	"a person" and nothing else, so whoever draws it puts the name in real
	text beside it, or in the accessible name of the control around it.
	This is the one place that decides what the circle holds: the picture a
	person added (#3671), laid over the icon, which stays underneath so the
	circle never changes size or color while the picture is on its way or if
	it never arrives.
-->
<span class="avatar {size} {hue}" aria-hidden="true"
	><Icon name="user" size={iconSizes[size]} />{#if address !== undefined && !hasFailed}<img
			class:shown={isLoaded}
			src={address}
			alt=""
			width="512"
			height="512"
			loading="lazy"
			decoding="async"
			draggable="false"
			onload={() => (outcome = { address, isLoaded: true })}
			onerror={() => (outcome = { address, isLoaded: false })}
		/>{/if}</span
>

<style>
	@layer components {
		.avatar {
			position: relative;
			overflow: hidden;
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

		.avatar img {
			position: absolute;
			inset: 0;
			inline-size: 100%;
			block-size: 100%;
			object-fit: cover;
			border-radius: 50%;
			opacity: 0;
		}

		.avatar img.shown {
			opacity: 1;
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
