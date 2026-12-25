<script lang="ts">
	import { unreadWords } from '#lib/signalState.svelte.js';
	import type { Snippet } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import { describeNoWindow, type EngagementOnCall } from '#lib/onCall.js';
	import {
		isStartWeekSavable,
		loadBirthOnCallStartEffect,
		onCallStartWords,
		saveBirthOnCallStart,
		type OnCallStart
	} from '#lib/onCallRule.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';

	interface Properties {
		reference: { practiceId: string; engagementId: string };
		onCall: EngagementOnCall;
		timeZone: string;
		now: Date;
		onSaved: () => void | Promise<void>;
		onCancel: () => void;
	}

	let { reference, onCall, timeZone, now, onSaved, onCancel }: Properties = $props();

	type Choice = 'practice' | OnCallStart['startRule'];
	type Days = Pick<EngagementOnCall, 'window' | 'noWindowReason'>;

	const ruleId = 'birth-on-call-start';
	const weekId = 'birth-on-call-start-week';

	const heldChoice = $derived<Choice>(onCall.rule.overridden ? onCall.rule.startRule : 'practice');
	const heldWeek = $derived(heldChoice === 'gestational_week' ? String(onCall.rule.startWeek) : '');
	let choice = $derived(heldChoice);
	let week = $derived(heldWeek);
	let days = $state.raw<Days | 'failed' | undefined>();

	const submission = new FormSubmission();

	const options = $derived<{ value: Choice; label: string; description?: string; conditional?: Snippet }[]>([
		{ value: 'practice', label: "The Practice's rule", description: onCallStartWords(onCall.rule.practice) },
		{ value: 'gestational_week', label: 'A week of pregnancy', conditional: weekField },
		{ value: 'attachment_granted', label: 'The day a Doula took the birth' }
	]);

	const typedStart = (): OnCallStart | undefined => {
		if (choice === 'practice') return undefined;
		return choice === 'gestational_week' ? { startRule: choice, startWeek: Number(week) } : { startRule: choice };
	};

	const daysWords = $derived.by(() => {
		if (days === undefined) return '';
		if (days === 'failed') return unreadWords("We couldn't show the new days.");
		const { window, noWindowReason } = days;
		if (window) return `On call ${formatCalendarDayNear(window.start, timeZone, now)} to ${formatCalendarDayNear(window.end, timeZone, now)}`;
		return noWindowReason ? describeNoWindow(noWindowReason) : '';
	});

	$effect(() => {
		if (choice === heldChoice && week.trim() === heldWeek) {
			days = onCall;
			return;
		}
		days = undefined;
		if (choice === 'gestational_week' && !isStartWeekSavable(week)) return;
		const start = typedStart();
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				days = await loadBirthOnCallStartEffect(apiFetchWithSession, reference, start, controller.signal);
			} catch {
				if (!controller.signal.aborted) days = 'failed';
			}
		}, 300);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			await saveBirthOnCallStart(apiFetchWithSession, reference, typedStart());
			await onSaved();
		}, orThrownErrors({ startRule: ruleId, startWeek: weekId }));
	}
</script>

{#snippet weekField()}
	<LabeledField id={weekId} label="Week of pregnancy" hint="From 20 to 42." error={submission.errorFor(weekId)} width={2}>
		{#snippet children({ id, describedBy, invalid, width })}
			<TextInput {id} {describedBy} {invalid} {width} suffix="weeks" type="text" inputmode="numeric" value={week} onInput={(value) => (week = value)} />
		{/snippet}
	</LabeledField>
{/snippet}

<StackedForm onSubmit={save} {onCancel} keeps="on-call-start:{reference.engagementId}">
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	<RadioGroup
		name={ruleId}
		legend="When on call starts"
		{options}
		value={choice}
		onChange={(value) => (choice = value)}
		error={submission.errorFor(ruleId)}
	/>
	<div role="status" class="days">
		{#if daysWords}<Text text={daysWords} />{/if}
	</div>
	<FormActions>
		<Button type="submit" label="Save start" loading={submission.isSubmitting} />
		<Button label="Cancel" variant="secondary" onClick={onCancel} />
	</FormActions>
</StackedForm>

<style>
	@layer components {
		.days {
			min-block-size: 1lh;
		}
	}
</style>
