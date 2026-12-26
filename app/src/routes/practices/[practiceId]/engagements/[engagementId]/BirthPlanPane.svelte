<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatInstantThisYear } from '#lib/dates.js';
	import { planProgress, type Instance } from '#lib/planInstance.js';
	import { stampText } from '#lib/stamp.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import PlanInstanceView from '#lib/components/molecules/PlanInstanceView.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import PlanInstanceForm from '#lib/components/organisms/PlanInstanceForm.svelte';
	import type { Properties } from './BirthPlanPane.types.js';
	import SavedAnswer, { conflictView } from './SavedAnswer.svelte';

	let {
		section,
		reference,
		clientName,
		timeZone,
		kind,
		offersBirthPlan,
		offersBirthPlanToStart,
		isClientErased,
		erasedBecause,
		savedMessage,
		loadFailure
	}: Properties = $props();

	const instance = $derived(section.instance);
	const generatedId = $props.id();
	const idPrefix = `birth-plan-${generatedId}`;

	const refused = $derived(conflictView(section.conflicts, idPrefix));

	// #280: the Birth Plan's own address -- a reading and taking-away
	// surface, distinct from the editing form below.
	const birthPlanHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]/birth-plan', reference));

	// #301's Staff visibility (AC4): whether the Client has read it since it last changed.
	function readText(plan: Instance): string {
		if (!offersBirthPlan) return `Not shown to ${clientName}`;
		return plan.clientAcknowledgedAt
			? `${clientName} read it on ${formatInstantThisYear(plan.clientAcknowledgedAt, timeZone)}`
			: `${clientName} hasn't read it yet`;
	}

	function planFacts(plan: Instance): RecordFact[] {
		const rows: RecordFact[] = [{ label: 'Answered', value: planProgress(plan.fields, plan.answers) }];
		if (plan.lastEdited) {
			rows.push({ label: 'Last changed', value: stampText(plan.lastEdited, timeZone), isGrowing: true });
		} else if (plan.started) {
			rows.push({ label: 'Started', value: stampText(plan.started, timeZone), isGrowing: true });
		}
		rows.push({ label: 'Read', value: readText(plan), isGrowing: true });
		return rows;
	}
</script>

{#snippet savedNow({ id }: { id: string })}
	{@const conflict = section.conflicts.find(({ field }) => field.id === id)}
	{#if conflict}
		<SavedAnswer {conflict} {idPrefix} onUse={section.useSaved} />
	{/if}
{/snippet}

{#if section.isRead}
	{#if section.isUnread}
		{@render loadFailure('the Birth Plan', () => section.load())}
	{:else if instance && section.isFormOpen}
		<div class="plan-form">
			<StackedForm onSubmit={section.save} onCancel={section.cancelForm} keeps="birth-plan:{reference.engagementId}">
				<Heading level={3} text="Change the Birth Plan" focusOnAppearing />
				<ErrorSummary errors={refused.errors} />
				{#if section.error}
					<Notice variant="error" message={section.error} />
				{/if}
				<PlanInstanceForm
					fields={instance.fields}
					answers={section.draft}
					onAnswerChange={section.changeAnswer}
					onToggleOption={section.toggleOption}
					headingLevel={4}
					errors={refused.fieldErrors}
					{idPrefix}
					beneath={savedNow}
				/>
				<FormActions>
					<Button label="Save Birth Plan" type="submit" loading={section.isBusy} />
					<Button label="Cancel" variant="secondary" onClick={section.cancelForm} />
				</FormActions>
			</StackedForm>
		</div>
	{:else}
		{#if section.error}
			<Notice variant="error" message={section.error} />
		{/if}
		{#if instance ? offersBirthPlan : offersBirthPlanToStart && !isClientErased}
			<Text text="{clientName} can read this." tone="muted" />
		{/if}
		{#if instance}
			<RecordFacts facts={planFacts(instance)} />
			{#if savedMessage}
				<Notice variant="status" message={savedMessage} isFocusedOnAppear />
			{/if}
			<!-- #3029: the Birth Plan is the whole plan, folded into its parts. -->
			<PlanInstanceView fields={instance.fields} answers={instance.answers} headingLevel={3} isFolded />
			<cluster-l space="var(--space-3)">
				<!-- #280: the reading and taking-away surface; editing stays here. -->
				{#if offersBirthPlan}
					<Link href={birthPlanHref} label="Print or save as a PDF" icon="file-text" variant="outline" />
				{/if}
				<Button
					label="Change the Birth Plan"
					variant="secondary"
					onClick={section.openForm}
					focusOnAppearing={section.isOpenerRefocused}
				/>
			</cluster-l>
		{:else if !offersBirthPlanToStart}
			<EmptyState
				message={kind === 'birth'
					? 'No Birth Plan. The birth outcome is recorded.'
					: 'No Birth Plan. This is postpartum care.'}
			/>
		{:else}
			<EmptyState
				message={erasedBecause("the Birth Plan can't be started") ?? "The Birth Plan isn't started yet."}
				action={isClientErased ? undefined : { label: 'Start the Birth Plan', onClick: section.start }}
			/>
		{/if}
	{/if}
{:else}
	<Skeleton label="Loading the Birth Plan" />
{/if}

<style>
	@layer components {
		.plan-form :global(:is(input, textarea, select)) {
			scroll-margin-block-start: 6lh;
		}
	}
</style>
