<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { triggerBlobDownload } from '#lib/blobDownload.js';
	import {
		careWhen,
		contractStatusWord,
		contractStepper,
		daysWaitingWords,
		downloadSignedContractPdf,
		EMAILED_TODAY_WORDS,
		ERASURE_VOID_WORDS,
		REMIND_WITHHELD_WORDS,
		remindContract,
		signedContractFilename,
		signedPdfDownloadedWords,
		type ContractListItem
	} from '#lib/contract.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import { kindLabel, NO_DOULA_YET_LABEL } from '#lib/engagementRequest.js';
	import { formatAmount } from '#lib/invoice.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import PanelHeader from '#lib/components/molecules/PanelHeader.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';

	let {
		contract,
		timeZone,
		avatarId,
		isFeeShown,
		isWhoShown,
		isDoulaShown,
		onReminded
	}: {
		contract: ContractListItem;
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
		onReminded: (contract: ContractListItem, reminded: Awaited<ReturnType<typeof remindContract>>) => void;
	} = $props();

	const REMIND_FAILED = 'The reminder did not send.';
	const PDF_FAILED = 'The Signed PDF did not download.';

	let isReminding = $state(false);
	let isDownloading = $state(false);
	let refusal = $state('');
	let done = $state('');

	const nameParts = $derived(contract.clientName.trim().split(/\s+/));
	const firstName = $derived(nameParts[0] ?? '');
	const lastName = $derived(nameParts.length > 1 ? nameParts.at(-1)! : '');
	const formatDay = (day: string) => formatCalendarDayNear(day, timeZone);

	const badge = $derived.by((): { label: string; variant: 'warning' | 'accent' | 'success' | 'neutral' } => {
		if (contract.voidRequested) return { label: 'Void requested', variant: 'warning' };
		const label = contractStatusWord(contract.status);
		const variants = { draft: 'warning', sent: 'accent', signed: 'success', voided: 'neutral' } as const;
		return { label, variant: variants[contract.status] };
	});

	const engagementHref = $derived(
		`${resolve('/practices/[practiceId]/engagements/[engagementId]', {
			practiceId: page.params.practiceId!,
			engagementId: contract.engagementId
		})}#contract-${contract.contractId}`
	);

	const canDownload = $derived(contract.status === 'signed' && contract.hasSignedPdf);

	const facts = $derived.by((): RecordFact[] => {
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
			if (contract.remindedOn) {
				list.push({ label: 'Reminded', icon: 'chat-circle', value: `Reminded ${formatDay(contract.remindedOn)}`, datetime: contract.remindedOn });
			}
		}
		list.push({
			label: 'Care',
			icon: 'calendar-blank',
			value: day ? `${kindLabel(contract.engagementKind)}, ${lead.toLowerCase()} ${day}` : kindLabel(contract.engagementKind)
		});
		if (isFeeShown && contract.amountCents !== undefined) {
			list.push({ label: 'Fee', icon: 'coins', value: formatAmount(contract.amountCents) });
		}
		if (isDoulaShown) {
			list.push({
				label: 'Doula',
				icon: 'users',
				names: contract.doulaNames?.length ? contract.doulaNames : [NO_DOULA_YET_LABEL]
			});
		}
		return list;
	});

	const withheld = $derived.by((): { sentence: string; link?: string } | undefined => {
		if (contract.status !== 'sent' || contract.canRemind) return;
		if (contract.canRemindOn) {
			return { sentence: `${EMAILED_TODAY_WORDS.sentence} You can remind again ${formatDay(contract.canRemindOn)}.` };
		}
		if (contract.remindWithheld && contract.remindWithheld !== 'emailed_today') {
			const words = REMIND_WITHHELD_WORDS[contract.remindWithheld];
			return { sentence: words.sentence, ...('toEngagement' in words && { link: words.label }) };
		}
	});

	async function remind() {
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
		isDownloading = true;
		refusal = '';
		done = '';
		try {
			triggerBlobDownload(
				await downloadSignedContractPdf(apiFetchWithSession, page.params.practiceId!, contract.engagementId),
				signedContractFilename(contract.clientName)
			);
			done = signedPdfDownloadedWords(contract.clientName);
		} catch {
			refusal = PDF_FAILED;
		} finally {
			isDownloading = false;
		}
	}
</script>

<stack-l space="var(--space-group)">
	<PanelHeader name={contract.clientName} line={kindLabel(contract.engagementKind)} {badge}>
		{#snippet lead()}
			<Avatar {firstName} {lastName} size="xl" personId={avatarId} />
		{/snippet}
	</PanelHeader>

	{#if refusal}
		<Notice variant="error" message={refusal} />
	{/if}
	{#if done}
		<Notice variant="status" message={done} isFocusedOnAppear />
	{/if}

	<RecordFacts {facts} isPacked />

	<cluster-l space="var(--space-related)">
		{#if contract.canRemind}
			<Button label="Send a reminder" loading={isReminding} onClick={remind} />
		{/if}
		{#if canDownload}
			<Button label="Download signed Contract (PDF)" variant="secondary" loading={isDownloading} onClick={download} />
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
		.reason {
			margin: 0;
			max-inline-size: var(--measure);
			color: var(--color-on-surface-muted);
		}
	}
</style>
