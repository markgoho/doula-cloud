<script module lang="ts">
	export interface Message {
		messageId: string;
		senderType: 'staff' | 'client';
		senderId: string;
		senderName: string;
		body: string;
		attachmentFilename?: string;
		attachmentContentType?: string;
		createdAt: string;
	}
</script>

<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { formatMessageDay, scheduledVisitParts } from '../../dates.js';
	import { CONNECTION_PROBLEM, type FormError } from '../../formErrors.js';
	import { FormSubmission, orThrownErrors } from '../../formSubmission.svelte.js';
	import {
		ATTACHMENT_ACCEPT,
		ATTACHMENT_HINT,
		attachmentError,
		MESSAGE_OR_FILE
	} from '../../messageAttachment.js';
	import { dayIn } from '../../zonedTime.js';
	import Button from '../atoms/Button.svelte';
	import Icon from '../atoms/Icon.svelte';
	import Notice from '../atoms/Notice.svelte';
	import Text from '../atoms/Text.svelte';
	import Textarea from '../atoms/Textarea.svelte';
	import EmptyState from '../molecules/EmptyState.svelte';
	import ErrorSummary from '../molecules/ErrorSummary.svelte';

	interface Properties {
		messages: Message[];
		/**
		 * The Practice's zone, which reads every message's sent day and time.
		 */
		timeZone: string;
		/**
		 * A failure to load or download, shown above the thread. A refused
		 * send is the reply row's own.
		 */
		error: string;
		hasMore: boolean;
		isLoadingOlder: boolean;
		/**
		 * Shows earlier Messages. Focus goes to the first Message it adds, so
		 * a keyboard or screen-reader reader carries on from there.
		 */
		onLoadOlder: () => void | Promise<void>;
		/**
		 * Sends one Message. It throws on a refusal -- a `RefusalError`
		 * carrying the BFF's `details` puts each refusal against the control
		 * it names (`body`, `attachment`). It resolves once the Message is
		 * in `messages`.
		 */
		onSend: (body: string, attachment: File | undefined) => Promise<void>;
		onDownloadAttachment: (messageId: string, filename: string) => void;
		attachmentPreviewURLs: Record<string, string>;
		/**
		 * The side the reader writes on: its Messages sit at the right,
		 * outlined, and the other side's at the left (#3031). On the Staff
		 * record it is `staff`, every Staff member's side; in the portal it
		 * is `client`.
		 */
		ownSide: Message['senderType'];
		/**
		 * Who is reading the thread (#2023). A message from that side reads
		 * "You" in place of the sender's name; every other message reads its
		 * sender's name alone, never a role. Left out where the reader is
		 * one of several people on the same side, such as a Staff member
		 * among a Practice's Staff, so every message keeps its name.
		 */
		readerSenderType?: Message['senderType'];
		/**
		 * The label on the control that shows earlier Messages. The portal
		 * keeps "Load older messages"; the record says "Show earlier Messages".
		 */
		earlierLabel?: string;
		/**
		 * The reply field's accessible name and placeholder: "Message Camille"
		 * where the thread is with one Client (#3031).
		 */
		replyLabel?: string;
		/**
		 * Why no message can be sent here, said in place of the reply row
		 * (#2004): on the Staff side, a Client with no portal account cannot
		 * read one. Set, no reply row is offered at all.
		 */
		cannotSendReason?: string;
		/**
		 * What the status says once a Message is away (#2210): that it
		 * was sent, and what happens next for this reader. The portal's
		 * thread names the Practice and says a message is not for
		 * anything urgent (ADR-0002); left out, it says "Message sent.".
		 * Said only after the server has stored the Message, so it is
		 * never shown for a send that did not reach it (ADR-0059: the
		 * portal queues nothing).
		 */
		sentConfirmation?: string;
		/**
		 * What the thread says when it holds no Message. The Staff record passes
		 * GLOSSARY's capital ('No Messages yet.'); the portal keeps its own.
		 */
		emptyMessage?: string;
		/**
		 * A count a caller raises to ask for the reply field (#2755): each
		 * rise puts focus in it, as the Engagement record's "Message the
		 * Client" does.
		 */
		composeRequest?: number;
		/**
		 * Scrolls the newest Message into view when the thread first has one.
		 * Off where several threads share one page, as the style guide has.
		 */
		landsOnNewest?: boolean;
	}

	let {
		messages,
		timeZone,
		error,
		hasMore,
		isLoadingOlder,
		onLoadOlder,
		onSend,
		onDownloadAttachment,
		attachmentPreviewURLs,
		ownSide,
		readerSenderType,
		earlierLabel = 'Load older messages',
		replyLabel = 'Message',
		cannotSendReason,
		sentConfirmation = 'Message sent.',
		emptyMessage = 'No messages yet.',
		composeRequest = 0,
		landsOnNewest = true
	}: Properties = $props();

	// The day names each separator; a run is one sender's Messages in a row
	// on one day, and its name is said once (a screen reader still hears it).
	const entries = $derived(
		messages.map((message, index) => {
			const previous = messages[index - 1];
			const isNewDay =
				!previous || dayIn(new Date(previous.createdAt), timeZone) !== dayIn(new Date(message.createdAt), timeZone);
			return {
				message,
				day: isNewDay ? formatMessageDay(message.createdAt, timeZone) : undefined,
				isRunStart: isNewDay || previous.senderId !== message.senderId
			};
		})
	);

	let list = $state<HTMLUListElement>();
	let root = $state<HTMLElement>();
	let form = $state<HTMLFormElement>();

	// The reply row docks at the bottom of the screen while the thread is in
	// view, so the newest Message is scrolled to clear it (#3031).
	function landOnNewest() {
		clearDock();
		list?.lastElementChild?.scrollIntoView({ block: 'end' });
	}

	// What the docked row covers, so a Message or control scrolled to is
	// brought out from under it however tall the row has grown.
	function clearDock() {
		if (form) root?.style.setProperty('--reply-row-block-size', `${Math.ceil(form.getBoundingClientRect().height)}px`);
	}

	function observeDock(element: HTMLElement) {
		const observer = new ResizeObserver(clearDock);
		observer.observe(element);
		return () => observer.disconnect();
	}

	function replyField(): HTMLTextAreaElement | undefined {
		return form?.querySelector('textarea') ?? undefined;
	}

	let hasLanded = false;
	$effect(() => {
		if (!landsOnNewest || hasLanded) return;
		hasLanded = true;
		if (untrack(() => messages.length) > 0) void tick().then(landOnNewest);
	});

	let handledRequest = untrack(() => composeRequest);
	$effect(() => {
		if (composeRequest === handledRequest) return;
		handledRequest = composeRequest;
		void tick().then(() => {
			landOnNewest();
			replyField()?.focus({ preventScroll: messages.length > 0 });
		});
	});

	async function showEarlier() {
		const firstBefore = messages[0]?.messageId;
		await onLoadOlder();
		await tick();
		if (messages[0]?.messageId !== firstBefore) list?.querySelector<HTMLElement>('li.message')?.focus();
	}

	// The style guide mounts this organism several times on one page, so
	// the ids the error summary links to are scoped to this instance.
	const uid = $props.id();
	const fieldIds = { body: `${uid}-body`, attachment: `${uid}-attachment` };
	const hintId = `${uid}-attachment-hint`;
	const errorIds = { body: `${uid}-body-error`, attachment: `${uid}-attachment-error` };

	let body = $state('');
	let attachment = $state<File | undefined>();
	let sentMessage = $state('');
	// Counts sent Messages. The file input is keyed on it, so a send gives
	// a fresh, empty input: a file input's chosen file cannot be set back
	// from a value the way a text field's can.
	let sentCount = $state(0);
	const submission = new FormSubmission();
	const bodyError = $derived(submission.errorFor(fieldIds.body));
	const attachmentRefusal = $derived(submission.errorFor(fieldIds.attachment));

	/*
	 * What the page can refuse before sending (#1952), in the BFF's own
	 * words. The server still sniffs the file's bytes; this saves a
	 * person a 10MB upload the server would refuse anyway.
	 */
	function composeErrors(): FormError[] {
		if (attachment) {
			const refusal = attachmentError(attachment);
			return refusal ? [{ message: refusal, targetId: fieldIds.attachment }] : [];
		}
		return body.trim() === '' ? [{ message: MESSAGE_OR_FILE, targetId: fieldIds.body }] : [];
	}

	function removeAttachment() {
		attachment = undefined;
		submission.errors = [];
		sentCount += 1;
		replyField()?.focus();
	}

	let connectionProblem = $state('');
	const refuseByField = orThrownErrors(fieldIds);

	// A send that never reached the service is not a refusal of anything the
	// reader typed, so it names the step that works, in a status of its own.
	function refuse(cause: unknown) {
		if (cause instanceof TypeError) {
			connectionProblem = CONNECTION_PROBLEM;
			return [];
		}
		return refuseByField(cause);
	}

	// The draft is cleared only on success; a refused send leaves it in
	// place for the person to correct and send again.
	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		// An earlier send's status goes as this one starts, so a failure
		// never sits under a "sent", and a second send is announced again.
		sentMessage = '';
		connectionProblem = '';
		await submission.run(async () => {
			const errors = composeErrors();
			if (errors.length > 0) return errors;

			await onSend(body, attachment);
			body = '';
			attachment = undefined;
			sentCount += 1;
			sentMessage = sentConfirmation;
			await tick();
			landOnNewest();
			replyField()?.focus({ preventScroll: true });
		}, refuse);
		// Said where the reader is writing, not in a summary that would take
		// focus from the field the draft is still in.
		if (connectionProblem) {
			await tick();
			replyField()?.focus({ preventScroll: true });
		}
	}
</script>

<stack-l class="thread" bind:this={root}>
	{#if error}
		<Notice variant="error" message={error} />
	{/if}

	{#if hasMore}
		<div class="earlier">
			<Button label={earlierLabel} variant="secondary" size="sm" loading={isLoadingOlder} onClick={showEarlier} />
		</div>
	{/if}

	{#if messages.length === 0}
		<EmptyState message={emptyMessage} />
	{:else}
		<ul bind:this={list}>
			{#each entries as { message, day, isRunStart } (message.messageId)}
				{#if day}
					<li class="day">{day}</li>
				{/if}
				<li class="message" class:own={message.senderType === ownSide} class:run-start={isRunStart} tabindex="-1">
					<cluster-l space="var(--space-2)" align="baseline">
						<strong class:visually-hidden={!isRunStart}>
							{message.senderType === readerSenderType ? 'You' : message.senderName}
						</strong>
						<time class="meta" datetime={message.createdAt}>{scheduledVisitParts(message.createdAt, timeZone).clock}</time>
					</cluster-l>
					{#if message.body}
						<p>{message.body}</p>
					{/if}
					{#if message.attachmentFilename}
						{@const filename = message.attachmentFilename}
						{#if attachmentPreviewURLs[message.messageId]}
							<!-- width/height are the reserved layout box, not the file's
							     own dimensions, which are unknowable before the blob
							     loads. `object-fit: contain` fits the real image inside
							     that box, so the thread never reflows when an attachment
							     arrives and nothing is cropped out of a preview. -->
							<img
								class="attachment-preview"
								src={attachmentPreviewURLs[message.messageId]}
								alt={filename}
								width="240"
								height="180"
							/>
						{:else if message.attachmentContentType?.startsWith('image/')}
							<!-- The box the preview will fill, so the newest Message does not move when it arrives. -->
							<div class="attachment-preview" aria-hidden="true"></div>
						{/if}
						<Button
							label={filename}
							icon="paperclip"
							variant="secondary"
							size="sm"
							onClick={() => onDownloadAttachment(message.messageId, filename)}
						/>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if cannotSendReason}
		<Text text={cannotSendReason} />
	{:else}
		<!-- stacked-form:ignore: a one-row reply field, not a stack of labeled fields -->
		<form class="reply" class:is-empty={messages.length === 0} bind:this={form} {@attach observeDock} onsubmit={handleSubmit} novalidate>
			<!-- In the docked row, so what a send says and what it refused are never under it. -->
			{#if sentMessage || connectionProblem || submission.errors.length > 0}
				<div class="above">
					{#if sentMessage}
						<Notice variant="status" message={sentMessage} />
					{/if}
					{#if connectionProblem}
						<Notice variant="error" message={connectionProblem} />
					{/if}
					<ErrorSummary errors={submission.errors} />
				</div>
			{/if}
			<span class="attach" class:invalid={!!attachmentRefusal}>
				{#key sentCount}
					<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- no atom exists for a file input (#492); it is visually hidden and the paperclip beside it is its label, so keyboard, focus and screen reader keep the native control (#3031) -->
					<input
						id={fieldIds.attachment}
						class="visually-hidden"
						type="file"
						accept={ATTACHMENT_ACCEPT}
						aria-describedby={[hintId, attachmentRefusal ? errorIds.attachment : undefined].filter(Boolean).join(' ')}
						aria-invalid={!!attachmentRefusal || undefined}
						onchange={(event) => (attachment = event.currentTarget.files?.[0])}
					/>
				{/key}
				<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the visible face of the file input above; LabeledField's label would put a visible word beside a paperclip (#3031) -->
				<label for={fieldIds.attachment}>
					<Icon name="paperclip" size={20} />
					<span class="visually-hidden">Attach a file</span>
				</label>
			</span>
			<Textarea
				id={fieldIds.body}
				value={body}
				onInput={(next) => {
					body = next;
					sentMessage = '';
				}}
				ariaLabel={replyLabel}
				placeholder={replyLabel}
				describedBy={bodyError ? errorIds.body : undefined}
				invalid={!!bodyError}
				rows={1}
				maxLines={8}
			/>
			<Button type="submit" label="Send" loading={submission.isSubmitting} />
			<p id={hintId} class="visually-hidden">{ATTACHMENT_HINT}</p>
			{#if attachment}
				<p class="meta note">
					<span class="chosen">{attachment.name}</span>
					<Button label="Remove {attachment.name}" variant="link" onClick={removeAttachment} />
					<span aria-hidden="true">{ATTACHMENT_HINT}</span>
				</p>
			{/if}
			{#if bodyError}
				<p id={errorIds.body} class="problem">{bodyError}</p>
			{/if}
			{#if attachmentRefusal}
				<p id={errorIds.attachment} class="problem">{attachmentRefusal}</p>
			{/if}
		</form>
	{/if}
</stack-l>

<style>
	@layer components {
		.thread {
			--reply-row-block-size: calc(var(--hit-target-min) + 2 * var(--space-3));
		}

		.earlier :global(button) {
			scroll-margin-block-end: var(--reply-row-block-size);
		}

		ul {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-1);
			list-style: none;
			margin: 0;
			padding: 0;
		}

		.day {
			justify-self: center;
			margin-block-start: var(--space-3);
			color: var(--color-on-surface-variant);
			font-size: var(--text-body-sm-size);
			font-weight: var(--font-weight-medium);
		}

		.message {
			justify-self: start;
			max-inline-size: min(80%, var(--measure));
			padding: var(--space-2) var(--space-4);
			border: var(--border-thin) solid transparent;
			border-radius: calc(var(--radius) * 2);
			background-color: var(--color-surface-container-high);
			overflow-wrap: anywhere;
			scroll-margin-block-end: var(--reply-row-block-size);
		}

		.message.own {
			justify-self: end;
			border-color: var(--color-outline);
			background-color: transparent;
		}

		.message.run-start {
			margin-block-start: var(--space-3);
		}

		.message p {
			margin: 0;
		}

		.message > * + * {
			margin-block-start: var(--space-1);
		}

		.message:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.message :global(button) {
			scroll-margin-block-end: var(--reply-row-block-size);
		}

		.meta {
			color: var(--color-on-surface-variant);
			font-size: var(--text-body-sm-size);
		}

		.attachment-preview {
			display: block;
			inline-size: var(--thumb-max-inline);
			block-size: var(--thumb-max-block);
			max-inline-size: 100%;
			object-fit: contain;
			background-color: var(--color-surface-container);
			border-radius: var(--radius);
		}

		.reply {
			position: sticky;
			inset-block-end: 0;
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto;
			gap: var(--space-2);
			align-items: end;
			padding-block: var(--space-3);
			background-color: var(--color-surface);
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
		}

		.reply.is-empty {
			border-block-start: none;
		}

		.reply :global(textarea) {
			max-inline-size: none;
			min-block-size: var(--hit-target-min);
			max-block-size: min(calc(var(--textarea-max-lines) * 1lh), 25dvh);
			border-radius: calc(var(--radius) * 2);
			resize: none;
		}

		.reply > :global(button) {
			min-block-size: var(--hit-target-min);
		}

		.attach {
			position: relative;
			display: grid;
		}

		.attach label {
			display: grid;
			place-items: center;
			inline-size: var(--hit-target-min);
			block-size: var(--hit-target-min);
			border-radius: var(--radius);
			color: var(--color-on-surface);
			cursor: pointer;
		}

		.attach label:hover {
			background-color: var(--color-surface-container-high);
		}

		.attach:has(input:focus-visible) label {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.attach.invalid label {
			outline: var(--border-thin) solid var(--color-error);
		}

		.above {
			grid-column: 1 / -1;
		}

		.note,
		.problem {
			grid-column: 2 / -1;
			margin: 0;
		}

		.note {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
		}

		.chosen {
			color: var(--color-on-surface);
			overflow-wrap: anywhere;
		}

		.problem {
			color: var(--color-error);
		}
	}
</style>
