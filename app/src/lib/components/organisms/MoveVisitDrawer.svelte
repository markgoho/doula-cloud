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
	import { refusedAs } from '#lib/refusalView.js';
	import { wasKept } from '#lib/unsentWrites.svelte.js';
	import { OverlapCheck } from '#lib/visitOverlap.svelte.js';
	import { endInstantOn, instantOn, whenErrors, whenInWords } from '#lib/visitWhen.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import VisitSaveActs from '#lib/components/molecules/VisitSaveActs.svelte';
	import VisitWhenFields from '#lib/components/molecules/VisitWhenFields.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';

	interface Properties {
		open: boolean;
		practiceId: string;
		/**
		The Visit to move, as it stood when the drawer was opened; `scheduledAt` is absent for one with no day.
		*/
		visit: { visitId: string; engagementId: string; scheduledAt?: string; scheduledEndAt?: string } | undefined;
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
		Runs once the Visit is moved and the step has closed; `scheduledAt` is absent when the day was cleared, `isKept` says the device kept the change to send later, and `isClientEmailed` that the Client was told.
		*/
		onMoved: (moved: { scheduledAt: string | undefined; scheduledEndAt: string | undefined; isKept: boolean; isClientEmailed: boolean }) => void | Promise<void>;
	}

	let { open = $bindable(), practiceId, visit, description, timeZone, zoneHint, canClear = false, onMoved }: Properties = $props();

	const ids = { day: 'move-visit-day', time: 'move-visit-time', end: 'move-visit-end' };
	let day = $state('');
	let time = $state('');
	let endTime = $state('');
	let forbidden = $state('');
	const submission = new FormSubmission();
	const isScheduled = $derived(Boolean(visit?.scheduledAt));
	const verb = $derived(isScheduled ? 'Move the Visit' : 'Schedule the Visit');
	const overlap = new OverlapCheck(() => timeZone);
	const plan = $derived([day, time, endTime].join(' '));
	const overlapWarning = $derived(overlap.warningFor(plan));

	$effect(() => {
		if (!open) return;
		untrack(() => {
			const [onDay = '', atTime = ''] = visit?.scheduledAt ? toDatetimeLocalValue(visit.scheduledAt, timeZone).split('T', 2) : [];
			day = onDay;
			time = atTime;
			endTime = toDatetimeLocalValue(visit?.scheduledEndAt, timeZone).slice(-5);
			overlap.reset();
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
				const scheduledAt = isClearing ? undefined : instantOn(day, time, timeZone);
				const scheduledEndAt = isClearing ? undefined : endInstantOn(day, time, endTime, timeZone);
				const was = { scheduledAt: moving.scheduledAt, scheduledEndAt: moving.scheduledEndAt };
				let isSaved = false;
				let isClientEmailed = false;
				const isKept = await wasKept(async () => {
					isSaved = await overlap.save(plan, async (allowOverlap) => {
						({ clientEmailed: isClientEmailed } = await scheduleVisit(
							apiFetchWithSession,
							{ practiceId, engagementId: moving.engagementId },
							moving.visitId,
							{ scheduledAt, scheduledEndAt, allowOverlap },
							was
						));
					});
				});
				if (!isSaved) return;
				open = false;
				await onMoved({ scheduledAt, scheduledEndAt, isKept, isClientEmailed });
			},
			refusedAs({ scheduledAt: ids.day, scheduledEndAt: ids.end }, (message) => (forbidden = message))
		);
	}

	function save(event: SubmitEvent) {
		event.preventDefault();
		return write(false);
	}

	function cancel() {
		open = false;
	}
</script>

<Drawer bind:open heading={verb} {description} initialFocus="first-field">
	{#if open && visit}
		<stack-l space="var(--space-5)">
			<ErrorSummary errors={submission.errors} />
			<StackedForm onSubmit={save} onCancel={cancel} keeps="move-visit:{visit.visitId}">
				<VisitWhenFields
					dayId={ids.day}
					timeId={ids.time}
					endId={ids.end}
					bind:day
					bind:time
					bind:endTime
					dayError={submission.errorFor(ids.day)}
					timeError={submission.errorFor(ids.time)}
					endError={submission.errorFor(ids.end)}
					{zoneHint}
					dayInWords={whenInWords(day, time, endTime)}
				/>
				<VisitSaveActs
					label={verb}
					anywayLabel={isScheduled ? 'Move anyway' : 'Schedule anyway'}
					{forbidden}
					{overlapWarning}
					isSaving={submission.isSubmitting}
					onCancel={cancel}
				>
					{#if canClear && isScheduled}
						<Button label="Clear the day" variant="link" onClick={() => write(true)} />
					{/if}
				</VisitSaveActs>
			</StackedForm>
		</stack-l>
	{/if}
</Drawer>
