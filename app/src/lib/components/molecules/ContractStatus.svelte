<script module lang="ts">
	/** #1229's own-Contract-vs-earlier-Contract notice, exported so this
	 * component's spec and the Staff Engagement route's spec assert
	 * against one string rather than three copies of the same wording
	 * that could drift apart. */
	export const PREVIOUS_CONTRACT_PDF_NOTICE =
		'This PDF is from an earlier Contract on this work that was signed and later voided.';

	const ASK_TO_VOID_LINE = 'Tell an Owner or Admin why this Contract should end. Only they can void it.';

	/** What a void costs, said before the button and again in the
	 * confirmation (#2004). */
	export const VOID_CONSEQUENCE =
		'Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft.';
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import type { SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import { formatActivityTimestamp, formatCalendarDayThisYear, formatInstantThisYear } from '#lib/dates.js';
	import type { Stamp } from '#lib/stamp.js';
	import {
		reminderDeliveryWords,
		VOID_REQUEST_REASON_LIMIT,
		isVoidRequestReasonTooLong,
		type ContractReminder,
		type RemindWithheld,
		EMAILED_TODAY_WORDS,
		REMIND_WITHHELD_WORDS,
		type VoidRequestSummary
	} from '#lib/contract.js';

	/**
	 * The Contract pane on the Staff Engagement view (#3033): one ruled block
	 * with the Contract's three steps (Draft, Sent, Signed), each step's state
	 * said in text, then the fee in its own row, then the acts for the
	 * state, the Contract's text behind a Button, and voiding as the last act.
	 *
	 * Permission is presence, as it has always been here: onVoid is present
	 * for an Owner or an Admin and onRequestVoid for a Doula, onDownloadPdf
	 * only where the PDF endpoint will serve the reader (#1119, a contractor
	 * is refused it), onRemind exactly when the BFF would email a reminder
	 * today (#2951), which this pane words as "Send it again". An open void
	 * request is first on the pane, with both answers beside it. The
	 * download is offered whenever a signed PDF exists, a voided Contract's
	 * included (#299); isPreviousContractPdf (#1229) names the one case
	 * where that file is an earlier Contract's. The Client reads
	 * `clientRegister.ts`'s own words, never this pane's.
	 */
	let {
		status,
		timeZone,
		clientName,
		hasSignedPdf,
		amountChangedAt,
		voidRequests = [],
		viewerId = '',
		onVoid,
		onDownloadPdf,
		onRequestVoid,
		onDeclineVoidRequest,
		rows = [],
		drafted,
		sent,
		signed,
		openedAt,
		reminded,
		canRemindOn,
		remindWithheld,
		onRemind,
		acts,
		textLabel = 'Read the Contract text',
		text
	}: {
		/**
		Why a reminder is not offered, said in words in its place (#2981). "emailed_today" is said by canRemindOn's day.
		*/
		remindWithheld?: RemindWithheld;
		/**
		The latest send after the first, who asked, and whether its mail is on its way, sent or never arrived (#2951, #2978), absent until there has been one.
		*/
		reminded?: ContractReminder;
		/**
		The Practice-zone day it can next be sent again, said in words while "Send it again" is not offered (#2978).
		*/
		canRemindOn?: string;
		/**
		Emails the Client the signing link again. A refusal it throws is shown here.
		*/
		onRemind?: () => Promise<void>;
		/**
		When the Client first opened it; said only of a Sent Contract.
		*/
		openedAt?: string;
		/**
		When it was first sent and by whom (#2104), absent for a Draft.
		*/
		sent?: Stamp;
		/**
		When it was drafted and by whom, the person left out where who drafted it was never recorded.
		*/
		drafted?: Pick<Stamp, 'at'> & Partial<Pick<Stamp, 'by'>>;
		/**
		When it was signed and the name typed to sign it (#2104).
		*/
		signed?: Stamp;
		/**
		The Client, whose signature the Sent Contract waits on.
		*/
		clientName: string;
		/**
		A Draft's own acts, in the row of acts: Send, Change the Draft.
		*/
		acts?: Snippet;
		/**
		The Contract's text, opened under the row by the Button labeled textLabel.
		*/
		text?: Snippet;
		textLabel?: string;
		status: string;
		/**
		The Practice's zone, which reads every time shown.
		*/
		timeZone: string;
		/**
		The caller's own money rows as this reader may see them (ADR-0008): the first is the fee row on top of the block, the rest follow it.
		*/
		rows?: SummaryListRow[];
		hasSignedPdf: boolean;
		amountChangedAt?: string;
		voidRequests?: VoidRequestSummary[];
		/**
		The signed-in Staff member, so a request she made reads "You asked" (#2958).
		*/
		viewerId?: string;
		onVoid?: () => Promise<void>;
		onDownloadPdf?: () => Promise<void>;
		onRequestVoid?: (reason: string) => Promise<void>;
		onDeclineVoidRequest?: (requestId: string, reason: string) => Promise<void>;
	} = $props();

	let isDownloading = $state(false);
	let error = $state('');
	let isTextOpen = $state(false);

	// #1229: hasSignedPdf is Engagement-scoped, not this Contract row's own.
	// A draft or a sent Contract has no PDF of its own, so true there can
	// only be the earlier, voided Contract's file.
	const isPreviousContractPdf = $derived(hasSignedPdf && status !== 'signed' && status !== 'voided');

	const openVoidRequests = $derived(voidRequests.filter((request) => request.status === 'open'));
	const declinedVoidRequests = $derived(voidRequests.filter((request) => request.status === 'declined'));
	const openRequest = $derived(openVoidRequests[0]);

	const isSignedBefore = $derived((status === 'signed' || status === 'voided') && signed !== undefined);
	const feeRow = $derived(rows[0]);
	const otherRows = $derived(rows.slice(1));

	const stampThisYear = (stamp: Stamp) => `${formatInstantThisYear(stamp.at, timeZone)} by ${stamp.by}`;
	// The signature carries the name typed to sign (#2104): evidence, not the name the Practice uses.
	const signedThisYear = (stamp: Stamp) => `${formatInstantThisYear(stamp.at, timeZone)} as ${stamp.by}`;

	type Step = { name: string; isReached: boolean; lines: string[] };

	const sentLines = $derived.by(() => {
		if (status === 'draft') return ['Not sent yet'];
		if (!sent) return [];
		const latest = reminded && status === 'sent' ? reminded : undefined;
		const first = formatInstantThisYear(sent.at, timeZone);
		const lines = latest
			? [
					[
						latest.by ? stampThisYear({ at: latest.at, by: latest.by }) : formatInstantThisYear(latest.at, timeZone),
						reminderDeliveryWords(latest.delivery)
					]
						.filter(Boolean)
						.join(', '),
					`First sent ${first} by ${sent.by}`
				]
			: [stampThisYear(sent)];
		if (status === 'sent') lines.push(openedAt ? `Opened ${formatInstantThisYear(openedAt, timeZone)}` : 'Not opened yet');
		return lines;
	});

	const steps = $derived<Step[]>([
		{
			name: 'Draft',
			isReached: true,
			lines: drafted ? [drafted.by ? stampThisYear({ at: drafted.at, by: drafted.by }) : formatInstantThisYear(drafted.at, timeZone)] : []
		},
		{ name: 'Sent', isReached: status !== 'draft', lines: sentLines },
		{
			name: 'Signed',
			isReached: isSignedBefore,
			lines: isSignedBefore ? [signedThisYear(signed!)] : (status === 'sent' ? [`Waiting for ${clientName}`] : [])
		},
		...(status === 'voided' ? [{ name: 'Voided', isReached: true, lines: ['No longer active'] }] : [])
	]);

	const nextSendWords = $derived.by(() => {
		if (canRemindOn) return `${EMAILED_TODAY_WORDS.sentence} You can send it again on ${formatCalendarDayThisYear(canRemindOn, timeZone)}.`;
		return remindWithheld && remindWithheld !== 'emailed_today' ? REMIND_WITHHELD_WORDS[remindWithheld].sentence : '';
	});
	let isReminding = $state(false);
	let remindError = $state('');
	let sentAgainMessage = $state('');

	async function handleRemind() {
		remindError = '';
		sentAgainMessage = '';
		isReminding = true;
		try {
			await onRemind!();
			sentAgainMessage = 'Sent again. The signing link is on its way to the Client.';
		} catch (error_) {
			remindError = error_ instanceof Error ? error_.message : 'We could not send the Contract again.';
		} finally {
			isReminding = false;
		}
	}

	async function handleDownloadPdf() {
		error = '';
		isDownloading = true;
		try {
			await onDownloadPdf!();
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : 'We could not download the signed Contract.';
		} finally {
			isDownloading = false;
		}
	}

	// Decline's opener goes when its field appears, so focus goes to the field.
	function takeFocusInField(element: Element) {
		element.querySelector('textarea')?.focus();
	}

	let declineReason = $state('');
	let declineError = $state('');
	let isDeclineFormShown = $state(false);
	let isDeclining = $state(false);
	let isDeclineOpenerRefocused = $state(false);

	function openDeclineForm() {
		isDeclineOpenerRefocused = false;
		isDeclineFormShown = true;
		declineReason = '';
		declineError = '';
	}

	function cancelDeclineForm() {
		isDeclineOpenerRefocused = true;
		isDeclineFormShown = false;
		declineReason = '';
		declineError = '';
	}

	async function handleDeclineVoidRequest(requestId: string) {
		declineError = '';
		if (!declineReason.trim()) {
			declineError = 'Enter why this request is being declined';
			return;
		}
		if (isVoidRequestReasonTooLong(declineReason)) {
			declineError = `Use ${VOID_REQUEST_REASON_LIMIT} characters or fewer for the reason`;
			return;
		}
		isDeclining = true;
		try {
			await onDeclineVoidRequest!(requestId, declineReason);
			isDeclineFormShown = false;
			declineReason = '';
		} catch (error_) {
			declineError = error_ instanceof Error ? error_.message : 'We could not decline the request.';
		} finally {
			isDeclining = false;
		}
	}

	let isVoidingShown = $state(false);
	let isVoidOpenerRefocused = $state(false);
	let voidError = $state('');

	function openVoiding() {
		isVoidOpenerRefocused = false;
		voidError = '';
		isVoidingShown = true;
	}

	function cancelVoiding() {
		isVoidOpenerRefocused = true;
		isVoidingShown = false;
		voidError = '';
	}

	// The open request's red Void asks first too, beside the Decline it sits with.
	let isRequestVoidShown = $state(false);
	let isRequestVoidOpenerRefocused = $state(false);

	function openRequestVoid() {
		isRequestVoidOpenerRefocused = false;
		voidError = '';
		isRequestVoidShown = true;
	}

	function cancelRequestVoid() {
		isRequestVoidOpenerRefocused = true;
		isRequestVoidShown = false;
		voidError = '';
	}

	async function handleVoid() {
		voidError = '';
		try {
			await onVoid!();
		} catch (error_) {
			voidError = error_ instanceof Error ? error_.message : 'We could not void the Contract.';
		}
	}

	async function handleRequestVoid(reason: string) {
		voidError = '';
		if (!reason.trim()) {
			voidError = 'Enter why this Contract needs to be voided';
			return;
		}
		if (isVoidRequestReasonTooLong(reason)) {
			voidError = `Use ${VOID_REQUEST_REASON_LIMIT} characters or fewer for the reason`;
			return;
		}
		try {
			await onRequestVoid!(reason);
			isVoidingShown = false;
		} catch (error_) {
			voidError = error_ instanceof Error ? error_.message : 'We could not send the void request.';
		}
	}

	const isVoidOffered = $derived(status === 'signed' && !openRequest && Boolean(onVoid || onRequestVoid));
	const hasActs = $derived(
		Boolean(acts) ||
			(status === 'sent' && Boolean(onRemind)) ||
			(hasSignedPdf && Boolean(onDownloadPdf)) ||
			Boolean(text)
	);
</script>

<div class="pane">
	{#if openRequest && status === 'signed'}
		{#if onDeclineVoidRequest}
			<section class="decision">
				<div class="decision-title">
					<Icon name="warning" size={20} />
					<Heading
						level={3}
						id="void-request-{openRequest.id}-heading"
						text="{openRequest.requestedByName} asked to void this Contract"
					/>
				</div>
				<p class="quiet">
					<time datetime={openRequest.createdAt}>{formatInstantThisYear(openRequest.createdAt, timeZone)}</time>
				</p>
				<p>{openRequest.reason}</p>
				{#if isRequestVoidShown}
					<InPlaceConfirm
						heading="Void this Contract for good?"
						consequence={VOID_CONSEQUENCE}
						confirmLabel="Void this Contract"
						onConfirm={handleVoid}
						onCancel={cancelRequestVoid}
						error={voidError}
					/>
				{:else if isDeclineFormShown}
					<p class="measure">{VOID_CONSEQUENCE}</p>
					<div class="reason" {@attach takeFocusInField}>
					<LabeledField label="Reason for declining">
						{#snippet children({ id, describedBy, invalid })}
							<Textarea
								{id}
								{describedBy}
								{invalid}
								value={declineReason}
								maxLength={VOID_REQUEST_REASON_LIMIT}
								onInput={(value) => (declineReason = value)}
							/>
						{/snippet}
					</LabeledField>
					</div>
					{#if declineError}
						<p role="alert">{declineError}</p>
					{/if}
					<cluster-l>
						<Button
							label="Decline"
							describedBy="void-request-{openRequest.id}-heading"
							onClick={() => handleDeclineVoidRequest(openRequest.id)}
							loading={isDeclining}
						/>
						<Button label="Cancel" variant="secondary" onClick={cancelDeclineForm} />
					</cluster-l>
				{:else}
					<p class="measure">{VOID_CONSEQUENCE}</p>
					<cluster-l>
						{#if onVoid}
							<Button
								label="Void this Contract"
								variant="destructive"
								onClick={openRequestVoid}
								focusOnAppearing={isRequestVoidOpenerRefocused}
							/>
						{/if}
						<Button
							label="Decline"
							variant="secondary"
							describedBy="void-request-{openRequest.id}-heading"
							onClick={openDeclineForm}
							focusOnAppearing={isDeclineOpenerRefocused}
						/>
					</cluster-l>
				{/if}
			</section>
		{:else}
			<p role="status">
				Void requested. {openRequest.requestedBy === viewerId ? 'You asked' : `${openRequest.requestedByName} asked`} on
				<time datetime={openRequest.createdAt}>{formatInstantThisYear(openRequest.createdAt, timeZone)}</time>. An Owner or an Admin will
				decide.
			</p>
		{/if}
	{/if}

	{#if status === 'signed'}
		{#each declinedVoidRequests as request (request.id)}
			<p role="status">Void request declined: {request.declineReason}</p>
		{/each}
	{/if}

	<div class="block">
		<ol class="steps" aria-label="Where the Contract is">
			{#each steps as step (step.name)}
				<li class:reached={step.isReached}>
					<span class="dot">
						{#if step.isReached}<Icon name="check" size={16} />{/if}
					</span>
					<span class="name">{step.name}<span class="visually-hidden">{step.isReached ? ', done' : ', not yet'}</span></span>
					<span class="lines">
						{#each step.lines as line (line)}
							<span class="quiet">{line}</span>
						{/each}
					</span>
				</li>
			{/each}
		</ol>
		{#if feeRow}
			<div class="fee">
				<span class="fee-label">{feeRow.label}</span>
				<span class="fee-value">{feeRow.value}</span>
				{#if amountChangedAt}
					<span class="quiet fee-changed"
						>Price changed <time datetime={amountChangedAt}>{formatActivityTimestamp(amountChangedAt, timeZone)}</time></span
					>
				{/if}
			</div>
		{:else if amountChangedAt}
			<div class="fee">
				<span class="quiet fee-changed"
					>Price changed <time datetime={amountChangedAt}>{formatActivityTimestamp(amountChangedAt, timeZone)}</time></span
				>
			</div>
		{/if}
		{#each otherRows as row (row.label)}
			<div class="fee">
				<span class="fee-label">{row.label}</span>
				<span class="plain-value">{row.value}</span>
			</div>
		{/each}
	</div>

	{#if isPreviousContractPdf && onDownloadPdf}
		<p role="status">{PREVIOUS_CONTRACT_PDF_NOTICE}</p>
	{/if}

	{#if hasActs}
		<div class="acts">
			{@render acts?.()}
			{#if status === 'sent' && onRemind}
				<Button label="Send it again" variant="secondary" onClick={handleRemind} loading={isReminding} />
			{/if}
			{#if hasSignedPdf && onDownloadPdf}
				<Button
					label="Download signed Contract (PDF)"
					icon="file-text"
					variant="secondary"
					onClick={handleDownloadPdf}
					loading={isDownloading}
				/>
			{/if}
			{#if text}
				<Button
					label={textLabel}
					variant="secondary"
					expanded={isTextOpen}
					ariaControls="contract-text"
					onClick={() => (isTextOpen = !isTextOpen)}
				/>
			{/if}
		</div>
	{/if}

	{#if sentAgainMessage}
		<p role="status">{sentAgainMessage}</p>
	{/if}
	{#if remindError}
		<p role="alert">{remindError}</p>
	{/if}
	{#if status === 'sent' && !onRemind && nextSendWords}
		<p class="measure">{nextSendWords}</p>
	{/if}
	{#if error}
		<p role="alert">{error}</p>
	{/if}

	{#if text}
		<div id="contract-text" class="text" hidden={!isTextOpen}>
			{#if isTextOpen}
				{@render text()}
			{/if}
		</div>
	{/if}

	{#if isVoidOffered}
		<div class="last">
			{#if isVoidingShown}
				{#if onVoid}
					<InPlaceConfirm
						heading="Void this Contract?"
						consequence={VOID_CONSEQUENCE}
						confirmLabel="Void this Contract"
						onConfirm={handleVoid}
						onCancel={cancelVoiding}
						error={voidError}
					/>
				{:else}
					<InPlaceConfirm
						heading="Ask to void this Contract"
						consequence="{ASK_TO_VOID_LINE} {VOID_CONSEQUENCE}"
						confirmLabel="Send request"
						reason={{ label: 'Reason', maxLength: VOID_REQUEST_REASON_LIMIT }}
						isRequest
						onConfirm={handleRequestVoid}
						onCancel={cancelVoiding}
						error={voidError}
					/>
				{/if}
			{:else}
				<Button
					label={onVoid ? 'Void this Contract' : 'Ask an Owner or Admin to void this Contract'}
					variant="link"
					onClick={openVoiding}
					focusOnAppearing={isVoidOpenerRefocused}
				/>
			{/if}
		</div>
	{/if}
</div>

<style>
	@layer components {
		.pane {
			/* tokens:ignore -- the pane's one measure: the step rules and the Button row end on the same edge, wide enough for the two acts of a signed Contract on one row */
			--pane-measure: 38rem;
			display: grid;
			gap: var(--space-4);
			justify-items: start;
		}

		.pane p {
			margin: 0;
		}

		.measure {
			max-inline-size: var(--measure);
		}

		.quiet {
			color: var(--color-on-surface-variant);
		}

		.decision {
			display: grid;
			gap: var(--space-2);
			justify-items: start;
			inline-size: 100%;
			padding-block: var(--space-4);
			border-block: var(--border-thin) solid var(--color-outline-variant);
		}

		.decision p {
			max-inline-size: var(--measure);
			overflow-wrap: anywhere;
		}

		.decision-title {
			display: flex;
			gap: var(--space-2);
			align-items: center;
		}

		.decision-title :global(svg) {
			flex: none;
			color: var(--color-warning);
		}

		.block {
			display: grid;
			inline-size: min(100%, var(--pane-measure));
			border-block: var(--border-thin) solid var(--color-outline-variant);
		}

		.fee {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-4);
			align-items: baseline;
			justify-content: space-between;
			padding-block: var(--space-3);
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
		}

		.fee-label {
			color: var(--color-on-surface-variant);
		}

		.fee-value {
			font-size: var(--text-subheading-size);
			font-weight: var(--font-weight-semibold);
			font-variant-numeric: tabular-nums;
			overflow-wrap: anywhere;
		}

		.plain-value {
			overflow-wrap: anywhere;
		}

		.fee-changed {
			inline-size: 100%;
			text-align: end;
		}

		.steps {
			/* tokens:ignore -- the check's circle is this rail's own size, which its line is drawn from */
			--dot: 1.5rem;
			display: grid;
			margin: 0;
			padding: var(--space-3) 0;
			list-style: none;
		}

		.steps li {
			position: relative;
			display: grid;
			grid-template-columns: var(--dot) minmax(0, 1fr);
			column-gap: var(--space-3);
			padding-block: var(--space-2);
			color: var(--color-on-surface-variant);
		}

		.steps li.reached {
			color: var(--color-on-surface);
		}

		.dot {
			display: grid;
			grid-row: 1 / span 2;
			place-items: center;
			align-self: start;
			inline-size: var(--dot);
			block-size: var(--dot);
			border: var(--border-thin) solid var(--color-outline);
			border-radius: var(--radius-pill);
			background-color: var(--color-surface);
			z-index: 1;
		}

		.reached .dot {
			border-color: var(--color-on-surface);
			background-color: var(--color-on-surface);
			color: var(--color-surface);
		}

		.steps li:not(:last-child)::after {
			content: '';
			position: absolute;
			inset-inline-start: calc(var(--dot) / 2 - var(--border-thin) / 2);
			inset-block: calc(var(--dot) + var(--space-1)) calc(var(--space-1) * -1);
			border-inline-start: var(--border-thin) solid var(--color-outline);
		}

		.name {
			font-weight: var(--font-weight-semibold);
		}

		.lines {
			display: grid;
			grid-column: 2;
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			justify-content: space-between;
			inline-size: min(100%, var(--pane-measure));
			gap: var(--space-2) var(--space-3);
		}

		.text {
			inline-size: 100%;
			max-inline-size: var(--measure);
		}

		.last {
			display: grid;
			gap: var(--space-2);
			justify-items: start;
			padding-block-start: var(--space-4);
		}
	}
</style>
