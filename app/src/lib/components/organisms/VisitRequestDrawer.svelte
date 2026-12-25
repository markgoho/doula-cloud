<script lang="ts">
	/*
	 * A Client asks for a Visit, or changes the request she has (#3686,
	 * ADR-0079): the next 14 days the BFF sent, a time of day, a note. It is a
	 * request and never a booking, and nothing here shows a Doula's free time.
	 *
	 * Asking needs a signal and queues nothing (ADR-0059, position 4). With
	 * none, the form says so and keeps what was typed: its fields live here,
	 * not in the drawer, and only a saved request or opening it again resets
	 * them.
	 */
	import { tick, untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import type { ReadonlyNonEmpty } from '#lib/nonEmpty.js';
	import {
		PICK_A_DAY,
		RequestMovedOn,
		TIMES_OF_DAY,
		askForVisit,
		changeVisitRequest,
		dayOption,
		stillAskable,
		type TimeOfDay,
		type VisitRequest
	} from '#lib/visitRequest.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import CheckboxGroup, { checkboxFieldId } from '#lib/components/molecules/CheckboxGroup.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';

	interface Properties {
		open: boolean;
		engagementId: string;
		/**
		The waiting request being changed, or none for a first ask.
		*/
		request: VisitRequest | undefined;
		/**
		The Practice's today and the 13 days after, as the BFF sent them.
		*/
		askableDays: ReadonlyNonEmpty<string>;
		/**
		Who picks the day and time: her Doula, or the Practice where none is on her care yet.
		*/
		who: { name: string; firstName: string; isPerson: boolean; picture?: string };
		/**
		Runs once the request is saved and the drawer has closed.
		*/
		onSaved: (request: VisitRequest) => void | Promise<void>;
		/**
		Runs when a person answered the request while this form was open, or care ended: the screen reads it again and says `message`.
		*/
		onMovedOn: (message: string) => void | Promise<void>;
	}

	let { open = $bindable(), engagementId, request, askableDays, who, onSaved, onMovedOn }: Properties = $props();

	const ids = $props.id();
	const dayName = `${ids}-days`;
	const timeName = `${ids}-times`;
	const noteId = `${ids}-note`;

	let days = $state<string[]>([]);
	let times = $state<TimeOfDay[]>([]);
	let note = $state('');
	const submission = new FormSubmission();

	const firstDayId = $derived(checkboxFieldId(dayName, askableDays[0]));
	const fieldIds = $derived({ days: firstDayId, timesOfDay: checkboxFieldId(timeName, 'morning'), note: noteId });
	const dayOptions = $derived(askableDays.map((day) => dayOption(day)));
	const untargeted = $derived(submission.errors.filter((entry) => entry.targetId === undefined));
	const firstTargeted = $derived(submission.errors.find((entry) => entry.targetId !== undefined)?.targetId);

	$effect(() => {
		if (!open) return;
		untrack(() => {
			days = request ? stillAskable(request.days, askableDays) : [];
			times = request ? [...request.timesOfDay] : [];
			note = request?.note ?? '';
			submission.errors = [];
		});
	});

	$effect(() => {
		const target = firstTargeted;
		if (target === undefined) return;
		void tick().then(() => document.querySelector<HTMLElement>(`#${CSS.escape(target)}`)?.focus());
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			if (days.length === 0) return [{ message: PICK_A_DAY, targetId: firstDayId }];
			const input = { days, timesOfDay: times, note: note.trim() };
			let saved: VisitRequest;
			try {
				saved = request
					? await changeVisitRequest(apiFetchWithSession, engagementId, input)
					: await askForVisit(apiFetchWithSession, engagementId, input);
			} catch (error) {
				if (!(error instanceof RequestMovedOn)) throw error;
				open = false;
				await onMovedOn(error.message);
				return;
			}
			open = false;
			await onSaved(saved);
		}, orThrownErrors(fieldIds));
	}
</script>

<Drawer bind:open heading={request ? 'Change the request' : 'Ask for a visit'} initialFocus="first-field">
	{#if open}
		<!-- typed-work:ignore: only the portal draws it, where nothing typed is kept on the device. -->
		<StackedForm onSubmit={save}>
			<span class="who">
				<Avatar personId={who.isPerson ? who.name : undefined} pictureOf={who.picture} size="md" />
				<strong>{who.name}</strong>
			</span>
			<CheckboxGroup
				legend="Which days work?"
				name={dayName}
				options={dayOptions}
				isGrid
				value={days}
				onChange={(chosen) => (days = chosen)}
				error={submission.errorFor(firstDayId)}
			/>
			<CheckboxGroup
				legend="What time of day? (optional)"
				name={timeName}
				options={TIMES_OF_DAY}
				value={times}
				onChange={(chosen) => (times = chosen)}
				error={submission.errorFor(fieldIds.timesOfDay)}
			/>
			<LabeledField id={noteId} label="Note (optional)" error={submission.errorFor(noteId)}>
				{#snippet children({ id, describedBy, invalid })}
					<Textarea {id} {describedBy} {invalid} value={note} onInput={(value) => (note = value)} rows={3} />
				{/snippet}
			</LabeledField>
			<Text text="{who.firstName} picks the day and time." tone="muted" />
			{#each untargeted as entry (entry.message)}
				<Notice variant="error" message={entry.message} isFocusedOnAppear />
			{/each}
			<FormActions>
				<Button type="submit" label={request ? 'Save the request' : 'Ask for a visit'} loading={submission.isSubmitting} />
				<Button label="Cancel" variant="secondary" onClick={() => (open = false)} />
			</FormActions>
		</StackedForm>
	{/if}
</Drawer>

<style>
	@layer components {
		.who {
			display: flex;
			align-items: center;
			gap: var(--space-3);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}
	}
</style>
