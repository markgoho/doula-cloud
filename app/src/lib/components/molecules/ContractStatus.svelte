<script module lang="ts">
	export { PREVIOUS_CONTRACT_PDF_NOTICE, VOID_CONSEQUENCE, VOID_CONSEQUENCE_WITH_INVOICES } from './ContractStatus.types.js';
	import { PREVIOUS_CONTRACT_PDF_NOTICE, TAKE_BACK_CONSEQUENCE, VOID_CONSEQUENCE, VOID_CONSEQUENCE_WITH_INVOICES } from './ContractStatus.types.js';

	const ASK_TO_VOID_LINE = 'Tell an Owner or Admin why this Contract should end. Only they can void it.';
</script>

<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { actStatus } from '#lib/actStatus.svelte.js';
	import type { Snippet } from 'svelte';
	import { cancelOnEscape } from '#lib/components/cancelOnEscape.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import AskedBy from '#lib/components/molecules/AskedBy.svelte';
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
		EMAILED_TODAY_SENTENCES,
		REMIND_WITHHELD_WORDS,
		type VoidRequestSummary
	} from '#lib/contract.js';
	import type { Properties } from './ContractStatus.types.js';

	/**
	 * The Contract pane on the Staff Engagement view (#3033): one ruled block
	 * with the Contract's three steps (Draft, Sent, Signed), each step's state
	 * said in text, then the price in its own row, then the acts for the
	 * state, the Contract's text behind a Button, and voiding as the last act.
	 *
	 * Permission is presence, as it has always been here: onVoid is present
	 * for an Owner or an Admin and onRequestVoid for a Doula, onDownloadPdf
	 * only where the PDF endpoint will serve the reader (#1119, a contractor
	 * is refused it), onRemind exactly when the BFF would email a reminder
	 * today (#2951), which this pane and the Contracts list both word as "Send a reminder". An open void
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
		onTakeBack,
		onVoid,
		voidHref,
		onDownloadPdf,
		onRequestVoid,
		onDeclineVoidRequest,
		price,
		priceLabel = 'Price',
		rows = [],
		drafted,
		sent,
		signed,
		voided,
		isVoidedByErasure = false,
		openedAt,
		reminded,
		canRemindOn,
		remindWithheld,
		onRemind,
		acts,
		textLabel = 'Read the Contract text',
		text
	}: Properties = $props();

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

	const stampThisYear = ({ at, by }: Pick<Stamp, 'at'> & Partial<Pick<Stamp, 'by'>>) =>
		`${formatInstantThisYear(at, timeZone)}${by ? ` by ${by}` : ''}`;
	// The signature carries the name typed to sign (#2104): evidence, not the name the Practice uses.
	const signedThisYear = (stamp: Stamp) => `${formatInstantThisYear(stamp.at, timeZone)} as ${stamp.by}`;

	type Step = { name: string; isReached: boolean; lines: string[] };

	const sentLines = $derived.by(() => {
		if (status === 'draft') return [sent ? 'Not sent again yet' : 'Not sent yet'];
		if (!sent) return [];
		const latest = reminded && status === 'sent' ? reminded : undefined;
		const first = formatInstantThisYear(sent.at, timeZone);
		const lines = latest
			? [
					[
						stampThisYear(latest),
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

	const voidedLines = $derived(voided ? [`${stampThisYear(voided)}${isVoidedByErasure ? ' because the Client was erased' : ''}`] : []);

	const steps = $derived<Step[]>([
		{
			name: 'Draft',
			isReached: true,
			lines: drafted ? [stampThisYear(drafted)] : []
		},
		{ name: 'Sent', isReached: status !== 'draft', lines: sentLines },
		{
			name: 'Signed',
			isReached: isSignedBefore,
			lines: isSignedBefore ? [signedThisYear(signed!)] : (status === 'sent' ? [`Waiting for ${clientName}`] : [])
		},
		...(status === 'voided' ? [{ name: 'Voided', isReached: true, lines: voidedLines }] : [])
	]);

	const nextSendWords = $derived.by(() => {
		if (canRemindOn) {
			const today = EMAILED_TODAY_SENTENCES[remindWithheld === 'reminded_today' ? remindWithheld : 'emailed_today'];
			return `${today} You can send a reminder on ${formatCalendarDayThisYear(canRemindOn, timeZone)}.`;
		}
		return remindWithheld && remindWithheld !== 'emailed_today' && remindWithheld !== 'reminded_today'
			? REMIND_WITHHELD_WORDS[remindWithheld].sentence
			: '';
	});
	let isReminding = $state(false);
	let remindError = $state('');
	const reminderSent = actStatus();

	async function handleRemind() {
		remindError = '';
		reminderSent.clear();
		isReminding = true;
		try {
			await onRemind!();
			reminderSent.say(`Reminder on its way to ${clientName}.`);
		} catch (error_) {
			remindError = error_ instanceof Error ? error_.message : "We couldn't send the reminder. Try again.";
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
			error = error_ instanceof Error ? error_.message : "We couldn't download the signed Contract. Try again.";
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
			justAnswered = 'declined';
			isDeclineFormShown = false;
			declineReason = '';
		} catch (error_) {
			declineError = error_ instanceof Error ? error_.message : "We couldn't decline the request. Try again.";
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

	let isTakingBackShown = $state(false);
	let isTakeBackOpenerRefocused = $state(false);
	let takeBackError = $state('');

	function openTakingBack() {
		isTakeBackOpenerRefocused = false;
		takeBackError = '';
		isTakingBackShown = true;
	}

	function cancelTakingBack() {
		isTakeBackOpenerRefocused = true;
		isTakingBackShown = false;
	}

	async function handleTakeBack() {
		takeBackError = '';
		try {
			await onTakeBack!();
			isTakingBackShown = false;
		} catch (error_) {
			takeBackError = error_ instanceof Error ? error_.message : "We couldn't take the Contract back. Try again.";
		}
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

	// What an act leaves takes focus, since the form that held it has gone.
	const contractVoided = actStatus();
	let justAnswered = $state<'asked' | 'declined'>();

	function takeFocus(element: HTMLElement) {
		element.focus();
		justAnswered = undefined;
	}

	async function handleVoid() {
		voidError = '';
		try {
			await onVoid!();
			contractVoided.say('Contract voided');
		} catch (error_) {
			voidError = error_ instanceof Error ? error_.message : "We couldn't void the Contract. Try again.";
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
			justAnswered = 'asked';
			isVoidingShown = false;
		} catch (error_) {
			voidError = error_ instanceof Error ? error_.message : "We couldn't send the void request. Try again.";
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
	{#if contractVoided.message}
		<Notice variant="status" message={contractVoided.message} isFocusedOnAppear />
	{/if}
	{#if openRequest && status === 'signed'}
		{#if onDeclineVoidRequest}
			<section class="decision">
				<div class="decision-title">
					<Icon name="warning" size={20} />
					<Heading
						level={3}
						id="void-request-{openRequest.id}-heading"
						text="Void requested"
					/>
				</div>
				<p>
					<AskedBy staffId={openRequest.requestedBy} name={openRequest.requestedByName}>
						{#snippet when()}<time datetime={openRequest.createdAt}>{formatInstantThisYear(openRequest.createdAt, timeZone)}</time>{/snippet}
					</AskedBy>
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
					<p class="measure">{voidHref ? VOID_CONSEQUENCE_WITH_INVOICES : VOID_CONSEQUENCE}</p>
					<div class="decline" {@attach takeFocusInField} {@attach cancelOnEscape(cancelDeclineForm)} {@attach keepsTyped(() => `decline-void:${openRequest.id}`)}>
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
					</div>
				{:else}
					<p class="measure">{voidHref ? VOID_CONSEQUENCE_WITH_INVOICES : VOID_CONSEQUENCE}</p>
					<cluster-l>
						{#if voidHref}
							<Link href={voidHref} label="Void this Contract" variant="outline" />
						{:else if onVoid}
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
			<div role="status" tabindex="-1" {@attach justAnswered === 'asked' && takeFocus}>
				<p>Void requested. An Owner or an Admin will decide.</p>
				<AskedBy staffId={openRequest.requestedBy} name={openRequest.requestedBy === viewerId ? 'You' : openRequest.requestedByName}>
					{#snippet when()}<time datetime={openRequest.createdAt}>{formatInstantThisYear(openRequest.createdAt, timeZone)}</time>{/snippet}
				</AskedBy>
			</div>
		{/if}
	{/if}

	{#if status === 'signed'}
		{#each declinedVoidRequests as request, index (request.id)}
			<p
				role="status"
				tabindex="-1"
				{@attach justAnswered === 'declined' && index === declinedVoidRequests.length - 1 && takeFocus}
			>Void request declined: {request.declineReason}</p>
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
		{#if price}
			<div class="fee">
				<span class="fee-label">{priceLabel}</span>
				<span class="fee-value">{price}</span>
				{#if amountChangedAt}
					<span class="quiet"
						>Price changed <time datetime={amountChangedAt}>{formatActivityTimestamp(amountChangedAt, timeZone)}</time></span
					>
				{/if}
			</div>
		{:else if amountChangedAt}
			<div class="fee">
				<span class="quiet"
					>Price changed <time datetime={amountChangedAt}>{formatActivityTimestamp(amountChangedAt, timeZone)}</time></span
				>
			</div>
		{/if}
		{#each rows as row (row.label)}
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
				<Button label="Send a reminder" variant="secondary" onClick={handleRemind} loading={isReminding} />
			{/if}
			{#if hasSignedPdf && onDownloadPdf}
				<Button
					label="Download signed PDF"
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

	{#if reminderSent.message}
		<Notice variant="status" message={reminderSent.message} isFocusedOnAppear />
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

	{#if status === 'sent' && onTakeBack}
		<div class="last">
			{#if isTakingBackShown}
				<InPlaceConfirm
					heading="Take this Contract back?"
					consequence={TAKE_BACK_CONSEQUENCE}
					confirmLabel="Take it back"
					isRequest
					onConfirm={handleTakeBack}
					onCancel={cancelTakingBack}
					error={takeBackError}
				/>
			{:else}
				<Button
					label="Take this Contract back"
					variant="link"
					onClick={openTakingBack}
					focusOnAppearing={isTakeBackOpenerRefocused}
				/>
			{/if}
		</div>
	{/if}

	{#if isVoidOffered}
		<div class="last">
			{#if voidHref}
				<Link href={voidHref} label="Void this Contract" />
			{:else if isVoidingShown}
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
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		/* A long unbroken word in the reason must not widen the block. */
		.decline {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-2);
			inline-size: 100%;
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
			inline-size: 100%;
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.fee {
			display: grid;
			gap: var(--space-1);
			justify-items: start;
			padding-block-start: var(--space-3);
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
			inline-size: 100%;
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
