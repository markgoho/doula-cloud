<script lang="ts">
	/*
	 * Moves one Visit to another day or time, or gives one with no day its
	 * first (#3631, #3655): on the Schedule and on a piece of care, the same
	 * drawer. The write is the Engagement's own reschedule (`scheduleVisit`),
	 * with its rules and its Activity entry. Where a Visit with no day is
	 * shown (`canClear`), a scheduled one can also be made unscheduled again
	 * (#250).
	 */
	import { untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { toDatetimeLocalValue } from '#lib/dates.js';
	import { scheduleVisit } from '#lib/engagementDetail.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { refusedAs, refusingFetcher } from '#lib/refusalView.js';
	import { instantOn, whenErrors } from '#lib/visitWhen.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import VisitWhenFields from '#lib/components/molecules/VisitWhenFields.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';

	interface Properties {
		open: boolean;
		practiceId: string;
		/**
		The Visit to move, as it stood when the drawer was opened; `scheduledAt` is absent for one with no day.
		*/
		visit: { visitId: string; engagementId: string; scheduledAt?: string } | undefined;
		/**
		The one short line under the heading: whose Visit, and when it is now.
		*/
		description?: string;
		timeZone: string;
		zoneHint?: string;
		/**
		Offers "Clear the day" on a Visit that has one.
		*/
		canClear?: boolean;
		/**
		Runs once the Visit is moved and the step has closed; `scheduledAt` is absent when the day was cleared.
		*/
		onMoved: (moved: { scheduledAt: string | undefined }) => void | Promise<void>;
	}

	let { open = $bindable(), practiceId, visit, description, timeZone, zoneHint, canClear = false, onMoved }: Properties = $props();

	const ids = { day: 'move-visit-day', time: 'move-visit-time' };
	let day = $state('');
	let time = $state('');
	let forbidden = $state('');
	const submission = new FormSubmission();
	const isScheduled = $derived(Boolean(visit?.scheduledAt));
	const verb = $derived(isScheduled ? 'Move the Visit' : 'Schedule the Visit');

	$effect(() => {
		if (!open) return;
		untrack(() => {
			const [onDay = '', atTime = ''] = visit?.scheduledAt ? toDatetimeLocalValue(visit.scheduledAt, timeZone).split('T', 2) : [];
			day = onDay;
			time = atTime;
			forbidden = '';
			submission.errors = [];
		});
	});

	async function write(isClearing: boolean) {
		const moving = visit!;
		forbidden = '';
		await submission.run(
			async () => {
				if (!isClearing) {
					const missing = whenErrors(day, time, ids);
					if (missing.length > 0) return missing;
				}
				const instant = isClearing ? undefined : instantOn(day, time, timeZone);
				await scheduleVisit(refusingFetcher(apiFetchWithSession), { practiceId, engagementId: moving.engagementId }, moving.visitId, instant);
				open = false;
				await onMoved({ scheduledAt: instant });
			},
			refusedAs({ scheduledAt: ids.day }, (message) => (forbidden = message))
		);
	}

	function save(event: SubmitEvent) {
		event.preventDefault();
		return write(false);
	}
</script>

<Drawer bind:open heading={verb} {description} initialFocus="first-field">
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
					<Button type="submit" label={verb} loading={submission.isSubmitting} />
					<Button label="Cancel" variant="secondary" onClick={() => (open = false)} />
					{#if canClear && isScheduled}
						<Button label="Clear the day" variant="link" onClick={() => write(true)} />
					{/if}
				</FormActions>
			</StackedForm>
		</stack-l>
	{/if}
</Drawer>
