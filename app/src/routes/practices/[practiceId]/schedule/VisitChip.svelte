<script lang="ts">
	/*
	 * A Visit inside a day of the calendar (#3682): one press target, in the
	 * hue of the person who holds it, that opens the Visit. The month draws it
	 * as a line, the week as a card.
	 */
	import type { Snippet } from 'svelte';
	import { hueOfPerson } from '#lib/personHue.js';

	interface Properties {
		personId: string;
		/**
		The whole name the button answers to, for a screen reader.
		*/
		label: string;
		visitId: string;
		/**
		The day this Visit is the one the screen moves focus to, when it lands a Visit there.
		*/
		landing?: string;
		/**
		The Visit waits for a Doula: drawn in the attention color, whoever the hue would be.
		*/
		needsDoula?: boolean;
		onClick: () => void;
		children: Snippet;
	}

	let { personId, label, visitId, landing, needsDoula = false, onClick, children }: Properties = $props();
</script>

<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a Visit in a day of the calendar is set in the hue of a person; Button has no per-person color or day-sized shape (#3510) -->
<button type="button" class="chip {needsDoula ? 'needs' : hueOfPerson(personId)}" data-visit={visitId} data-landing={landing} aria-label={label} onclick={onClick}>
	{@render children()}
</button>

<style>
	@layer components {
		.chip {
			position: relative;
			display: block;
			inline-size: 100%;
			min-inline-size: 0;
			min-block-size: var(--target-min-aa);
			padding: 0 var(--space-2);
			border: 0;
			border-radius: var(--space-2);
			background-color: var(--chip-bg);
			color: var(--chip-fg);
			font: inherit;
			line-height: var(--text-label-leading);
			text-align: start;
			overflow-wrap: anywhere;
			cursor: pointer;
		}

		.needs {
			--chip-bg: var(--color-warning-container);
			--chip-fg: var(--color-warning);
		}

		.teal {
			--chip-bg: var(--color-person-teal);
			--chip-fg: var(--color-on-person-teal);
		}

		.blue {
			--chip-bg: var(--color-person-blue);
			--chip-fg: var(--color-on-person-blue);
		}

		.green {
			--chip-bg: var(--color-person-green);
			--chip-fg: var(--color-on-person-green);
		}

		.violet {
			--chip-bg: var(--color-person-violet);
			--chip-fg: var(--color-on-person-violet);
		}

		.olive {
			--chip-bg: var(--color-person-olive);
			--chip-fg: var(--color-on-person-olive);
		}
	}
</style>
