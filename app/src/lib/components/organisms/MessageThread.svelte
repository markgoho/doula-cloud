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
	import { formatInstantWithClock } from '../../dates.js';
	import type { FormError } from '../../formErrors.js';
	import { FormSubmission, orThrownErrors } from '../../formSubmission.svelte.js';
	import {
		ATTACHMENT_ACCEPT,
		ATTACHMENT_HINT,
		attachmentError,
		MESSAGE_OR_FILE
	} from '../../messageAttachment.js';
	import Button from '../atoms/Button.svelte';
	import Heading from '../atoms/Heading.svelte';
	import Icon from '../atoms/Icon.svelte';
	import Text from '../atoms/Text.svelte';
	import Textarea from '../atoms/Textarea.svelte';
	import EmptyState from '../molecules/EmptyState.svelte';
	import ErrorSummary from '../molecules/ErrorSummary.svelte';
	import LabeledField from '../molecules/LabeledField.svelte';
	import StackedForm from '../molecules/StackedForm.svelte';
	import Notice from '../atoms/Notice.svelte';

	interface Properties {
		messages: Message[];
		/**
		 * The Practice's zone, which reads every message's sent time.
		 */
		timeZone: string;
		/**
		 * A failure to load or download, shown above the thread. A refused
		 * send is the compose form's own.
		 */
		error: string;
		hasMore: boolean;
		isLoadingOlder: boolean;
		onLoadOlder: () => void;
		/**
		 * Sends one Message. It throws on a refusal -- a `RefusalError`
		 * carrying the BFF's `details` puts each refusal against the field
		 * it names (`body`, `attachment`).
		 */
		onSend: (body: string, attachment: File | undefined) => Promise<void>;
		onDownloadAttachment: (messageId: string, filename: string) => void;
		attachmentPreviewURLs: Record<string, string>;
		/**
		 * Who is reading the thread (#2023). A message from that side reads
		 * "You" in place of the sender's name; every other message reads its
		 * sender's name alone, never a role. Left out where the reader is
		 * one of several people on the same side, such as a Staff member
		 * among a Practice's Staff, so every message keeps its name.
		 */
		readerSenderType?: Message['senderType'];
		/**
		 * The label of one secondary button that opens the compose form
		 * (#2004), for a page where the thread is one section among many:
		 * the thread is read first, the form appears only when asked, and a
		 * send closes it with a status that takes focus. Left out, the form
		 * is always open, as the thread's own page has it.
		 */
		composeOpener?: string;
		/** PROTOTYPE (#3031). */
		look?: 'ledger' | 'bubbles' | 'chat' | 'chatquiet';
		composeLabel?: string;
		/**
		 * Why no message can be sent here, said in place of the compose
		 * form (#2004): on the Staff side, a Client with no portal account
		 * cannot read one. Set, no form is offered at all.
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
		 * A count a caller raises to ask for the compose form (#2755): each
		 * rise opens it and puts focus in the Message field, as the Engagement
		 * record's "Message the Client" does. Needs `composeOpener`.
		 */
		composeRequest?: number;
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
		readerSenderType,
		composeOpener,
		look,
		composeLabel,
		cannotSendReason,
		sentConfirmation = 'Message sent.',
		emptyMessage = 'No messages yet.',
		composeRequest = 0
	}: Properties = $props();

	let isComposeOpen = $state(false);
	const dayOf = (instant: string) =>
		new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(new Date(instant));
	const clockOf = (instant: string) =>
		new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(instant)).replace(' ', '').toLowerCase();
	let sentMessage = $state('');
	const isComposeShown = $derived(!cannotSendReason && (composeOpener === undefined || isComposeOpen));

	// #2103: Cancel hands focus back to the opener, drawn again once the
	// form has gone. Only Cancel sets it: a send's status takes focus.
	let isOpenerRefocused = $state(false);

	// The control outside this thread that asked for the form (the record's
	// "Message the Client"), so Cancel can hand focus back to it; unset when
	// the thread's own opener did.
	let outsideOpener: HTMLElement | undefined;

	function focusBody() {
		void tick().then(() => {
			// Drawn by the time the tick resolves: the form is what was just opened.
			const field = document.querySelector<HTMLElement>(`#${CSS.escape(fieldIds.body)}`)!;
			field.closest('form')!.scrollIntoView({ block: 'nearest' });
			field.focus({ preventScroll: true });
		});
	}

	function openCompose() {
		sentMessage = '';
		isOpenerRefocused = false;
		isComposeOpen = true;
		focusBody();
	}

	function openFromButton() {
		outsideOpener = undefined;
		openCompose();
	}

	function openFromOutside(opener: Element | null) {
		outsideOpener = opener instanceof HTMLElement && opener !== document.body ? opener : undefined;
		openCompose();
	}

	let handledRequest = untrack(() => composeRequest);
	$effect(() => {
		if (composeRequest === handledRequest) return;
		handledRequest = composeRequest;
		if (cannotSendReason) return;
		openFromOutside(document.activeElement);
	});

	function cancelCompose() {
		submission.errors = [];
		isComposeOpen = false;
		if (outsideOpener?.isConnected) {
			const opener = outsideOpener;
			outsideOpener = undefined;
			void tick().then(() => opener.focus());
			return;
		}
		isOpenerRefocused = true;
	}

	// The style guide mounts this organism several times on one page, so
	// the ids the error summary links to are scoped to this instance.
	const uid = $props.id();
	const fieldIds = { body: `${uid}-body`, attachment: `${uid}-attachment` };

	let body = $state('');
	let attachment = $state<File | undefined>();
	// Counts sent Messages. The file input is keyed on it, so a send gives
	// a fresh, empty input: a file input's chosen file cannot be set back
	// from a value the way a text field's can.
	let sentCount = $state(0);
	const submission = new FormSubmission();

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

	// The draft is cleared only on success; a refused send leaves it in
	// place for the person to correct and send again.
	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		// An earlier send's status goes as this one starts, so a failure
		// never sits under a "sent", and a second send is announced again.
		sentMessage = '';
		await submission.run(async () => {
			const errors = composeErrors();
			if (errors.length > 0) return errors;

			await onSend(body, attachment);
			body = '';
			attachment = undefined;
			sentCount += 1;
			if (composeOpener !== undefined) isComposeOpen = false;
			sentMessage = sentConfirmation;
		}, orThrownErrors(fieldIds));
	}
</script>

<stack-l>
	{#if error}
		<Notice variant="error" message={error} />
	{/if}

	{#if hasMore}
		<Button label="Load older messages" variant="secondary" loading={isLoadingOlder} onClick={onLoadOlder} />
	{/if}

	{#if messages.length === 0}
		<EmptyState message={emptyMessage} />
	{:else}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<ul
			data-look={look}
			{@attach (list) => {
				if (!look?.startsWith('chat')) return;
				requestAnimationFrame(() => {
					list.lastElementChild?.scrollIntoView({ block: 'end' });
				});
			}}
		>
			{#each messages as message, index (message.messageId)}
				{#if look && (index === 0 || dayOf(messages[index - 1]!.createdAt) !== dayOf(message.createdAt))}
					<li class="day">{dayOf(message.createdAt)}</li>
				{/if}
				<li
					data-from={look ? message.senderType : undefined}
					data-first={index === 0 || messages[index - 1]!.senderId !== message.senderId || dayOf(messages[index - 1]!.createdAt) !== dayOf(message.createdAt) ? '' : undefined}
				>
					<stack-l space="var(--space-1)">
						<cluster-l space="var(--space-2)" align="baseline">
							<strong>{message.senderType === readerSenderType ? 'You' : message.senderName}</strong>
							<span class="meta">{look ? clockOf(message.createdAt) : formatInstantWithClock(message.createdAt, timeZone)}</span>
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
							{/if}
							<Button
								label={filename}
								icon="paperclip"
								variant="secondary"
								size="sm"
								onClick={() => onDownloadAttachment(message.messageId, filename)}
							/>
						{/if}
					</stack-l>
				</li>
			{/each}
		</ul>
	{/if}

	<!--
		#1108: this compose box used to write its own `stack-l` at
		`var(--space-2)`, several steps tighter than every other form in
		the product and with nothing on record asking for it. It is a run
		of three controls, not a row inside a table, so it takes the
		ordinary rhythm.
	-->
	<!--
		The compose form's own refusals, in the same summary-and-field
		shape as every other form (#467): the summary above the form, each
		message also against its control. A refusal the BFF keys to
		`body` or `attachment` lands on that control too (#1952).
	-->
	{#if cannotSendReason}
		<Text text={cannotSendReason} />
	{/if}

	<!--
		Focused only where the form has closed, so Send is gone (GOV.UK's
		success-banner rule, #1598); with the form still open, Send keeps
		focus and the status is announced (#2210).
	-->
	{#if sentMessage}
		<Notice variant="status" message={sentMessage} isFocusedOnAppear={composeOpener !== undefined} />
	{/if}

	{#if composeOpener !== undefined && !isComposeOpen && !cannotSendReason}
		<div>
			<Button label={composeOpener} variant="secondary" onClick={openFromButton} focusOnAppearing={isOpenerRefocused} />
		</div>
	{/if}

	{#if isComposeShown && look?.startsWith('chat')}
		<ErrorSummary errors={submission.errors} />
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<form class="composer" onsubmit={handleSubmit}>
			<label class="attach" for={fieldIds.attachment} title="Attach a file">
				<Icon name="paperclip" size={20} /><span class="visually-hidden">Attach a file</span>
			</label>
			{#key sentCount}
				<input id={fieldIds.attachment} class="visually-hidden" type="file" accept={ATTACHMENT_ACCEPT} onchange={(event) => (attachment = event.currentTarget.files?.[0])} />
			{/key}
			<textarea id={fieldIds.body} rows="1" aria-label={composeLabel ?? 'Message'} placeholder={composeLabel ?? 'Message'} value={body} oninput={(event) => (body = event.currentTarget.value)}></textarea>
			<Button type="submit" label="Send" loading={submission.isSubmitting} />
			{#if attachment}<p class="meta chosen">{attachment.name}</p>{/if}
		</form>
	{:else if isComposeShown}
		<ErrorSummary errors={submission.errors} />
		<StackedForm onSubmit={handleSubmit}>
			{#if composeOpener !== undefined}
				<Heading level={3} text={composeOpener} />
			{/if}
			<LabeledField id={fieldIds.body} label="Message" error={submission.errorFor(fieldIds.body)}>
				{#snippet children({ id, describedBy, invalid })}
					<Textarea
						{id}
						{describedBy}
						{invalid}
						value={body}
						onInput={(next) => (body = next)}
					/>
				{/snippet}
			</LabeledField>
			<!--
				A raw input inside LabeledField rather than a file-input atom
				(#1952): this is the only file input in the app, so an atom would
				be a tier with one user. LabeledField gives it GOV.UK's label,
				hint and error, joined by aria-describedby, like every other
				field.
			-->
			<LabeledField
				id={fieldIds.attachment}
				label="Attachment"
				hint={ATTACHMENT_HINT}
				error={submission.errorFor(fieldIds.attachment)}
			>
				{#snippet children({ id, describedBy, invalid })}
					{#key sentCount}
						<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- no atom exists for a file input (#492); one user, so none is built (#1952) -->
						<input
							{id}
							type="file"
							accept={ATTACHMENT_ACCEPT}
							aria-describedby={describedBy}
							aria-invalid={invalid || undefined}
							onchange={(event) => (attachment = event.currentTarget.files?.[0])}
						/>
					{/key}
				{/snippet}
			</LabeledField>
			{#if composeOpener === undefined}
				<Button type="submit" label="Send" loading={submission.isSubmitting} />
			{:else}
				<cluster-l space="var(--space-3)">
					<Button type="submit" label="Send" loading={submission.isSubmitting} />
					<Button label="Cancel" variant="secondary" onClick={cancelCompose} />
				</cluster-l>
			{/if}
		</StackedForm>
	{/if}
</stack-l>

<style>
	@layer components {
		ul {
			list-style: none;
			margin: 0;
			padding: 0;
		}

		li {
			padding-block: var(--space-3);
			border-block-end: var(--border-thin) solid var(--color-outline-variant);
		}

		ul[data-look] li {
			border-block-end: 0;
		}

		.day {
			padding-block: var(--space-4) var(--space-1);
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-medium);
			border-block-end: var(--border-thin) solid var(--color-outline-variant) !important;
		}

		ul[data-look='ledger'] li[data-from='client'] {
			margin-block: var(--space-2);
			padding-inline: var(--space-4);
			background-color: var(--color-surface-container);
		}

		ul[data-look^='chat'] {
			display: grid;
			gap: var(--space-1);
			padding-block-end: var(--space-2);
		}

		ul[data-look^='chat'] .day {
			justify-self: center;
			border-block-end: 0 !important;
			font-size: var(--text-body-sm-size);
		}

		ul[data-look^='chat'] li[data-from] {
			justify-self: start;
			max-inline-size: min(82%, 34rem);
			padding: var(--space-2) var(--space-4);
			border-radius: calc(var(--radius) * 2);
			background-color: var(--color-surface-container-high);
		}

		ul[data-look^='chat'] li[data-from='staff'] {
			justify-self: end;
			background-color: var(--color-primary);
			color: var(--color-on-primary);
		}

		ul[data-look='chat'] li[data-from='staff'] .meta {
			color: inherit;
		}

		ul[data-look='chatquiet'] li[data-from='staff'] {
			background-color: transparent;
			color: inherit;
			border: var(--border-thin) solid var(--color-outline);
		}

		ul[data-look^='chat'] li[data-from]:not([data-first]) strong {
			display: none;
		}

		ul[data-look^='chat'] li[data-first] {
			margin-block-start: var(--space-3);
		}

		.composer {
			position: sticky;
			inset-block-end: var(--thread-dock-offset, 0);
			scroll-margin-block-end: var(--thread-dock-offset, 0);
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto;
			gap: var(--space-2);
			align-items: end;
			padding-block: var(--space-3);
			background-color: var(--color-surface);
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
		}

		.composer::after {
			content: '';
			position: absolute;
			inset-inline: 0;
			inset-block-start: 100%;
			block-size: var(--thread-dock-offset, 0);
			background-color: var(--color-surface);
		}

		ul[data-look^='chat'] li:last-child {
			scroll-margin-block-end: calc(var(--thread-dock-offset, 0rem) + 6rem);
		}

		.composer textarea {
			min-block-size: var(--hit-target-min);
			padding: var(--space-2) var(--space-4);
			border: var(--border-thin) solid var(--color-outline);
			border-radius: calc(var(--radius) * 2);
			background-color: var(--color-surface);
			color: var(--color-on-surface);
			font: inherit;
			field-sizing: content;
			max-block-size: 12rem;
			resize: none;
		}

		.attach {
			display: grid;
			place-items: center;
			inline-size: var(--hit-target-min);
			block-size: var(--hit-target-min);
			border-radius: var(--radius);
			cursor: pointer;
		}

		.attach:hover {
			background-color: var(--color-surface-container-high);
		}

		.chosen {
			grid-column: 2 / -1;
			margin: 0;
		}

		ul[data-look='bubbles'] {
			display: grid;
			gap: var(--space-2);
		}

		ul[data-look='bubbles'] li[data-from] {
			max-inline-size: min(100%, 34rem);
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius);
			background-color: var(--color-surface-container);
			justify-self: start;
		}

		ul[data-look='bubbles'] li[data-from='staff'] {
			justify-self: end;
			background-color: transparent;
			border: var(--border-thin) solid var(--color-outline-variant);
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

		/* A native file control sizes itself from its own button and its
		   "No file chosen" text, and at the 16px `body` floor (ADR-0060)
		   that is wider than a 320px screen's 288px column (#1943). Capping
		   it at its column lets the text truncate inside the control, which
		   is the browser's own behavior for a narrow file input. Up to a
		   reading measure, as the input atoms are (#2158): in a record
		   page's section column it was stretched to 1,044px at 1440. */
		input[type='file'] {
			display: block;
			max-inline-size: min(100%, var(--measure));
			/* "No file chosen" and the chosen file's name take the input's
			   own color, which is the browser's until it is set here. */
			color: var(--color-on-surface);
			font-family: var(--font-family-base);
			font-size: var(--text-body-size);
		}

		/* The browser's gray "Choose File" button, drawn as the secondary
		   Button (#2017): the same tokens `Button.svelte`'s `secondary`
		   and `size-md` rules spend, with CSS alone, so the native control
		   and its keyboard and screen-reader behavior stay as they are. */
		input[type='file']::file-selector-button {
			min-block-size: var(--hit-target-min);
			margin-inline-end: var(--space-3);
			padding: var(--space-2) var(--space-4);
			font-family: var(--font-family-base);
			font-size: var(--text-body-size);
			font-weight: var(--font-weight-medium);
			color: var(--color-on-surface);
			background-color: transparent;
			border: var(--border-thin) solid var(--color-outline);
			border-radius: var(--radius);
			cursor: pointer;
		}

		input[type='file']:hover::file-selector-button {
			background-color: var(--color-outline-variant);
		}

		input[type='file']:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}
	}
</style>
