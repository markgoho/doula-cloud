<script lang="ts">
	/*
	 * Adds a Visit from the Schedule (#3631): whose care, then the day, the
	 * time and, where there is a choice, who is going. The write is the
	 * Engagement's own (`createVisit`), so its rules, checks, emails and
	 * Activity entry are the ones the Engagement's Visits use, and who is
	 * asked is `newVisitAssignee`'s answer there too. A Visit's kind is not
	 * asked: the service works it out from the care and the day (ADR-0015).
	 */
	import { tick, untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { loadClients, type ClientListPage } from '#lib/client.js';
	import { createVisit } from '#lib/engagementDetail.js';
	import { ALREADY_ANSWERED, isAlreadyAnswered, type StaffVisitRequest } from '#lib/staffVisitRequest.js';
	import { orList } from '#lib/visitRequest.js';
	import { dayIn } from '#lib/zonedTime.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { heldRead, sharedRead } from '#lib/heldReads.svelte.js';
	import { isSearchShown, searchResultWords } from '#lib/listSearch.js';
	import { refusedAs } from '#lib/refusalView.js';
	import {
		loadVisitAssigneesOrNone,
		newVisitAssignee,
		newVisitRefusal,
		unnameableHint,
		type VisitAssignee
	} from '#lib/staff.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ChosenCare from '#lib/components/molecules/ChosenCare.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import SearchField from '#lib/components/molecules/SearchField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import { careChoices, type CareChoice } from '#lib/careChoice.js';
	import { OverlapCheck } from '#lib/visitOverlap.svelte.js';
	import { endInstantOn, instantOn, optionalWhenErrors, whenErrors, whenInWords } from '#lib/visitWhen.js';
	import VisitSaveActs from '#lib/components/molecules/VisitSaveActs.svelte';
	import VisitWhenFields from '#lib/components/molecules/VisitWhenFields.svelte';

	interface Properties {
		open: boolean;
		practiceId: string;
		callerStaffId: string;
		/**
		An Owner or an Admin, who may name a colleague.
		*/
		canName: boolean;
		/**
		With several Doulas the Doulas carry the hues, so a Client's circle is neutral.
		*/
		hasManyDoulas?: boolean;
		timeZone: string;
		now: Date;
		zoneHint?: string;
		/**
		The day the step opens on, from a day pressed in the month, or `''`.
		*/
		day: string;
		/**
		The piece of care the Visit is for, when the screen already is that care: the step then asks no "whose".
		*/
		knownEngagementId?: string;
		/**
		A Visit may be added with no day yet, as on a piece of care; the Schedule asks for one.
		*/
		isDayOptional?: boolean;
		/**
		The Visit request this Visit answers (#3687): its Client is the care, its note is shown, the days it asked for are the choice, and saving answers it.
		*/
		request?: StaffVisitRequest;
		/**
		Runs when someone else answered the request first, so the screen reads its list again.
		*/
		onRequestMovedOn?: () => void | Promise<void>;
		/**
		Runs once the Visit is saved and the step has closed; `emailed` names who was told.
		*/
		onAdded: (added: { scheduledAt: string | undefined; staffId: string | undefined; emailed: string[] }) => void | Promise<void>;
	}

	let {
		open = $bindable(),
		practiceId,
		callerStaffId,
		canName,
		hasManyDoulas = false,
		timeZone,
		now,
		zoneHint,
		day,
		knownEngagementId,
		isDayOptional = false,
		request,
		onRequestMovedOn,
		onAdded
	}: Properties = $props();

	const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
	const fixedEngagementId = $derived(request?.engagementId ?? knownEngagementId);
	const askedDays = $derived(request ? request.days.filter((asked) => asked >= dayIn(now, timeZone)) : undefined);
	const askedTime = $derived(request && request.timesOfDay.length > 0 ? `${sentenceCase(orList(request.timesOfDay))} asked for` : undefined);
	let isRequestMovedOn = $state(false);

	const CARE_FAILED = 'Your Clients did not load.';
	const SEARCH_SETTLE_MS = 250;
	const ids = { day: 'add-visit-day', time: 'add-visit-time', end: 'add-visit-end', staff: 'add-visit-staff' };
	const careKey = $derived(`schedule-care ${practiceId}`);

	let care = $state<CareChoice>();
	let needle = $state('');
	let page = $state<ClientListPage>();
	let pageName = $state('');
	let isCareFailed = $state(false);
	let chosenDay = $state('');
	let time = $state('');
	let endTime = $state('');
	let staffChoice = $state<string>();
	let assignees = $state<VisitAssignee[] | undefined>();
	let isAssigneesLoading = $state(false);
	let hasAttempted = $state(false);
	let forbidden = $state('');
	const submission = new FormSubmission();

	const dayInWords = $derived(whenInWords(chosenDay, time, endTime));
	const choices = $derived(page ? careChoices(page.items, timeZone, now) : []);
	const isSearchDrawn = $derived(isSearchShown({ count: choices.length, hasNextPage: page?.hasMore, isSearching: needle.trim() !== '' || pageName !== '' }));
	const searchResult = $derived(
		page && !isCareFailed ? searchResultWords({ count: choices.length, one: 'result', many: 'results', none: 'No Clients in care match', hasMore: page.hasMore }) : ''
	);
	const assignee = $derived(newVisitAssignee(assignees, callerStaffId));
	const staffId = $derived(staffChoice ?? assignee.standing);
	const overlap = new OverlapCheck(() => timeZone);
	const plan = $derived([chosenDay, time, endTime, staffId].join(' '));
	const overlapWarning = $derived(overlap.warningFor(plan));
	const staffBlock = $derived(newVisitRefusal(assignees, staffId, hasAttempted));

	$effect(() => {
		if (!open) return;
		untrack(() => {
			reset();
			chosenDay = askedDays ? (askedDays[0] ?? '') : day;
			if (fixedEngagementId) void choose({ engagementId: fixedEngagementId, clientName: request?.clientName ?? '', line: '' });
			else void readCare('');
		});
	});

	function reset() {
		care = undefined;
		needle = '';
		pageName = '';
		time = '';
		endTime = '';
		overlap.reset();
		staffChoice = undefined;
		assignees = undefined;
		hasAttempted = false;
		forbidden = '';
		isRequestMovedOn = false;
		submission.errors = [];
	}

	let readCount = 0;
	async function readCare(name: string) {
		const mine = ++readCount;
		isCareFailed = false;
		const read = () => loadClients(apiFetchWithSession, practiceId, { name, live: true });
		const held = name ? undefined : heldRead<ClientListPage>(careKey)?.value;
		if (held) {
			page = held;
			pageName = '';
		}
		try {
			const landed = await (name ? read() : sharedRead(careKey, read));
			if (mine !== readCount) return;
			page = landed;
			pageName = name;
		} catch {
			if (mine === readCount) isCareFailed = true;
		}
	}

	let settle: ReturnType<typeof setTimeout> | undefined;
	function search(value: string) {
		needle = value;
		clearTimeout(settle);
		settle = setTimeout(() => void readCare(value.trim()), SEARCH_SETTLE_MS);
	}

	function stopSearch() {
		clearTimeout(settle);
	}

	$effect(() => stopSearch);

	async function focusOn(id: string) {
		await tick();
		document.querySelector<HTMLElement>(`#${CSS.escape(id)}`)?.focus();
	}

	async function change() {
		care = undefined;
		await tick();
		document.querySelector<HTMLElement>('#add-visit-care input, #add-visit-care button')?.focus();
	}

	async function choose(choice: CareChoice) {
		care = choice;
		staffChoice = undefined;
		assignees = undefined;
		void focusOn(chosenDay ? ids.time : ids.day);
		if (!canName) return;
		isAssigneesLoading = true;
		try {
			assignees = await loadVisitAssigneesOrNone(apiFetchWithSession, practiceId, choice.engagementId);
		} catch {
			assignees = undefined;
		} finally {
			isAssigneesLoading = false;
		}
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		hasAttempted = true;
		const chosen = care!;
		forbidden = '';
		await submission.run(
			async () => {
				const missing = (isDayOptional && !endTime ? optionalWhenErrors : whenErrors)(chosenDay, time, ids);
				const block = newVisitRefusal(assignees, staffId, true);
				const errors = block ? [...missing, { message: block, targetId: ids.staff }] : missing;
				if (errors.length > 0) return errors;
				const scheduledAt = chosenDay ? instantOn(chosenDay, time, timeZone) : undefined;
				const scheduledEndAt = endInstantOn(chosenDay, time, endTime, timeZone);
				const sent = staffId || undefined;
				let emailed: string[] = [];
				try {
					const isSaved = await overlap.save(plan, async (allowOverlap) => {
						emailed = await createVisit(
							apiFetchWithSession,
							{ practiceId, engagementId: chosen.engagementId },
							{ scheduledAt, scheduledEndAt, staffId: sent, visitRequestId: request && !isRequestMovedOn ? request.id : undefined, allowOverlap }
						);
					});
					if (!isSaved) return;
				} catch (error) {
					if (!isAlreadyAnswered(error)) throw error;
					isRequestMovedOn = true;
					await onRequestMovedOn?.();
					return [{ message: ALREADY_ANSWERED }];
				}
				open = false;
				await onAdded({ scheduledAt, staffId: sent, emailed });
			},
			refusedAs(assignee.isAsked ? { staffId: ids.staff, scheduledAt: ids.day, scheduledEndAt: ids.end } : { scheduledAt: ids.day, scheduledEndAt: ids.end }, (message) => (forbidden = message))
		);
	}
</script>

{#snippet careLead(choice: CareChoice)}
	<Avatar size="md" personId={hasManyDoulas ? undefined : choice.engagementId} />
{/snippet}

<Drawer bind:open heading="Add a Visit" description={care || request ? undefined : dayInWords} initialFocus="first-field">
	{#if open}
		{#if !care}
			<stack-l id="add-visit-care" space="var(--space-4)">
				{#if isSearchDrawn}
					<SearchField label="Find a Client by name" value={needle} onInput={search} result={searchResult} />
				{/if}
				{#if isCareFailed}
					<ReadFailure message={CARE_FAILED} onRetry={() => readCare(needle.trim())} />
				{:else if !page}
					<Skeleton variant="entry" lines={4} label="Loading your Clients" />
				{:else if choices.length === 0}
					<EmptyState message={needle.trim() ? 'No Clients in care match' : 'No Clients in care'} />
				{:else}
					<ul class="choices">
						{#each choices as choice (choice.engagementId)}
							<li>
								<ListRow name={choice.clientName} status={choice.line} onClick={() => void choose(choice)}>
									{#snippet lead()}
										{@render careLead(choice)}
									{/snippet}
								</ListRow>
							</li>
						{/each}
					</ul>
					{#if page.hasMore}
						<Text text="First {choices.length} shown" tone="muted" />
					{/if}
				{/if}
			</stack-l>
		{:else}
			<stack-l space="var(--space-5)">
				{#if !fixedEngagementId || request}
					<ChosenCare {care} onChange={fixedEngagementId ? undefined : change} />
				{/if}
				{#if request?.note}
					<p class="note">{request.note}</p>
				{/if}
				<ErrorSummary errors={submission.errors} />
				<StackedForm onSubmit={save}>
					<VisitWhenFields
						dayId={ids.day}
						timeId={ids.time}
						endId={ids.end}
						bind:day={chosenDay}
						bind:time
						bind:endTime
						dayError={submission.errorFor(ids.day)}
						timeError={submission.errorFor(ids.time)}
						endError={submission.errorFor(ids.end)}
						{zoneHint}
						isOptional={isDayOptional}
						{askedDays}
						{askedTime}
						{dayInWords}
					/>
					{#if isAssigneesLoading}
						<Skeleton variant="text" lines={1} label="Loading who can go" />
					{:else if assignee.isAsked}
						<LabeledField id={ids.staff} label="Doula" hint={unnameableHint(assignees!, assignee.options)} error={staffBlock || submission.errorFor(ids.staff)}>
							{#snippet children({ id, describedBy, invalid })}
								<Select
									{id}
									{describedBy}
									{invalid}
									options={assignee.options}
									placeholder="Choose a Doula"
									value={staffId}
									onChange={(value) => (staffChoice = value)}
								/>
							{/snippet}
						</LabeledField>
					{/if}
					<VisitSaveActs
						label="Add Visit"
						anywayLabel="Add anyway"
						{forbidden}
						{overlapWarning}
						isSaving={submission.isSubmitting}
						onCancel={() => (open = false)}
					/>
				</StackedForm>
			</stack-l>
		{/if}
	{/if}
</Drawer>

<style>
	@layer components {
		.choices {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.note {
			margin: 0;
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
			overflow-wrap: anywhere;
			white-space: pre-wrap;
		}
	}
</style>
