<script lang="ts">
	import { connectionOr } from '#lib/formErrors.js';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { triggerBlobDownload } from '#lib/blobDownload.js';
	import {
		careWhen,
		contractStatusWord,
		contractStepper,
		daysWaitingWords,
		declineContractVoidRequest,
		downloadSignedContractPdf,
		ERASURE_VOID_WORDS,
		isVoidRequestReasonTooLong,
		REMIND_WITHHELD_WORDS,
		remindContract,
		signedContractFilename,
		signedPdfDownloadedWords,
		VOID_REQUEST_REASON_LIMIT,
		voidContract,
		daysAgoWords,
		type AwaitingVoidRequest,
		type ContractListItem
	} from '#lib/contract.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import { namedDoulas } from '#lib/doulaNames.js';
	import { kindLabel, NO_DOULA_YET_LABEL } from '#lib/engagementRequest.js';
	import { formatAmount } from '#lib/invoice.js';
	import { FORMER_COLLEAGUE } from '#lib/personName.js';
	import { dayIn } from '#lib/zonedTime.js';
	import AskedBy from '#lib/components/molecules/AskedBy.svelte';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import { VOID_CONSEQUENCE } from '#lib/components/molecules/ContractStatus.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import PanelHeader from '#lib/components/molecules/PanelHeader.svelte';
	import StaffName from '#lib/components/molecules/StaffName.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';

	let {
		contract,
		request,
		timeZone,
		avatarId,
		isFeeShown,
		isWhoShown,
		isDoulaShown,
		decided = '',
		onReminded,
		onDecided
	}: {
		/**
		 * Absent for a void request whose Contract is on a page of the list not yet read.
		 */
		contract?: ContractListItem;
		/**
		 * The open void request on this Contract, with the two answers an Owner or an Admin gives it.
		 */
		request?: AwaitingVoidRequest;
		timeZone: string;
		/**
		 * The id that colors the Avatar; left out, the circle is neutral.
		 */
		avatarId?: string;
		isFeeShown: boolean;
		/**
		 * Whether someone else could have taken the step, so who took it is a fact worth saying.
		 */
		isWhoShown: boolean;
		isDoulaShown: boolean;
		/**
		 * What the last answer to a void request said, kept after the request leaves the list.
		 */
		decided?: string;
		onReminded: (contract: ContractListItem, reminded: Awaited<ReturnType<typeof remindContract>>) => void;
		onDecided: (message: string) => Promise<void>;
	} = $props();

	const REMIND_FAILED = "The reminder didn't send.";
	const PDF_FAILED = "The Signed PDF didn't download.";

	let isReminding = $state(false);
	let isDownloading = $state(false);
	let refusal = $state('');
	let done = $state('');
	let answering = $state<'void' | 'decline' | undefined>();
	let isOpenerRefocused = $state(false);
	let answerError = $state('');

	const clientName = $derived(contract?.clientName ?? request?.clientName ?? '');
	const engagementId = $derived(contract?.engagementId ?? request?.engagementId ?? '');
	const formatDay = (day: string) => formatCalendarDayNear(day, timeZone);

	const badge = $derived.by((): { label: string; variant: 'warning' | 'accent' | 'success' | 'neutral' } | undefined => {
		if (request || contract?.voidRequested) return { label: 'Void requested', variant: 'warning' };
		if (!contract) return undefined;
		const variants = { draft: 'warning', sent: 'accent', signed: 'success', voided: 'neutral' } as const;
		return { label: contractStatusWord(contract.status), variant: variants[contract.status] };
	});

	const engagementHref = $derived(
		`${resolve('/practices/[practiceId]/engagements/[engagementId]', {
			practiceId: page.params.practiceId!,
			engagementId
		})}#${request ? `void-request-${request.requestId}` : `contract-${contract?.contractId}`}`
	);

	const voidHref = $derived(
		resolve('/practices/[practiceId]/engagements/[engagementId]/void-contract', { practiceId: page.params.practiceId!, engagementId })
	);

	const canDownload = $derived(contract?.status === 'signed' && contract.hasSignedPdf);

	const facts = $derived.by((): RecordFact[] => {
		if (!contract) return [];
		const step = contractStepper(contract);
		const when = contract.status === 'draft' ? `Made ${formatDay(contract.steppedOn)}` : `${contractStatusWord(contract.status)} ${formatDay(contract.steppedOn)}`;
		const by = contract.voidedByErasure ? `, ${ERASURE_VOID_WORDS.charAt(0).toLowerCase()}${ERASURE_VOID_WORDS.slice(1)}` : (isWhoShown && step ? `, by ${step.name}` : '');
		const { lead, day } = careWhen(contract, timeZone, formatDay);
		const list: RecordFact[] = [
			{ label: 'Status', icon: 'file-text', value: `${when}${by}`, datetime: contract.steppedOn }
		];
		if (contract.status === 'sent') {
			list.push(
				{
					label: 'Waiting',
					icon: 'clock-counter-clockwise',
					value: contract.daysWaiting ? `Waiting ${daysWaitingWords(contract.daysWaiting)}` : 'Sent today'
				},
				{
					label: 'Opened',
					icon: 'eye',
					value: contract.openedOn ? `Opened ${formatDay(contract.openedOn)}` : 'Not opened',
					datetime: contract.openedOn
				}
			);
			const { remindedOn } = contract;
			if (remindedOn) {
				const isToday = remindedOn === dayIn(new Date(), timeZone);
				list.push({ label: 'Reminded', icon: 'chat-circle', value: isToday ? 'Reminded today' : `Reminded ${formatDay(remindedOn)}`, datetime: remindedOn });
			}
		}
		list.push({
			label: 'Care',
			icon: 'calendar-blank',
			value: day ? `${kindLabel(contract.engagementKind)}, ${lead.toLowerCase()} ${day}` : kindLabel(contract.engagementKind)
		});
		if (isFeeShown && contract.amountCents !== undefined) {
			list.push({ label: 'Price', icon: 'coins', value: formatAmount(contract.amountCents) });
		}
		if (isDoulaShown) {
			list.push(contract.doulaNames?.length ? { label: 'Doula', rich: doulaFact } : { label: 'Doula', value: NO_DOULA_YET_LABEL });
		}
		return list;
	});

	const remindAgainOn = $derived(contract?.status === 'sent' && !contract.canRemind ? contract.canRemindOn : undefined);
	const withheld = $derived.by((): { sentence: string; link?: string } | undefined => {
		if (!contract || contract.status !== 'sent' || contract.canRemind || contract.canRemindOn) return;
		if (contract.remindWithheld && contract.remindWithheld !== 'emailed_today' && contract.remindWithheld !== 'reminded_today') {
			const words = REMIND_WITHHELD_WORDS[contract.remindWithheld];
			return { sentence: words.sentence, ...('toEngagement' in words && { link: words.label }) };
		}
	});

	async function remind() {
		if (!contract) return;
		isReminding = true;
		refusal = '';
		done = '';
		try {
			const reminded = await remindContract(apiFetchWithSession, page.params.practiceId!, contract.engagementId);
			onReminded(contract, reminded);
			done = `Reminder on its way to ${contract.clientName}.`;
		} catch (error_) {
			refusal = error_ instanceof Error ? error_.message : REMIND_FAILED;
		} finally {
			isReminding = false;
		}
	}

	async function download() {
		if (!contract) return;
		isDownloading = true;
		refusal = '';
		done = '';
		try {
			triggerBlobDownload(
				await downloadSignedContractPdf(apiFetchWithSession, page.params.practiceId!, contract.engagementId),
				signedContractFilename(contract.clientName)
			);
			done = signedPdfDownloadedWords(contract.clientName);
		} catch (error) {
			refusal = connectionOr(error, PDF_FAILED);
		} finally {
			isDownloading = false;
		}
	}

	function startAnswering(kind: 'void' | 'decline') {
		isOpenerRefocused = false;
		answerError = '';
		answering = kind;
	}

	function stopAnswering() {
		isOpenerRefocused = true;
		answerError = '';
		answering = undefined;
	}

	async function confirmVoid() {
		answerError = '';
		try {
			await voidContract(apiFetchWithSession, page.params.practiceId!, engagementId);
		} catch (error_) {
			answerError = error_ instanceof Error ? error_.message : "We couldn't void the Contract. Try again.";
			return;
		}
		answering = undefined;
		await onDecided(`${clientName}’s Contract is void.`);
	}

	async function confirmDecline(reason: string) {
		answerError = '';
		if (!reason.trim()) {
			answerError = 'Enter why this request is being declined';
			return;
		}
		if (isVoidRequestReasonTooLong(reason)) {
			answerError = `Use ${VOID_REQUEST_REASON_LIMIT} characters or fewer for the reason`;
			return;
		}
		try {
			await declineContractVoidRequest(apiFetchWithSession, page.params.practiceId!, engagementId, request!.requestId, reason);
		} catch (error_) {
			answerError = error_ instanceof Error ? error_.message : "We couldn't decline the request. Try again.";
			return;
		}
		answering = undefined;
		await onDecided('Void request declined.');
	}
</script>

{#snippet doulaFact()}
	<cluster-l space="var(--space-2)">
		{#each namedDoulas(contract!.doulaNames!, contract!.doulaIds) as doula (doula.id)}
			<StaffName staffId={doula.id} name={doula.name} />
		{/each}
	</cluster-l>
{/snippet}

<stack-l space="var(--space-group)">
	<PanelHeader name={clientName} line={contract ? kindLabel(contract.engagementKind) : undefined} {badge}>
		{#snippet lead()}
			<Avatar size="lg" personId={avatarId} />
		{/snippet}
	</PanelHeader>

	{#if decided}
		<Notice variant="status" message={decided} />
	{/if}
	{#if refusal}
		<Notice variant="error" message={refusal} />
	{/if}
	{#if done}
		<Notice variant="status" message={done} isFocusedOnAppear />
	{/if}

	{#if request}
		<stack-l space="var(--space-related)">
			<AskedBy staffId={request.requestedById} name={request.requestedByName} roles={request.requestedByRoles}>
				{#snippet when()}{daysAgoWords(request.daysAgo)}{/snippet}
			</AskedBy>
			<p class="words">{request.reason}</p>
			{#if answering === 'void'}
				<InPlaceConfirm
					heading="Void this Contract for good?"
					consequence={VOID_CONSEQUENCE}
					confirmLabel="Void this Contract"
					onConfirm={confirmVoid}
					onCancel={stopAnswering}
					error={answerError}
				/>
			{:else if answering === 'decline'}
				<InPlaceConfirm
					heading="Decline this request?"
					consequence={request.requestedByName === FORMER_COLLEAGUE ? 'Say why. The reason stays on the Contract.' : `Say why. ${request.requestedByName} reads it.`}
					confirmLabel="Decline"
					reason={{ label: 'Reason for declining', maxLength: VOID_REQUEST_REASON_LIMIT }}
					isRequest
					onConfirm={confirmDecline}
					onCancel={stopAnswering}
					error={answerError}
				/>
			{:else}
				<cluster-l space="var(--space-related)">
					{#if request.hasOpenInvoices}
						<Link href={voidHref} label="Void this Contract" variant="outline" />
					{:else}
						<Button label="Void this Contract" variant="destructive" onClick={() => startAnswering('void')} focusOnAppearing={isOpenerRefocused} />
					{/if}
					<Button label="Decline" variant="secondary" onClick={() => startAnswering('decline')} />
				</cluster-l>
			{/if}
		</stack-l>
	{/if}

	{#if contract}
		<RecordFacts {facts} isPacked />
	{/if}

	<cluster-l space="var(--space-related)">
		{#if contract?.canRemind}
			<Button label="Send a reminder" loading={isReminding} onClick={remind} />
		{:else if remindAgainOn}
			<Button label="Remind again {formatDay(remindAgainOn)}" ariaDisabled />
		{/if}
		{#if canDownload}
			<Button label="Download signed PDF" variant="secondary" loading={isDownloading} onClick={download} />
		{/if}
		<Link href={engagementHref} label="Open record" variant="outline" />
	</cluster-l>

	{#if withheld}
		<stack-l space="var(--space-related)">
			<p class="reason">{withheld.sentence}</p>
			{#if withheld.link}
				<Link href={engagementHref} label={withheld.link} />
			{/if}
		</stack-l>
	{/if}
</stack-l>

<style>
	@layer components {
		.reason,
		.words {
			margin: 0;
			max-inline-size: var(--measure);
		}

		.reason {
			color: var(--color-on-surface-muted);
		}

		.words {
			overflow-wrap: anywhere;
		}
	}
</style>
