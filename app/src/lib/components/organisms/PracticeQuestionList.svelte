<script module lang="ts">
	import type { FieldType } from '#lib/planTemplate.js';

	/** What a row of the list reads of a Plan Template field or a Client
	 * Field Template field, so each consumer passes its own `Field` through. */
	export interface ListedQuestion {
		id: string;
		type: FieldType;
		label: string;
	}
</script>

<script lang="ts">
	/*
	 * A Practice's own questions (#2193), drawn as the questions are asked: a
	 * section heading is a heading, and the questions after it are its rows,
	 * each its words with the kind of answer under them (#3617). A row, and
	 * a heading, open that question in its drawer to change it.
	 *
	 * The Plan Templates and the Client Fields screens both draw it, because
	 * they should change together (ADR-0018's 2026-10-25 bar). Who may change
	 * the list is the caller's to say: without `changeHref` nothing opens, so
	 * a reader who may not change it reads the same list.
	 */
	import { FIELD_TYPE_NAMES } from '#lib/planTemplate.js';
	import EmptyState from '../molecules/EmptyState.svelte';
	import LinkRows, { type LinkRow } from '../molecules/LinkRows.svelte';

	interface Properties {
		questions: readonly ListedQuestion[];
		/**
		The line an empty list shows.
		*/
		emptyMessage: string;
		/**
		Where a question opens; absent for a reader who may not change it.
		*/
		changeHref?: (question: ListedQuestion) => string;
	}

	let { questions, emptyMessage, changeHref }: Properties = $props();

	interface Group {
		heading?: { label: string; href?: string };
		rows: LinkRow[];
	}

	const shownLabel = (question: ListedQuestion) => question.label || 'Untitled question';

	const groups: Group[] = $derived.by(() => {
		const drawn: Group[] = [];
		for (const question of questions) {
			if (question.type === 'section_header') {
				drawn.push({ heading: { label: shownLabel(question), href: changeHref?.(question) }, rows: [] });
				continue;
			}
			if (drawn.length === 0) drawn.push({ rows: [] });
			drawn.at(-1)!.rows.push({
				label: shownLabel(question),
				value: FIELD_TYPE_NAMES[question.type].name,
				href: changeHref?.(question)
			});
		}
		return drawn;
	});
</script>

{#if questions.length === 0}
	<EmptyState message={emptyMessage} />
{:else}
	<stack-l space="var(--space-related)">
		{#each groups as group, index (index)}
			{#if group.heading}
				<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the Heading atom draws text only, and this heading holds the link that opens its own question -->
				<h3 class="heading">
					{#if group.heading.href}
						<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a section heading that opens its own question: the heading keeps its level for the outline, and the link inside it is the way in, which the Link atom would draw as a body-sized link -->
						<a href={group.heading.href}>{group.heading.label}</a>
					{:else}
						{group.heading.label}
					{/if}
				</h3>
			{/if}
			{#if group.rows.length > 0}
				<LinkRows isPlain rows={group.rows} />
			{/if}
		{/each}
	</stack-l>
{/if}

<style>
	@layer components {
		.heading {
			margin: 0;
			padding-block-start: var(--space-3);
			font-size: var(--text-body-size);
			font-weight: var(--font-weight-semibold);
			line-height: var(--text-subheading-leading);
			overflow-wrap: anywhere;
		}

		.heading a {
			color: inherit;
			text-decoration: none;
		}

		.heading a:hover {
			text-decoration: underline;
			text-underline-offset: var(--link-underline-offset);
		}
	}
</style>
