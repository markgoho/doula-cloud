<script lang="ts">
	import { resolve } from '$app/paths';
	import { holdChangeFocus } from '#lib/changeFocus.js';
	import {
		resolvedFieldGroups,
		resolvedFieldValueText,
		type ClientDetail,
		type ResolvedField,
		type ResolvedFieldGroup
	} from '#lib/clientDetail.js';
	import { fieldSectionIndexes } from '#lib/clientDetailsJourney.js';
	import { sectionSlug } from '#lib/intakeJourney.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import { detailsChangeHref } from './details/details.js';

	interface Properties {
		detail: ClientDetail;
		practiceId: string;
		clientId: string;
		engagementId?: string;
		isEditable: boolean;
		canAddQuestion: boolean;
		saved?: { slug: string; message: string };
	}

	let { detail, practiceId, clientId, engagementId, isEditable, canAddQuestion, saved }: Properties = $props();

	const groups = $derived(resolvedFieldGroups(detail.resolvedFields));
	const sections = $derived(fieldSectionIndexes(detail.resolvedFields));

	function slugOf(group: ResolvedFieldGroup): string | undefined {
		if (!isEditable || detail.erasedAt) return undefined;
		const asked = group.fields.find((field) => !field.note && sections.has(field.fieldId));
		return asked ? sectionSlug(sections.get(asked.fieldId)!) : undefined;
	}

	function valueOf(field: ResolvedField): string {
		return detail.erasedAt ? 'Erased' : resolvedFieldValueText(field);
	}

	function ordered(fields: ResolvedField[]): ResolvedField[] {
		return [...fields.filter((field) => !field.note), ...fields.filter((field) => field.note)];
	}

	const isUnanswered = (group: ResolvedFieldGroup) => group.fields.every((field) => field.note || !resolvedFieldValueText(field));
</script>

{#snippet edit(group: ResolvedFieldGroup, name: string)}
	{@const slug = slugOf(group)}
	{#if slug}
		{@const verb = isUnanswered(group) ? 'Answer' : 'Edit'}
		<Link
			href={detailsChangeHref({ practiceId, clientId, engagementId }, slug)}
			label={verb}
			ariaLabel="{verb} {name}"
			onClick={() => holdChangeFocus(slug)}
		/>
	{/if}
{/snippet}

<section class="questions" id="practice-questions" aria-labelledby="practice-questions-heading"><!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<div class="head">
		<Heading level={3} variant="card" text="Practice questions" id="practice-questions-heading" />
		{#if !groups[0]}
			{#if canAddQuestion}
				<Link href={resolve('/practices/[practiceId]/settings/client-fields', { practiceId })} label="Add a question" />
			{/if}
		{:else if !groups[0].heading}
			{@render edit(groups[0], 'Practice questions')}
		{/if}
	</div>
	{#if groups.length === 0}
		<p class="quiet">No questions yet</p>
	{/if}
	{#each groups as group, index (index)}
		{@const slug = slugOf(group)}
		{#if group.heading}
			<div class="head">
				<Heading level={4} variant="card" text={group.heading} />
				{@render edit(group, group.heading)}
			</div>
		{/if}
		{#if saved && slug === saved.slug}
			<Notice variant="status" message={saved.message} isFocusedOnAppear />
		{/if}
		{@const answered = ordered(group.fields).filter((field) => field.note || valueOf(field))}
		{@const open = group.fields.filter((field) => !field.note && !valueOf(field))}
		{#if answered.length > 0}
			<dl>
				{#each answered as field (field.fieldId)}
					{@const value = valueOf(field)}
					<div>
						<dt>{field.label}</dt>
						<dd class:quiet={!value}>
							{value || 'Not answered'}
							{#if field.note}<span class="note">No longer asked</span>{/if}
						</dd>
					</div>
				{/each}
			</dl>
		{/if}
		{#if open.length > 0}
			<p class="quiet">Not answered: {open.map((field) => field.label).join(', ')}</p>
		{/if}
	{/each}
</section>

<style>
	@layer components {
		/* jscpd:ignore-start -- About's two columns each own their heading row; NotesSection holds the unmarked copy, and a component for eight lines is the heavier choice (ADR-0018) */
		.questions {
			display: grid;
			gap: var(--space-4);
			align-content: start;
			min-inline-size: 0;
		}

		.head {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-4);
			min-block-size: var(--hit-target-min);
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}
		/* jscpd:ignore-end */

		dl {
			display: grid;
			gap: var(--space-4);
			margin: 0;
		}

		dt {
			color: var(--color-on-surface-variant);
			overflow-wrap: anywhere;
		}

		dd {
			margin: 0;
			font-weight: var(--font-weight-medium);
			overflow-wrap: anywhere;
		}

		.quiet,
		.note {
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-normal);
		}

		p {
			margin: 0;
		}

		.note {
			display: block;
		}
	}
</style>
