<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import PracticeQuestionList, {
		type ListedQuestion
	} from '#lib/components/organisms/PracticeQuestionList.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { startHref } from '../../clients/new/intake.js';
	import {
		fieldCountWarning,
		loadTemplate,
		saveTemplate,
		unarchiveField,
		type Field
	} from '#lib/clientFieldTemplate.js';
	import { clientFieldsHref, clientFieldsSavedMessage } from './clientFieldPages.js';
	import type { PracticeSession } from '../../+layout.js';

	/*
	 * The Practice questions (#2193): a row per question still asked, and the
	 * archived ones under their own heading with "Collect again". Each
	 * question opens in a drawer over this list (#3617), at its own address,
	 * and its save comes back to the list's address, which says what was
	 * saved and reads the list again; the list itself stays drawn, so the
	 * place in it is kept.
	 *
	 * An archived question is not part of the form a Client is asked but a
	 * record of a question this Practice no longer asks (#461). Collecting it
	 * again saves from here, since it only adds the question back.
	 *
	 * Read is every Staff member (ADR-0017), write is Owner or Admin
	 * (#460's RequireOwnerOrAdmin). The BFF holds the line; this is UX only.
	 */
	const session = $derived((page.data as { session: PracticeSession }).session);
	const canChange = $derived(isOwnerOrAdmin(session));
	const practiceId = $derived(page.params.practiceId!);
	const listHref = $derived(clientFieldsHref(practiceId));

	let outcome = $state(takeOutcome(page.url));
	// The list's read, and a save's own failure beside it: two facts, so a
	// refused save never reads as a list that failed to load.
	const templateRead = new PageRead<Field[]>();
	const fields = $derived(templateRead.value ?? []);
	let saveError = $state('');

	const activeFields = $derived(fields.filter((field) => !field.archived));
	const countWarning = $derived(fieldCountWarning(fields));

	type ArchivedRow = SummaryListRow & { id: string };
	const archivedRows: ArchivedRow[] = $derived(
		fields
			.filter((field) => field.archived)
			.map((field) => {
				const name = field.label || 'Untitled question';
				return { id: field.id, label: name, value: 'No longer asked', changes: canChange ? name : undefined };
			})
	);

	async function readFields() {
		const template = await loadTemplate(apiFetchWithSession, practiceId);
		return template.fields;
	}

	async function collectAgain(id: string) {
		saveError = '';
		outcome = undefined;
		try {
			const template = await saveTemplate(apiFetchWithSession, practiceId, unarchiveField(fields, id));
			templateRead.set(template.fields);
			outcome = clientFieldsSavedMessage;
		} catch (error_) {
			saveError = error_ instanceof Error ? error_.message : "We couldn't save your questions. Try again.";
		}
	}

	function changeHref(question: ListedQuestion): string {
		return resolve('/practices/[practiceId]/settings/client-fields/[questionId]', {
			practiceId,
			questionId: question.id
		});
	}

	afterNavigate(({ to }) => {
		if (to === null) return;
		if (to.url.pathname !== listHref) {
			outcome = undefined;
			return;
		}
		const said = takeOutcome(to.url);
		if (said === undefined) return;
		outcome = said;
		void templateRead.refresh(readFields, "We couldn't load your questions.");
	});

	onMount(() => {
		void templateRead.load(readFields, "We couldn't load your questions.");
	});
</script>

{#snippet intro()}
	<Text
		text={canChange ? "Your Staff fill these in. Clients don't see them." : "Clients don't see these."}
		tone="muted"
	/>
{/snippet}

{#snippet add()}
	{#if canChange}
		<Link
			href={resolve('/practices/[practiceId]/settings/client-fields/[questionId]', { practiceId, questionId: 'new' })}
			label="Add a question"
			variant="outline"
			icon="plus"
		/>
	{/if}
{/snippet}

{#snippet list()}
	{#if templateRead.state.status === 'failed'}
		<Notice variant="error" message={templateRead.state.message} />
	{/if}
	{#if saveError}
		<Notice variant="error" message={saveError} />
	{/if}
	{#if countWarning}
		<Notice variant="info" message={countWarning} />
	{/if}
	{#if templateRead.isLoaded}
		<PracticeQuestionList
			questions={activeFields}
			emptyMessage="No extra questions yet."
			changeHref={canChange ? changeHref : undefined}
		/>
		{#if canChange}
			<div><Link href="{resolve('/practices/[practiceId]/settings/client-fields/[questionId]', { practiceId, questionId: 'new' })}?kind=section_header" label="Add a heading" /></div>
		{:else}
			<Text text="Only an Owner or Admin can change these" tone="muted" />
		{/if}
	{/if}
{/snippet}

{#snippet archived()}
	<stack-l space="var(--space-3)">
		<Heading level={2} variant="card" text="Archived questions" />
		<SummaryList rows={archivedRows}>
			{#snippet action(row: ArchivedRow, describedBy: string)}
				<Button label="Collect again" variant="link" {describedBy} onClick={() => collectAgain(row.id)} />
			{/snippet}
		</SummaryList>
	</stack-l>
{/snippet}

{#snippet actions()}
	{#if canChange && session.hasClients === false}
		<Link href={startHref(practiceId, 'client-fields')} label="Next, add your first Client" />
	{/if}
{/snippet}

{#snippet help()}
	<SettingHelp
		href={settingHelpHref('client-fields', session)}
		name="Practice questions"
		text="These are extra things you want to know about every Client, like how each one heard about you. You or your Staff fill in the answers on the Client's record."
	/>
{/snippet}

<FormPage
	{help}
	title="Practice questions"
	{intro}
	{outcome}
	titleAction={add}
	fieldsets={archivedRows.length > 0 ? [{ content: list }, { content: archived }] : [{ content: list }]}
	{actions}
/>
