<script lang="ts">
	/*
	 * The Client shares their care with one other person (#4243, ADR-0083):
	 * invites, chooses whether that person sees Messages, and removes them.
	 * What the person will see, and that the Practice reads the name, is on
	 * screen before anything is sent.
	 */
	import { onMount, tick } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatInstant } from '#lib/dates.js';
	import { RefusalError, SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import {
		SHARED_STATUS,
		SHARE_CARE_HEADING,
		firstNameOf,
		inviteToCare,
		loadSharedWith,
		shareMessages,
		stopSharing,
		type SharedWith
	} from '#lib/sharedCare.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';

	const LOAD_FAILURE = 'Failed to load who sees your care';
	const MESSAGES_LABEL = 'Can read all messages and send new ones';
	const STATUS_LABEL = 'Status';
	const fieldIds = { name: 'share-name', email: 'share-email' };
	const messagesId = 'share-messages';

	const engagementId = $derived(page.params.engagementId!);
	const shared = new PageRead<{ person?: SharedWith }>();
	const person = $derived(shared.value?.person);
	const firstName = $derived(person ? firstNameOf(person.name) : '');

	let name = $state('');
	let email = $state('');
	let isIncludingMessages = $state(false);
	let isInvitingAgain = $state(false);
	const submission = new FormSubmission();
	const isAsking = $derived(!person || isInvitingAgain);

	let said = $state<{ text: string; isFocused: boolean } | undefined>();
	let actError = $state('');
	let isRemoving = $state(false);
	let removeError = $state('');
	let isSavingMessages = $state(false);
	let seesMessages = $derived(person?.seesMessages ?? false);

	const read = async () => ({ person: await loadSharedWith(apiFetchWithSession, engagementId) });

	onMount(() => shared.load(read, LOAD_FAILURE));

	const whoSees = $derived<SummaryListRow[]>([
		{
			label: 'This person can see',
			value: page.data.offersBirthPlan ? 'Your visits, your doula and your birth plan' : 'Your visits and your doula'
		},
		{ label: 'Only you can see', value: 'Your contract, your invoices and your payments' },
		{ label: 'Your doula can see', value: 'The name of this person' }
	]);

	const when = (instant: string) => formatInstant(instant, page.data.practiceTimezone);

	function rowsFor(each: SharedWith): SummaryListRow[] {
		const rows: SummaryListRow[] = [
			{ label: 'Name', value: each.name },
			{ label: 'Email', value: each.email },
			{ label: STATUS_LABEL, value: SHARED_STATUS[each.state].label }
		];
		if (each.acceptedAt) rows.push({ label: 'Joined', value: when(each.acceptedAt) });
		else {
			rows.push({ label: 'Invited', value: when(each.invitedAt) });
			if (each.expiresAt) rows.push({ label: each.state === 'expired' ? 'Expired' : 'Expires', value: when(each.expiresAt) });
		}
		return rows;
	}

	function focusOn(id: string) {
		document.querySelector<HTMLElement>(`#${id}`)?.focus();
	}

	async function inviteAgain(each: SharedWith) {
		({ name, email, seesMessages: isIncludingMessages } = each);
		submission.errors = [];
		said = undefined;
		isInvitingAgain = true;
		await tick();
		focusOn(fieldIds.name);
	}

	let hasCanceled = $state(false);

	function cancelInvitingAgain() {
		submission.errors = [];
		isInvitingAgain = false;
		hasCanceled = true;
	}

	/*
	 * A refusal that names no field means the answer on screen is out of
	 * date: the person accepted, or was removed on another device.
	 */
	async function rereadAfter(cause: unknown) {
		if (cause instanceof RefusalError && !cause.details) await shared.refresh(read, LOAD_FAILURE);
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		said = undefined;
		actError = '';
		await submission.run(async () => {
			try {
				shared.set({ person: await inviteToCare(apiFetchWithSession, engagementId, { name, email, seesMessages: isIncludingMessages }) });
			} catch (error_) {
				await rereadAfter(error_);
				throw error_;
			}
			isInvitingAgain = false;
			said = { text: `Invite sent to ${email.trim()}`, isFocused: true };
			name = '';
			email = '';
			isIncludingMessages = false;
		}, orThrownErrors(fieldIds));
	}

	async function handleMessages(isShared: boolean) {
		said = undefined;
		actError = '';
		isSavingMessages = true;
		seesMessages = isShared;
		try {
			shared.set({ person: await shareMessages(apiFetchWithSession, engagementId, isShared) });
			said = { text: isShared ? `Messages shared with ${firstName}` : `Messages no longer shared with ${firstName}`, isFocused: false };
		} catch (error_) {
			seesMessages = !isShared;
			await rereadAfter(error_);
			actError = error_ instanceof Error ? error_.message : SERVICE_PROBLEM;
		} finally {
			isSavingMessages = false;
			// A switch turned off while it saves has dropped the focus.
			await tick();
			focusOn(messagesId);
		}
	}

	async function handleRemove() {
		removeError = '';
		said = undefined;
		actError = '';
		const removed = person!.name;
		try {
			await stopSharing(apiFetchWithSession, engagementId);
		} catch (error_) {
			removeError = error_ instanceof Error ? error_.message : SERVICE_PROBLEM;
			throw error_;
		}
		shared.set({});
		isInvitingAgain = false;
		said = { text: `${removed} removed`, isFocused: true };
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet notices()}
	{#if said}
		<Notice variant="status" message={said.text} isFocusedOnAppear={said.isFocused} />
	{/if}
	{#if actError}
		<Notice variant="error" message={actError} />
	{/if}
	{#if shared.refreshError}
		<Notice variant="error" message={shared.refreshError} />
	{/if}
{/snippet}

{#snippet whatIsShared()}
	<SummaryList isBordered rows={whoSees} />
{/snippet}

{#snippet fields()}
	<LabeledField id={fieldIds.name} label="Name" error={submission.errorFor(fieldIds.name)}>
		{#snippet children(control)}
			<TextInput {...control} value={name} onInput={(value) => (name = value)} autocomplete="off" required />
		{/snippet}
	</LabeledField>
	<LabeledField id={fieldIds.email} label="Email address" error={submission.errorFor(fieldIds.email)}>
		{#snippet children(control)}
			<TextInput {...control} type="email" value={email} onInput={(value) => (email = value)} autocomplete="off" required />
		{/snippet}
	</LabeledField>
	<LabeledField label={MESSAGES_LABEL} orientation="inline">
		{#snippet children(control)}
			<Checkbox {...control} checked={isIncludingMessages} onChange={(value) => (isIncludingMessages = value)} />
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet sharedWith()}
	{#if person}
		<SummaryList isBordered rows={rowsFor(person)}>
			{#snippet value(row)}
				{#if row.label === STATUS_LABEL}
					<Badge label={row.value} variant={SHARED_STATUS[person.state].variant} />
				{:else}
					<span class="value">{row.value}</span>
				{/if}
			{/snippet}
		</SummaryList>
		{#if person.undelivered}
			<Notice variant="error" message="The invite email did not arrive. Check the address and send a new invite." />
		{/if}
		<LabeledField id={messagesId} label={MESSAGES_LABEL} orientation="inline">
			{#snippet children(control)}
				<Checkbox {...control} variant="toggle" checked={seesMessages} onChange={handleMessages} disabled={isSavingMessages} />
			{/snippet}
		</LabeledField>
	{/if}
{/snippet}

{#snippet actions()}
	{#if isAsking}
		<Button type="submit" label="Send invite" loading={submission.isSubmitting} />
		{#if isInvitingAgain}
			<Button label="Cancel" variant="text" onClick={cancelInvitingAgain} />
		{/if}
	{:else if person}
		{#if person.state !== 'accepted'}
			<Button label="Send a new invite" variant="secondary" focusOnAppearing={hasCanceled} onClick={() => inviteAgain(person)} />
		{/if}
		<Button label="Remove {firstName}" variant="destructive" onClick={() => (isRemoving = true)} />
	{/if}
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template, which stacks its own fieldsets. -->
<form onsubmit={handleSubmit} novalidate>
	<FormPage
		title={SHARE_CARE_HEADING}
		serviceName={page.data.practiceName}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
		fieldsets={isAsking
			? [{ content: notices }, { content: whatIsShared }, { content: fields }]
			: [{ content: notices }, { content: sharedWith }]}
		{actions}
		read={shared.frame('Loading who sees your care')}
	/>
</form>

{#if person}
	<ConfirmDialog
		bind:open={isRemoving}
		title="Remove {firstName}"
		consequence={person.state === 'accepted' ? `${firstName} can no longer see your care.` : 'The invite stops working.'}
		confirmLabel="Remove {firstName}"
		error={removeError}
		onConfirm={handleRemove}
	/>
{/if}

<style>
	@layer components {
		.value {
			overflow-wrap: anywhere;
		}
	}
</style>
