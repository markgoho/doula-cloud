<script lang="ts">
	import { resolve } from '$app/paths';
	import { holdChangeFocus } from '#lib/changeFocus.js';
	import {
		resolvedFieldGroups,
		resolvedFieldValueText,
		type ClientDetail,
		type ResolvedField
	} from '#lib/clientDetail.js';
	import { fieldSectionIndexes, hasEveryDetail } from '#lib/clientDetailsJourney.js';
	import { sectionSlug } from '#lib/intakeJourney.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import { detailsChangeHref, detailsHref } from './details/details.js';
	import { questionsGiven } from './clientSections.js';

	interface QuestionRow extends SummaryListRow {
		href?: string;
		slug?: string;
		blankLabel?: string;
	}

	interface Properties {
		detail: ClientDetail;
		name: string;
		practiceName: string;
		practiceId: string;
		clientId: string;
		isEditable: boolean;
		canAddQuestion: boolean;
		runLabel: string;
		saved?: { slug: string; message: string };
	}

	let { detail, name, practiceName, practiceId, clientId, isEditable, canAddQuestion, runLabel, saved }: Properties = $props();

	const groups = $derived(resolvedFieldGroups(detail.resolvedFields));
	const sections = $derived(fieldSectionIndexes(detail.resolvedFields));
	const isRunShown = $derived(isEditable && !hasEveryDetail(detail));
	const counts = $derived(questionsGiven(detail));

	function row(field: ResolvedField): QuestionRow {
		if (detail.erasedAt) return { label: field.label, value: 'Erased' };
		const text = resolvedFieldValueText(field);
		if (field.note) return { label: field.label, value: text || 'Not given', tag: 'No longer asked' };
		const section = sections.get(field.fieldId);
		if (!isEditable || section === undefined) return { label: field.label, value: text || 'Not given' };
		const slug = sectionSlug(section);
		const href = detailsChangeHref(practiceId, clientId, slug);
		return text
			? { label: field.label, value: text, changes: field.label, href, slug }
			: { label: field.label, value: '', href, slug, blankLabel: field.label };
	}

	function rowsOf(fields: ResolvedField[]): QuestionRow[] {
		return [...fields.filter((field) => !field.note), ...fields.filter((field) => field.note)].map((field) => row(field));
	}

	function archivedCount(fields: ResolvedField[]): number {
		return fields.filter((field) => field.note).length;
	}
</script>

{#snippet changeAction(row: QuestionRow)}
	<Link
		href={row.href!}
		label="Change"
		ariaLabel="Change {row.changes}"
		variant="secondary"
		onClick={() => holdChangeFocus(row.slug!)}
	/>
{/snippet}

{#if groups.length === 0}
	<EmptyState
		message="Your Practice asks no questions of its own yet."
		action={canAddQuestion
			? { label: 'Add a question', href: resolve('/practices/[practiceId]/settings/client-fields', { practiceId }) }
			: undefined}
	/>
{:else}
	<Text text="The questions {practiceName} asks about every Client." />
	{#if isEditable && counts.given < counts.total}
		<Text text="{counts.given} of {counts.total} questions answered." />
	{/if}
	{#if isRunShown}
		<div><Link href={detailsHref(practiceId, clientId)} label={runLabel} variant="outline" /></div>
	{/if}
	{#each groups as group, index (index)}
		{#if group.heading}
			<Heading level={3} variant="card" text={group.heading} />
		{/if}
		{@const rows = rowsOf(group.fields)}
		{#if saved && rows.some((row) => row.slug === saved.slug)}
			<Notice variant="status" message={saved.message} isFocusedOnAppear />
		{/if}
		<SummaryList {rows} action={changeAction}>
			{#snippet value(row)}
				{#if row.blankLabel}
					<Link
						href={row.href!}
						label="Add an answer"
						ariaLabel="Add an answer: {row.blankLabel}"
						onClick={() => holdChangeFocus(row.slug!)}
					/>
				{:else}
					{row.value}
				{/if}
			{/snippet}
		</SummaryList>
		{#if archivedCount(group.fields) > 0}
			<Text
				tone="variant"
				text={archivedCount(group.fields) === 1
					? `Your Practice no longer asks this. ${name}'s answer is kept.`
					: `Your Practice no longer asks these. ${name}'s answers are kept.`}
			/>
		{/if}
	{/each}
{/if}
