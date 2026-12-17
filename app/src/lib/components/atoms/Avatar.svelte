<script module lang="ts">
	/*
	 * Initials are taken from the two name fields, never guessed from white
	 * space (#1537): "Mary Anne Smith" is first name "Mary Anne" and last
	 * name "Smith", and a split on spaces cannot know that. They are derived
	 * here rather than served, because both names are already on the wire
	 * (`GET /api/staff/session`) and a second field holding two letters of
	 * them would be a copy that can go stale.
	 *
	 * One letter from each. A caller that has only one name (the Client
	 * portal knows the Client by the name she goes by) leaves `lastName`
	 * empty and gets one letter. Exported so the style guide and the specs
	 * use the same rule as the component.
	 */
	export function initialsOf(firstName: string, lastName = ''): string {
		const first = firstName.trim().slice(0, 1);
		const last = lastName.trim().slice(0, 1);
		return (first + last).toLocaleUpperCase();
	}
</script>

<script lang="ts">
	import { hueOfPerson } from '#lib/personHue.js';

	interface Properties {
		firstName: string;
		lastName?: string;
		size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
		/**
		 * The person's id. Its presence is what colors the circle, by a stable
		 * function of the id (`personHue.ts`), never by position and never for
		 * status. The caller decides who is colored: the Clients of a one-doula
		 * Practice, the Doulas of a larger one. Left out, the circle is neutral.
		 */
		personId?: string;
	}

	let { firstName, lastName = '', size = 'sm', personId }: Properties = $props();

	const initials = $derived(initialsOf(firstName, lastName));
	const hue = $derived(personId === undefined ? 'neutral' : hueOfPerson(personId));
</script>

<!--
	aria-hidden, always. The avatar never carries the person's identity on
	its own: the name is always in real text beside it, so announcing two
	initials as well would only repeat a worse version of the same fact.
-->
<span class="avatar {size} {hue}" aria-hidden="true">{initials}</span>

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
