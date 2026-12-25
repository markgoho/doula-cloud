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
	import { drawerRows, searchResultWords } from '#lib/listSearch.js';
	import { refusedAs } from '#lib/refusalView.js';
	import {
		assigneeStatus,
		birthAdditionLine,
		doulaOptions,
		loadVisitAssigneesOrNone,
		newVisitAssignee,
		newVisitRefusal,
		type VisitAssignee
	} from '#lib/staff.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ChosenPerson from '#lib/components/molecules/ChosenPerson.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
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
		A Visit of the reader's own would put the reader on the birth.
		*/
		doesCallerJoin: boolean;
		/**
		The Doulas on the birth, where the screen already is that birth. A Client chosen from the list, or a request, brings its own.
		*/
		knownDoulaIds?: readonly string[];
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
		Runs once the Visit is saved and the step has closed; `emailed` names the Staff members told, and `isClientEmailed` says whether the Client was.
		*/
		onAdded: (added: { visitId: string; scheduledAt: string | undefined; staffId: string | undefined; emailed: string[]; isClientEmailed: boolean }) => void | Promise<void>;
	}

	let {
		open = $bindable(),
		practiceId,
		callerStaffId,
		canName,
		doesCallerJoin,
		knownDoulaIds,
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

	const CARE_FAILED = "Your Clients didn't load.";
	const WHO_FAILED = "Who can go didn't load.";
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
	let isPickingDoula = $state(false);
	let doulaNeedle = $state('');
	let isWhoLoading = $state(false);
	let isWhoFailed = $state(false);
	let hasAttempted = $state(false);
	let forbidden = $state('');
	const submission = new FormSubmission();

	const dayInWords = $derived(whenInWords(chosenDay, time, endTime));
	const found = $derived(drawerRows(page ? careChoices(page.items, timeZone, now) : [], page?.hasMore));
	const isSearchDrawn = $derived(found.hasMore || needle.trim() !== '' || pageName !== '');
	const searchResult = $derived(
		page && !isCareFailed ? searchResultWords({ count: found.choices.length, one: 'result', many: 'results', none: 'No Clients in care match', hasMore: found.hasMore }) : ''
	);
	const onBirth = $derived(knownDoulaIds ?? care?.doulaIds ?? []);
	const assignee = $derived(newVisitAssignee(assignees, callerStaffId, onBirth, timeZone));
	const staffId = $derived(staffChoice ?? assignee.standing);
	const isUnchosen = $derived(assignee.isAsked && !staffId);
	const addition = $derived(
		isWhoLoading || isWhoFailed || isUnchosen ? '' : birthAdditionLine(staffId, { onBirth, assignees, callerStaffId, doesCallerJoin })
	);
	const overlap = new OverlapCheck(() => timeZone);
	const plan = $derived([chosenDay, time, endTime, staffId].join(' '));
	const overlapWarning = $derived(overlap.warningFor(plan));
	const staffBlock = $derived(newVisitRefusal(assignees, staffId, hasAttempted));
	const staffError = $derived(staffBlock || submission.errorFor(ids.staff));
	const staffErrorId = `${ids.staff}-error`;
	const doulas = $derived(doulaOptions(assignees!, { callerStaffId }));
	const chosenDoula = $derived(assignees?.find((each) => each.staffId === staffId));
	const doulasFound = $derived(
		drawerRows(doulas.filter((doula) => doula.label.toLowerCase().includes(doulaNeedle.trim().toLowerCase())))
	);
	const isDoulaSearchDrawn = $derived(drawerRows(doulas).hasMore);
	const doulaSearchResult = $derived(
		searchResultWords({ count: doulasFound.choices.length, one: 'result', many: 'results', none: 'No Doulas match', hasMore: doulasFound.hasMore })
	);
	const statusOf = (doula: string) => sentenceCase(assigneeStatus(assignees!.find((each) => each.staffId === doula)!, timeZone));

	$effect(() => {
		if (!open) return;
		untrack(() => {
			reset();
			chosenDay = askedDays ? (askedDays[0] ?? '') : day;
			if (fixedEngagementId) void choose({ engagementId: fixedEngagementId, clientId: request?.clientId ?? '', clientName: request?.clientName ?? '', line: '', doulaIds: request?.doulas.map((doula) => doula.staffId) });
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
		isWhoLoading = false;
		isWhoFailed = false;
		isPickingDoula = false;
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

	async function pickDoula() {
		doulaNeedle = '';
		isPickingDoula = true;
		await tick();
		document.querySelector<HTMLElement>('#add-visit-doulas input, #add-visit-doulas button')?.focus();
	}

	function leaveDoulas(chosenStaffId?: string) {
		if (chosenStaffId) staffChoice = chosenStaffId;
		isPickingDoula = false;
		void focusOn(ids.staff);
	}

	async function choose(choice: CareChoice) {
		care = choice;
		void focusOn(chosenDay ? ids.time : ids.day);
		await readWho(choice);
	}

	let whoCount = 0;
	async function readWho({ engagementId }: CareChoice) {
		const mine = ++whoCount;
		assignees = undefined;
		isWhoFailed = false;
		isWhoLoading = canName;
		if (!canName) return;
		try {
			const roster = await loadVisitAssigneesOrNone(apiFetchWithSession, practiceId, engagementId);
			if (mine !== whoCount) return;
			assignees = roster;
		} catch {
			if (mine === whoCount) isWhoFailed = true;
		}
		if (mine === whoCount) isWhoLoading = false;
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
				// Who can go is unread, so nobody is added unsaid.
				if (isWhoFailed) errors.push({ message: WHO_FAILED });
				if (errors.length > 0) return errors;
				const scheduledAt = chosenDay ? instantOn(chosenDay, time, timeZone) : undefined;
				const scheduledEndAt = endInstantOn(chosenDay, time, endTime, timeZone);
				const sent = staffId || undefined;
				let emailed: string[] = [];
				let isClientEmailed = false;
				let visitId = '';
				try {
					const isSaved = await overlap.save(plan, async (allowOverlap) => {
						({ visitId, notifiedStaffIds: emailed, clientEmailed: isClientEmailed } = await createVisit(
							apiFetchWithSession,
							{ practiceId, engagementId: chosen.engagementId },
							{ scheduledAt, scheduledEndAt, staffId: sent, visitRequestId: request && !isRequestMovedOn ? request.id : undefined, allowOverlap }
						));
					});
					if (!isSaved) return;
				} catch (error) {
					if (!isAlreadyAnswered(error)) throw error;
					isRequestMovedOn = true;
					await onRequestMovedOn?.();
					return [{ message: ALREADY_ANSWERED }];
				}
				open = false;
				await onAdded({ visitId, scheduledAt, staffId: sent, emailed, isClientEmailed });
			},
			refusedAs(assignee.isAsked ? { staffId: ids.staff, scheduledAt: ids.day, scheduledEndAt: ids.end } : { scheduledAt: ids.day, scheduledEndAt: ids.end }, (message) => (forbidden = message))
		);
	}

	function cancel() {
		open = false;
	}
</script>

{#snippet careLead(choice: CareChoice)}
	<Avatar size="md" personId={hasManyDoulas ? undefined : choice.clientId} />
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
				{:else if found.choices.length === 0}
					<EmptyState message={needle.trim() ? 'No Clients in care match' : 'No Clients in care'} />
				{:else}
					<ul class="choices">
						{#each found.choices as choice (choice.engagementId)}
							<li>
								<ListRow name={choice.clientName} status={choice.line} onClick={() => void choose(choice)}>
									{#snippet lead()}
										{@render careLead(choice)}
									{/snippet}
								</ListRow>
							</li>
						{/each}
					</ul>
					{#if found.hasMore}
						<Text text="First {found.choices.length} shown" tone="muted" />
					{/if}
				{/if}
			</stack-l>
		{:else}
			{#if isPickingDoula}
				<stack-l id="add-visit-doulas" space="var(--space-3)">
					{#if isDoulaSearchDrawn}
						<SearchField label="Find a Doula by name" value={doulaNeedle} onInput={(value) => (doulaNeedle = value)} result={doulaSearchResult} />
					{/if}
					{#if doulasFound.choices.length === 0}
						<EmptyState message={doulaNeedle.trim() ? 'No Doulas match' : 'No Doulas'} />
					{:else}
						<ul class="choices" aria-label="Doulas">
							{#each doulasFound.choices as doula (doula.value)}
								<li>
									<ListRow name={doula.label} status={statusOf(doula.value) || undefined} onClick={() => leaveDoulas(doula.value)}>
										{#snippet lead()}
											<Avatar size="md" personId={doula.value} pictureOf={doula.value} />
										{/snippet}
									</ListRow>
								</li>
							{/each}
						</ul>
						{#if doulasFound.hasMore}
							<Text text="First {doulasFound.choices.length} shown" tone="muted" />
						{/if}
					{/if}
					<div><Button label="Back" variant="secondary" onClick={() => leaveDoulas()} /></div>
				</stack-l>
			{/if}
			<div hidden={isPickingDoula}>
				<stack-l space="var(--space-4)">
					{#if !fixedEngagementId || request}
						<ChosenPerson name={care.clientName} line={care.line} personId={care.clientId} changeLabel="Change whose care" onChange={fixedEngagementId ? undefined : change} />
					{/if}
					{#if request?.note}
						<p class="note">{request.note}</p>
					{/if}
					<ErrorSummary errors={submission.errors} />
					<StackedForm onSubmit={save} onCancel={cancel} keeps="add-visit:{care.engagementId}">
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
						{#if isWhoLoading}
							<Skeleton variant="text" lines={1} label="Loading who can go" />
						{:else if isWhoFailed}
							<ReadFailure message={WHO_FAILED} onRetry={() => readWho(care!)} />
						{:else if assignee.isAsked}
							<stack-l space="var(--space-label)">
								{#if staffError}
									<p id={staffErrorId} class="error" role="alert">{staffError}</p>
								{/if}
								{#if chosenDoula}
									<ChosenPerson
										name={chosenDoula.name}
										personId={chosenDoula.staffId}
										pictureOf={chosenDoula.staffId}
										changeLabel="Change Doula"
										changeId={ids.staff}
										changeDescribedBy={staffError ? staffErrorId : undefined}
										onChange={pickDoula}
									/>
								{:else}
									<div><Button id={ids.staff} label="Choose a Doula" variant="secondary" describedBy={staffError ? staffErrorId : undefined} onClick={pickDoula} /></div>
								{/if}
							</stack-l>
						{/if}
						{#if addition}
							<p class="addition" role="status">{addition}</p>
						{/if}
						<VisitSaveActs
							label="Add a Visit"
							anywayLabel="Add anyway"
							{forbidden}
							{overlapWarning}
							isSaving={submission.isSubmitting || isWhoLoading}
							onCancel={cancel}
						/>
					</StackedForm>
				</stack-l>
			</div>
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

		.error {
			margin: 0;
			color: var(--color-error);
			font-size: var(--text-body-sm-size);
		}

		.addition {
			margin: 0;
			color: var(--color-on-surface-variant);
			font-size: var(--text-body-sm-size);
			overflow-wrap: anywhere;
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
