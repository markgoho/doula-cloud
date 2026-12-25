<script lang="ts">
	/*
	 * Replies to a Visit request with a Message, and can close the request in
	 * the same write (#3687, ADR-0079). If someone answered first, nothing was
	 * sent: the drawer says so, keeps what was typed, and offers the reply as a
	 * plain Message.
	 */
	import { untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { sendMessage } from '#lib/engagementDetail.js';
	import { isUnsentId } from '#lib/unsentWrites.svelte.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import { ALREADY_ANSWERED, isAlreadyAnswered, type StaffVisitRequest } from '#lib/staffVisitRequest.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';

	interface Properties {
		open: boolean;
		practiceId: string;
		request: StaffVisitRequest | undefined;
		/**
		Runs once the Message is sent and the drawer has closed; `closed` says whether the request was closed with it.
		*/
		onSent: (sent: { message: unknown; closed: boolean; isKept: boolean }) => void | Promise<void>;
		/**
		Runs when someone else answered the request first, so the screen reads the list again.
		*/
		onMovedOn: () => void | Promise<void>;
	}

	let { open = $bindable(), practiceId, request, onSent, onMovedOn }: Properties = $props();

	const ids = $props.id();
	const bodyId = `${ids}-body`;
	const closeName = `${ids}-close`;

	let body = $state('');
	let isClosing = $state(false);
	let isMovedOn = $state(false);
	const submission = new FormSubmission();

	$effect(() => {
		if (!open) return;
		untrack(() => {
			body = '';
			isClosing = false;
			isMovedOn = false;
			submission.errors = [];
		});
	});

	async function send(event: SubmitEvent) {
		event.preventDefault();
		const asked = request!;
		await submission.run(async () => {
			const isClosingRequest = isClosing && !isMovedOn;
			let message: Awaited<ReturnType<typeof sendMessage>>;
			try {
				message = await sendMessage(
					apiFetchWithSession,
					{ practiceId, engagementId: asked.engagementId },
					body,
					undefined,
					isClosingRequest ? asked.id : undefined
				);
			} catch (error) {
				if (!isAlreadyAnswered(error)) throw error;
				isMovedOn = true;
				await onMovedOn();
				return;
			}
			open = false;
			await onSent({ message, closed: isClosingRequest, isKept: isUnsentId(message.messageId) });
		}, orThrownErrors({ body: bodyId }));
	}

	function cancel() {
		open = false;
	}
</script>

<Drawer bind:open heading={request ? `Reply to ${request.clientName}` : 'Reply'} initialFocus="first-field">
	{#if open && request}
		<StackedForm onSubmit={send} onCancel={cancel} keeps="reply-request:{request.id}">
			<LabeledField id={bodyId} label="Message" error={submission.errorFor(bodyId)}>
				{#snippet children({ id, describedBy, invalid })}
					<Textarea {id} {describedBy} {invalid} value={body} onInput={(value) => (body = value)} rows={4} />
				{/snippet}
			</LabeledField>
			{#if isMovedOn}
				<Notice variant="status" message={ALREADY_ANSWERED} isFocusedOnAppear />
			{:else}
				<CheckboxGroup
					name={closeName}
					options={[{ value: 'close', label: 'Close the request' }]}
					value={isClosing ? ['close'] : []}
					onChange={(chosen) => (isClosing = chosen.includes('close'))}
				/>
			{/if}
			<FormActions>
				<Button type="submit" label={isMovedOn ? 'Send as a Message' : 'Send the reply'} loading={submission.isSubmitting} />
				<Button label="Cancel" variant="secondary" onClick={cancel} />
			</FormActions>
		</StackedForm>
	{/if}
</Drawer>
