<script lang="ts">
	/*
	 * Moves one Visit to another day or time without leaving the Schedule
	 * (#3631). The write is the Engagement's own reschedule
	 * (`scheduleVisit`), with its rules and its Activity entry.
	 */
	import { untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { toDatetimeLocalValue } from '#lib/dates.js';
	import { scheduleVisit } from '#lib/engagementDetail.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { refusedAs, refusingFetcher } from '#lib/refusalView.js';
	import { whenWords } from '#lib/scheduleMonth.js';
	import type { ScheduledVisit } from '#lib/visitSchedule.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import { instantOn, whenErrors } from './visitWhen.js';
	import VisitWhenFields from './VisitWhenFields.svelte';

	interface Properties {
		open: boolean;
		practiceId: string;
		visit: ScheduledVisit | undefined;
		timeZone: string;
		now: Date;
		zoneHint?: string;
		/**
		Runs once the Visit is moved and the step has closed.
		*/
		onMoved: (moved: { scheduledAt: string }) => void | Promise<void>;
	}

	let { open = $bindable(), practiceId, visit, timeZone, now, zoneHint, onMoved }: Properties = $props();

	const ids = { day: 'move-visit-day', time: 'move-visit-time' };
	let day = $state('');
	let time = $state('');
	let forbidden = $state('');
	const submission = new FormSubmission();

	$effect(() => {
		if (!open || !visit) return;
		const [onDay, atTime] = toDatetimeLocalValue(visit.scheduledAt, timeZone).split('T', 2);
		untrack(() => {
			day = onDay!;
			time = atTime!;
			forbidden = '';
			submission.errors = [];
		});
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!visit) return;
		const moving = visit;
		forbidden = '';
		await submission.run(
			async () => {
				const missing = whenErrors(day, time, ids);
				if (missing.length > 0) return missing;
				const scheduledAt = instantOn(day, time, timeZone);
				await scheduleVisit(refusingFetcher(apiFetchWithSession), { practiceId, engagementId: moving.engagementId }, moving.visitId, scheduledAt);
				open = false;
				await onMoved({ scheduledAt });
			},
			refusedAs({ scheduledAt: ids.day }, (message) => (forbidden = message))
		);
	}
</script>

<Drawer
	bind:open
	heading="Move the Visit"
	description={visit ? `${visit.clientName}, ${whenWords(visit.scheduledAt, timeZone, now)}` : undefined}
	initialFocus="first-field"
>
	{#if open && visit}
		<stack-l space="var(--space-5)">
			<ErrorSummary errors={submission.errors} />
			<StackedForm onSubmit={save}>
				<VisitWhenFields
					dayId={ids.day}
					timeId={ids.time}
					bind:day
					bind:time
					dayError={submission.errorFor(ids.day)}
					timeError={submission.errorFor(ids.time)}
					{zoneHint}
				/>
				{#if forbidden}
					<Notice variant="error" message={forbidden} isFocusedOnAppear />
				{/if}
				<FormActions>
					<Button type="submit" label="Move the Visit" loading={submission.isSubmitting} />
					<Button label="Cancel" variant="secondary" onClick={() => (open = false)} />
				</FormActions>
			</StackedForm>
		</stack-l>
	{/if}
</Drawer>
