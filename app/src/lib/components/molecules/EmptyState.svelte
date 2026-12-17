<script module lang="ts">
	/**
	 * The one action that makes the first thing (#2015): a destination is a
	 * `Link`, a change on this same screen is a `Button`. Its shape picks
	 * which, so a caller never chooses an element, only what it does.
	 */
	export type EmptyStateAction =
		| { label: string; href: string }
		/* `focusOnAppearing` is the Button's own (#2103): an opener that
		   takes focus back after its form's Cancel. */
		| { label: string; onClick: () => void; focusOnAppearing?: boolean };
</script>

<script lang="ts">
	/*
	 * What an empty list or section shows (#2015, the #2001 audit's root
	 * cause 3). Before it, an empty list took one of four shapes: a table
	 * header over a one-cell row, a bare sentence, the same fact said twice,
	 * or a column of zeros. This is the one shape: one icon for
	 * every empty state, one plain line that says what is not
	 * here yet (Voice rule 5), and, where there is one, the one action that
	 * makes the first thing.
	 *
	 * Named by structure, not by look (ADR-0018). GOV.UK, NHS.UK and ONS
	 * have no empty-state component, so this is rule-5 original work; see
	 * its row in docs/design/govuk-alignment.md.
	 *
	 * One icon for every empty state, not one per list: the icon says
	 * "nothing here", and the line says what. A per-list icon would be a
	 * second way to say the line, and a choice every caller had to make.
	 * It is decoration, hidden from assistive technology, so the line is
	 * the whole of what a screen reader hears.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	interface Properties {
		message: string;
		action?: EmptyStateAction;
		/**
		 * False where a live line above already says the same sentence (a
		 * list's filter bar result line): the line is drawn here and read
		 * there, so a screen reader hears it once.
		 */
		isMessageSpoken?: boolean;
	}

	let { message, action, isMessageSpoken = true }: Properties = $props();
</script>

<div class="empty-state">
	<span class="icon"><Icon name="tray" size={32} /></span>
	<div class="message" aria-hidden={isMessageSpoken ? undefined : 'true'}><Text text={message} /></div>
	{#if action && 'href' in action}
		<div class="action"><Link href={action.href} label={action.label} /></div>
	{:else if action}
		<div class="action"><Button
				label={action.label}
				variant="secondary"
				onClick={action.onClick}
				focusOnAppearing={action.focusOnAppearing}
			/></div>
	{/if}
</div>

<style>
	@layer components {
		/* The icon's row holds the words, so the icon is centered on them: on
		   the one line, or on the first lines with the link under. The link
		   sits in the words' column on the next row. */
		.empty-state {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			align-items: center;
			gap: var(--space-3) var(--space-4);
		}

		.message {
			grid-column: 2;
			min-inline-size: 0;
		}

		.action {
			grid-column: 2;
		}

		/* The subject of the screen, in a neutral so the accent keeps
		   meaning a link or the primary action (brief: Iconography). */
		.icon {
			grid-column: 1;
			grid-row: 1;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			inline-size: var(--avatar-size-lg);
			block-size: var(--avatar-size-lg);
			border-radius: 50%;
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface-variant);
		}
	}
</style>
