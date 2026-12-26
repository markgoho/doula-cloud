<script lang="ts">
	import { keepsAnswers } from '#lib/components/keepsTyped.svelte.js';
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { page } from '#lib/appState.svelte.js';
	import type { OncallEngagementOnCall } from '#lib/bff.generated.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import { describeNoWindow, loadEngagementOnCall } from '#lib/onCall.js';
	import { spanWords } from '#lib/onCallBar.js';
	import {
		alternate,
		changedDays,
		dayCount,
		draftOf,
		fillErrors,
		fillIds,
		keepStretch,
		listWords,
		nobodyDays,
		saveOnCallDays,
		stretchDraft,
		type DoulaDraft,
		type StretchDraft,
		type Turns
	} from '#lib/onCallDays.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { onCallClockOf, onCallDayOf } from '#lib/onCallClock.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import DoulaDays from './DoulaDays.svelte';
	import StretchForm from './StretchForm.svelte';
	import type { PracticeSession } from '../../../+layout.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const TITLE = 'Change days';

	const read = new PageRead<OncallEngagementOnCall>();
	const submission = new FormSubmission();
	const filling = new FormSubmission();

	const reference = $derived({ practiceId: page.params.practiceId!, engagementId: page.params.engagementId! });
	const session = $derived((page.data as { session: PracticeSession }).session);
	const canChange = $derived(isOwnerOrAdmin(session));
	const backHref = $derived(`${resolve('/practices/[practiceId]/engagements/[engagementId]', reference)}#on-call`);
	const today = $derived(onCallDayOf(new Date(), onCallClockOf(session)));

	let doulas = $state<DoulaDraft[]>([]);
	let first = $state('');
	let chosenSecond = $state('');
	let turns = $state<Turns | undefined>();
	let from = $state('');
	let filled = $state('');
	let editing = $state<{ staffId: string; stretch: StretchDraft; isNew: boolean }>();

	const window = $derived(read.value?.window);
	const isPair = $derived(doulas.length === 2);
	const second = $derived(isPair ? doulas.find((doula) => doula.staffId !== first)!.staffId : chosenSecond);
	const options = $derived(doulas.map(({ staffId, name }) => ({ value: staffId, label: name })));
	const nobody = $derived(nobodyDays(window!, doulas, today));
	const edited = $derived(doulas.find((doula) => doula.staffId === editing?.staffId));

	onMount(() => {
		if (!canChange) return;
		void read.load(async () => {
			const onCall = await loadEngagementOnCall(apiFetchWithSession, reference.practiceId, reference.engagementId);
			doulas = onCall.doulas.map((doula) => draftOf(doula));
			if (onCall.window) {
				const { start, end } = onCall.window;
				from = today > start && today <= end ? today : start;
			}
			return onCall;
		}, "We couldn't load who is on call.");
	});

	// Only for the Doulas who are still on this birth.
	keepsAnswers('on-call-days', () => (read.value ? { doulas, first, chosenSecond, turns, from } : undefined), (kept) => {
		({ first, chosenSecond, turns, from } = kept);
		doulas = doulas.map((doula) => kept.doulas.find(({ staffId }) => staffId === doula.staffId) ?? doula);
	});

	const blocked = $derived.by(() => {
		if (!read.value) return '';
		if (!window) return describeNoWindow(read.value.noWindowReason!);
		return doulas.length === 0 ? 'No Doula on this birth.' : '';
	});

	async function focusIn(id: string) {
		await tick();
		document.querySelector<HTMLElement>(`#${CSS.escape(id)} button`)?.focus();
	}

	async function fill(event: SubmitEvent) {
		event.preventDefault();
		filled = '';
		await filling.run(async () => {
			const answers = { first, second, turns, from };
			const errors = fillErrors(answers, window!);
			const targets = { ...fillIds, turns: radioFieldId(fillIds.turns, 'days') };
			const listed = (['first', 'second', 'turns', 'from'] as const).flatMap((key) => {
				const message = errors[key];
				return message ? [{ message, targetId: targets[key] }] : [];
			});
			if (!turns || listed.length > 0) return listed;
			doulas = alternate($state.snapshot(doulas), { ...answers, turns }, window!);
			filled = `${dayCount([{ start: from, end: window!.end }])} days filled in, not saved`;
		}, orThrownMessage);
	}

	function open(staffId: string, stretch?: StretchDraft) {
		filled = '';
		editing = { staffId, stretch: stretch ?? stretchDraft(), isNew: !stretch };
	}

	async function keep(stretch: StretchDraft) {
		keepStretch(edited!, stretch);
		editing = undefined;
		await focusIn(`stretch-${stretch.id}`);
	}

	async function remove() {
		const doula = edited!;
		const { id } = editing!.stretch;
		doula.stretches = doula.stretches.filter((each) => each.id !== id);
		editing = undefined;
		await focusIn(`add-days-${doula.staffId}`);
	}

	async function save() {
		await submission.run(async () => {
			const changed = changedDays(doulas, read.value!.doulas);
			if (changed.length > 0) await saveOnCallDays(apiFetchWithSession, reference, changed);
			await gotoWithOutcome(backHref, changed.length > 0 ? 'On-call days saved.' : 'No days changed.');
		}, orThrownMessage);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet notAllowed()}
	<Notice variant="info" message="Only a Practice Owner or Admin can change on-call days." />
{/snippet}

{#snippet blockedNotice()}
	<Notice variant="info" message={blocked} />
{/snippet}

{#snippet summary()}
	<RecordFacts
		facts={[
			{ label: 'On call', value: spanWords(window!.start, window!.end) },
			{ label: 'Nobody on call', value: listWords(nobody) || 'No days', tone: nobody.length > 0 ? 'attention' : undefined }
		]}
	/>
{/snippet}

{#snippet fillIn()}
	<!-- typed-work:ignore: `keepsAnswers` keeps these with the days they fill in. -->
	<StackedForm onSubmit={fill}>
		<Heading level={2} text="Alternate two Doulas" />
		{#if filling.errors.length > 0}
			<ErrorSummary errors={filling.errors} />
		{/if}
		<LabeledField id={fillIds.first} label="On call first" error={filling.errorFor(fillIds.first)}>
			{#snippet children({ id, describedBy, invalid })}
				<Select {id} {describedBy} {invalid} {options} placeholder="Choose a Doula" bind:value={first} required />
			{/snippet}
		</LabeledField>
		{#if !isPair}
			<LabeledField id={fillIds.second} label="On call next" error={filling.errorFor(fillIds.second)}>
				{#snippet children({ id, describedBy, invalid })}
					<Select {id} {describedBy} {invalid} {options} placeholder="Choose a Doula" bind:value={chosenSecond} required />
				{/snippet}
			</LabeledField>
		{/if}
		<RadioGroup
			legend="Take turns"
			name={fillIds.turns}
			options={[
				{ value: 'days', label: 'Every other night' },
				{ value: 'weeks', label: 'Every other week' }
			]}
			value={turns}
			onChange={(value) => (turns = value)}
			error={filling.errorFor(radioFieldId(fillIds.turns, 'days'))}
		/>
		<LabeledField id={fillIds.from} label="Starting" error={filling.errorFor(fillIds.from)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={from} onInput={(value) => (from = value)} required />
			{/snippet}
		</LabeledField>
		<FormActions><Button type="submit" label="Fill in days" variant="secondary" /></FormActions>
		{#if filled}
			<Notice variant="status" message={filled} />
		{/if}
	</StackedForm>
{/snippet}

{#snippet days()}
	{#each doulas as doula (doula.staffId)}
		<DoulaDays {doula} window={window!} onChange={(stretch) => open(doula.staffId, stretch)} onAdd={() => open(doula.staffId)} />
	{/each}
{/snippet}

{#snippet actions()}
	<Button label="Save days" onClick={save} loading={submission.isSubmitting} />
{/snippet}

{#if !canChange}
	<FormPage title={TITLE} {backHref} backLabel={data.clientName} fieldsets={[{ content: notAllowed }]} />
{:else if blocked}
	<FormPage title={TITLE} {backHref} backLabel={data.clientName} fieldsets={[{ content: blockedNotice }]} />
{:else}
	<FormPage
		title={TITLE}
		cancelHref={backHref}
		backLabel={data.clientName}
		read={read.frame('Loading who is on call')}
		fieldsets={[{ content: summary }, ...(doulas.length > 1 ? [{ content: fillIn }] : []), { content: days }]}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
		{actions}
	/>
	<Drawer
		bind:open={() => editing !== undefined, () => (editing = undefined)}
		heading={editing?.isNew ? 'Add days' : 'Change days'}
		description={edited?.name}
		initialFocus="first-field"
	>
		{#if editing && edited}
			{#key editing.stretch.id}
				<StretchForm stretch={editing.stretch} others={edited.stretches} onDone={keep} onRemove={editing.isNew ? undefined : remove} />
			{/key}
		{/if}
	</Drawer>
{/if}
