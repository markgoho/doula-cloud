<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { page } from '#lib/appState.svelte.js';
	import { formatCalendarDayThisYear } from '#lib/dates.js';
	import { createVisits, toldWords, type Told } from '#lib/engagementDetail.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import {
		byWeek,
		countVisits,
		dropSeveralVisits,
		heldSeveralVisits,
		holdSeveralVisits,
		listedVisitId,
		listedVisitText,
		overlapTexts,
		planOf,
		plannedTimes,
		severalVisitsRefusals,
		soonestFirst,
		whatTheClientGets,
		type ListedVisit
	} from '#lib/severalVisits.js';
	import { isAttachedByOwnVisit } from '#lib/roles.js';
	import { birthAdditionLines, newVisitAssignee, newVisitRefusal } from '#lib/staff.js';
	import { OverlapCheck } from '#lib/visitOverlap.svelte.js';
	import { whenErrors, whenInWords } from '#lib/visitWhen.js';
	import { readerTimeZone, zoneNote } from '#lib/zonedTime.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import SwapEntry from '#lib/components/molecules/SwapEntry.svelte';
	import VisitWhenFields from '#lib/components/molecules/VisitWhenFields.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../../../+layout.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const NO_VISITS = 'no-visits';
	const CHANGE_IDS = { day: 'listed-visit-day', time: 'listed-visit-time', end: 'listed-visit-end', staff: 'listed-visit-doula' };

	const submission = new FormSubmission();
	const changeSubmission = new FormSubmission();
	// jscpd:ignore-start -- the ids and the session every page under an Engagement reads off the page
	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const session = $derived((page.data as { session: PracticeSession }).session);
	// jscpd:ignore-end
	const timeZone = $derived(session.timezone);
	const zoneHint = $derived(zoneNote(timeZone, readerTimeZone(), new Date()));
	const answersHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]/add-visits', { practiceId, engagementId }));
	const visitsHref = $derived(`${resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId })}#visits`);

	const draft = heldSeveralVisits(page.params.engagementId!);
	const assignees = draft?.assignees;
	let visits = $state<ListedVisit[]>(draft?.visits ?? []);
	let changing = $state<ListedVisit>();
	let refocusedKey = $state<number>();
	let removed = $state('');

	const onBirth = $derived(data.doulas.map((doula) => doula.staffId));
	const assignee = $derived(newVisitAssignee(assignees, session.staffId, onBirth, timeZone));
	const additions = $derived(
		birthAdditionLines(
			visits.map((visit) => visit.staffId),
			{ onBirth, assignees, callerStaffId: session.staffId, doesCallerJoin: isAttachedByOwnVisit(session) }
		)
	);
	const weeks = $derived(byWeek(visits));
	const overlap = new OverlapCheck(() => timeZone);
	const plan = $derived(planOf(visits));
	const isOverlapping = $derived(overlap.warningFor(plan) !== undefined);
	const overlaps = $derived(overlapTexts(overlap.overlapsFor(plan), visits, timeZone));

	onMount(() => {
		if (!draft) void goto(answersHref, { replaceState: true });
	});

	function keep(next: ListedVisit[]) {
		visits = next;
		submission.errors = [];
		holdSeveralVisits({ ...draft!, visits: $state.snapshot(visits) });
	}

	function doulaName(staffId: string): string {
		return assignees?.find((doula) => doula.staffId === staffId)?.name ?? '';
	}

	function openChange(visit: ListedVisit) {
		changeSubmission.errors = [];
		refocusedKey = undefined;
		removed = '';
		changing = { ...visit };
	}

	function closeChange() {
		refocusedKey = changing!.key;
		changing = undefined;
	}

	async function saveChange(event: SubmitEvent) {
		event.preventDefault();
		await changeSubmission.run(async () => {
			const changed = $state.snapshot(changing!);
			const block = newVisitRefusal(assignees, changed.staffId, true);
			const errors = [...whenErrors(changed.day, changed.time, CHANGE_IDS), ...(block ? [{ message: block, targetId: CHANGE_IDS.staff }] : [])];
			if (errors.length > 0) return errors;
			keep(soonestFirst(visits.map((visit) => (visit.key === changed.key ? changed : visit))));
			closeChange();
		}, orThrownMessage);
	}

	async function remove(visit: ListedVisit) {
		const index = visits.findIndex(({ key }) => key === visit.key);
		refocusedKey = undefined;
		keep(visits.filter(({ key }) => key !== visit.key));
		removed = `${listedVisitText(visit, timeZone)} removed. ${countVisits(visits.length)} left.`;
		const next = visits[Math.min(index, visits.length - 1)];
		await tick();
		document.querySelector<HTMLElement>(next ? `#${listedVisitId(next.key)}` : `#${NO_VISITS} a`)?.focus();
	}

	async function add() {
		removed = '';
		const sent = $state.snapshot(visits);
		await submission.run(
			async () => {
				let told: Told = { emailed: [], isClientEmailed: false };
				const isSaved = await overlap.save(plan, async (allowOverlap) => {
					told = await createVisits(
						apiFetchWithSession,
						{ practiceId, engagementId },
						{ visits: sent.map((visit) => ({ ...plannedTimes(visit, timeZone), staffId: visit.staffId || undefined })), allowOverlap }
					);
				});
				if (!isSaved) return;
				const words = toldWords(told.emailed.map((staffId) => doulaName(staffId)), told.isClientEmailed);
				await gotoWithOutcome(visitsHref, `${countVisits(sent.length)} added.${words}`);
				dropSeveralVisits();
			},
			(cause) => severalVisitsRefusals(cause, sent, timeZone)
		);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet changeForm(visit: ListedVisit)}
	<StackedForm onSubmit={saveChange} keeps="listed-visit:{engagementId}:{visit.key}">
		<Heading level={3} variant="card" text="Change {listedVisitText(visit, timeZone)}" focusOnAppearing />
		<ErrorSummary errors={changeSubmission.errors} />
		<VisitWhenFields
			dayId={CHANGE_IDS.day}
			timeId={CHANGE_IDS.time}
			endId={CHANGE_IDS.end}
			bind:day={() => changing!.day, (day) => (changing!.day = day)}
			bind:time={() => changing!.time, (time) => (changing!.time = time)}
			bind:endTime={() => changing!.endTime, (endTime) => (changing!.endTime = endTime)}
			dayError={changeSubmission.errorFor(CHANGE_IDS.day)}
			timeError={changeSubmission.errorFor(CHANGE_IDS.time)}
			{zoneHint}
			dayInWords={whenInWords(changing!.day, changing!.time, changing!.endTime)}
		/>
		{#if assignee.isAsked}
			<LabeledField id={CHANGE_IDS.staff} label="Doula" error={changeSubmission.errorFor(CHANGE_IDS.staff)}>
				{#snippet children({ id, describedBy, invalid })}
					<Select {id} {describedBy} {invalid} options={assignee.options} value={changing!.staffId} onChange={(value) => (changing!.staffId = value)} />
				{/snippet}
			</LabeledField>
		{/if}
		<FormActions>
			<Button type="submit" label="Save changes" variant="secondary" />
			<Button label="Cancel" variant="text" onClick={closeChange} />
		</FormActions>
	</StackedForm>
{/snippet}

{#snippet entry(visit: ListedVisit)}
	{@const when = listedVisitText(visit, timeZone)}
	{@const refusal = submission.errorFor(listedVisitId(visit.key))}
	<SwapEntry id={listedVisitId(visit.key)} isOpen={changing?.key === visit.key}>
		{#snippet facts()}
			<span class="when">{when}</span>
			{#if doulaName(visit.staffId)}<span class="doula">{doulaName(visit.staffId)}</span>{/if}
			{#if refusal}<Notice variant="error" message={refusal} />{/if}
			{#if overlaps.has(visit.key)}<span class="overlap"><Icon name="warning" size={20} />{overlaps.get(visit.key)}</span>{/if}
		{/snippet}
		{#snippet acts()}
			{#if changing?.key !== visit.key}
				<Button label="Change" ariaLabel="Change {when}" variant="link" onClick={() => openChange(visit)} focusOnAppearing={refocusedKey === visit.key} />
				<Button label="Remove" ariaLabel="Remove {when}" variant="link" onClick={() => remove(visit)} />
			{/if}
		{/snippet}
		{#snippet form()}
			{@render changeForm(visit)}
		{/snippet}
	</SwapEntry>
{/snippet}

{#snippet list()}
	<p class="visually-hidden" role="status">{removed}</p>
	{#if visits.length === 0}
		<div id={NO_VISITS}>
			<EmptyState message="No Visits to add." action={{ label: 'Choose the days', href: answersHref }} />
		</div>
	{/if}
	{#each weeks as { week, visits: inWeek } (week)}
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="section" text="Week of {formatCalendarDayThisYear(week, timeZone)}" />
			<ul class="visits">
				{#each inWeek as visit (visit.key)}
					{@render entry(visit)}
				{/each}
			</ul>
		</stack-l>
	{/each}
{/snippet}

{#snippet client()}
	{#if visits.length > 0}
		<Heading level={2} variant="section" text="What {data.clientName} gets" />
		<SummaryList rows={whatTheClientGets(data, visits, timeZone, new Date())} />
		{#each additions as addition (addition)}
			<Text text={addition} />
		{/each}
		{#if isOverlapping}
			<Notice variant="warning" message="{overlaps.size === 1 ? '1 Visit overlaps' : `${overlaps.size} Visits overlap`} another Visit" isFocusedOnAppear />
		{/if}
	{/if}
{/snippet}

{#snippet actions()}
	{#if visits.length > 0}
		<Button label={isOverlapping ? 'Add anyway' : `Add ${countVisits(visits.length)}`} loading={submission.isSubmitting} disabled={changing !== undefined} onClick={add} />
	{/if}
{/snippet}

{#snippet summary()}
	<Text text="{data.clientDisplayName}, {countVisits(visits.length)}" />
	{#if visits.length > 0}
		<Link href={answersHref} label="Change the days" variant="secondary" />
	{/if}
{/snippet}

{#if draft}
	<FormPage
		title="Check the Visits"
		cancelHref={visitsHref}
		intro={summary}
		fieldsets={[{ content: list }, { content: client }]}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
		{actions}
	/>
{/if}

<style>
	@layer components {
		.visits {
			display: grid;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.when {
			font-weight: var(--font-weight-semibold);
			font-variant-numeric: tabular-nums;
		}

		.doula {
			color: var(--color-on-surface-variant);
			overflow-wrap: anywhere;
		}

		.overlap {
			display: flex;
			gap: var(--space-2);
			color: var(--color-warning);
		}
	}
</style>
