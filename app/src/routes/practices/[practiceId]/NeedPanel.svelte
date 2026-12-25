<script lang="ts">
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatCalendarDayNear, formatInstant } from '#lib/dates.js';
	import { remindContract } from '#lib/contract.js';
	import { formatAmount, invoiceReminderFacts, invoiceSentWords, paymentRecordedMessage, recordPayment, remindInvoice, type InvoiceReminding, type RecordPaymentInput } from '#lib/invoice.js';
	import { kindLabel } from '#lib/engagementRequest.js';
	import { dueLine, nameOnly, noDoulaFact, type Need } from '#lib/overview.js';
	import { CONNECT_STATUS_BADGES } from '#lib/payments.js';
	import type { ConnectHealth } from '#lib/practiceLanding.js';
	import { bookedMessage, bookOffer, type DecideOffer } from '#lib/offer.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import IconCircle from '#lib/components/atoms/IconCircle.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import OfferInbox from '#lib/components/organisms/OfferInbox.svelte';
	import RecordPaymentForm from '#lib/components/organisms/RecordPaymentForm.svelte';
	import BookDoulaButton from '#lib/components/molecules/BookDoulaButton.svelte';
	import PanelHeader from '#lib/components/molecules/PanelHeader.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import FindBackupDrawer from './on-call/FindBackupDrawer.svelte';
	import CoverGap from './CoverGap.svelte';
	import CantDo from './CantDo.svelte';
	import type { PracticeSession } from './+layout.js';
	import MessagesPanel from './MessagesPanel.svelte';
	import { waitingDetail } from '#lib/consultationRequest.js';
	import ConsultationRequestActs from './consultation-requests/ConsultationRequestActs.svelte';
	import ConsultationRequestBody from './consultation-requests/ConsultationRequestBody.svelte';
	import DismissRequestDrawer from './consultation-requests/DismissRequestDrawer.svelte';
	import { requestHeading, requestLine } from './consultation-requests/requestView.js';

	interface Properties {
		need: Need;
		practiceId: string;
		practiceName: string;
		timeZone: string;
		isOneDoula: boolean;
		/**
		An Owner or an Admin: the only readers who can put a Doula on call, find a backup or record a payment.
		*/
		canAct: boolean;
		session: PracticeSession;
		connect?: ConnectHealth;
		isFocusedOnAppear: boolean;
		onResolved: (id: string, message: string) => void;
		onReminded: () => void;
		onAnswerOffer: DecideOffer;
	}

	let {
		need,
		practiceId,
		practiceName,
		timeZone,
		isOneDoula,
		canAct,
		session,
		connect,
		isFocusedOnAppear,
		onResolved,
		onReminded,
		onAnswerOffer
	}: Properties = $props();

	const base = $derived({ practiceId });
	const engagementHref = (engagementId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', { ...base, engagementId });
	const clientHref = (clientId: string) => resolve('/practices/[practiceId]/clients/[clientId]', { ...base, clientId });
	const onCallHref = $derived(resolve('/practices/[practiceId]/on-call', base));
	const staffHref = $derived(resolve('/practices/[practiceId]/staff', base));
	const paymentsHref = $derived(resolve('/practices/[practiceId]/settings/payments', base));
	const day = (value: string) => formatCalendarDayNear(value, timeZone);

	let remindError = $state('');
	let isReminding = $state(false);
	let remindedContracts = $state<string[]>([]);

	// What an Invoice said once reminded, in place of what the page read.
	let remindedInvoices = $state.raw<Record<string, InvoiceReminding>>({});

	const remindOfContract = (engagementId: string, contractId: string) =>
		remind(async () => {
			await remindContract(apiFetchWithSession, practiceId, engagementId);
			remindedContracts = [...remindedContracts, contractId];
		});

	const remindOfInvoice = (invoiceId: string) =>
		remind(async () => {
			remindedInvoices = { ...remindedInvoices, [invoiceId]: await remindInvoice(apiFetchWithSession, practiceId, invoiceId) };
		});

	async function remind(send: () => Promise<void>) {
		isReminding = true;
		remindError = '';
		try {
			await send();
			onReminded();
		} catch (error_) {
			remindError = error_ instanceof Error ? error_.message : "We couldn't send the reminder. Try again.";
		} finally {
			isReminding = false;
		}
	}

	const connectStatus = $derived(connect && connect.status !== 'not_connected' ? CONNECT_STATUS_BADGES[connect.status] : undefined);

	const BILLING_LINKS: Partial<Record<Extract<Need, { kind: 'billing' }>['source'], string>> = {
		charge: 'Claim charges',
		check: 'Payer'
	};

	function billingHref(current: Extract<Need, { kind: 'billing' }>): string {
		if (current.source === 'task') {
			return resolve('/practices/[practiceId]/enrollment-tasks/[taskId]', { ...base, taskId: current.key });
		}
		if (current.source === 'rejection' || (current.source === 'date' && !current.staffId)) return resolve('/practices/[practiceId]/settings/billing-setup', base);
		if (current.source === 'charge') return resolve('/practices/[practiceId]/settings/claim-charges', base);
		if (current.source === 'check') return `${engagementHref(current.key)}#payer`;
		return resolve('/practices/[practiceId]/staff/[staffId]/program-enrollments', { ...base, staffId: current.staffId! });
	}

	const now = new Date();
	const weeksLine = $derived(dueLine(need.dueDate, timeZone, now));

	let bookError = $state('');

	async function book(offerId: string, name: string) {
		await bookOffer(apiFetchWithSession, practiceId, offerId);
		onResolved(need.id, bookedMessage(name));
	}

	let isRecording = $state(false);
	let isBackupOpen = $state(false);
	let isDismissingRequest = $state(false);

	async function confirmPayment(invoice: Extract<Need, { kind: 'invoice' }>['invoice'], input: RecordPaymentInput) {
		await recordPayment(apiFetchWithSession, practiceId, invoice.id, input);
		isRecording = false;
		onResolved(need.id, paymentRecordedMessage(invoice.amountCents, input.method, input.paidOn));
	}
</script>

{#snippet leadOf(isLarge: boolean)}
	{#if 'person' in need.lead}
		<Avatar personId={isOneDoula ? need.lead.person.id : undefined} size={isLarge ? 'lg' : 'md'} />
	{:else}
		<IconCircle icon={need.lead.icon} tone={need.tone} size={isLarge ? 'lg' : 'md'} />
	{/if}
{/snippet}

{#snippet lead()}{@render leadOf(true)}{/snippet}

{#snippet recordLink(href: string, label = 'Open record')}
	<Link {href} {label} variant="outline" />
{/snippet}

{#snippet facts(items: (RecordFact | false | undefined)[])}
	<RecordFacts facts={items.filter((fact): fact is RecordFact => Boolean(fact))} />
{/snippet}

<stack-l space="var(--space-6)">
	{#if need.kind === 'messages'}
		{#snippet open()}{@render recordLink(clientHref(need.clientId))}{/snippet}
		<PanelHeader name={need.name} line={weeksLine ?? need.status} {lead} actions={open} {isFocusedOnAppear} />
		<MessagesPanel
			{practiceId}
			engagementId={need.engagementId}
			firstName={nameOnly(need.name).firstName}
			{timeZone}
			allMessagesHref="{engagementHref(need.engagementId)}#messages"
			onReplied={() => onResolved(need.id, 'Reply sent')}
		/>
	{:else if need.kind === 'invoice'}
		{@const invoice = need.invoice}
		{@const reminding = remindedInvoices[invoice.id] ?? invoice}
		{#snippet open()}{@render recordLink(`${engagementHref(invoice.engagementId)}#invoice-${invoice.id}`, 'Open record')}{/snippet}
		<PanelHeader
			name={need.name}
			line={weeksLine ?? `Invoice ${invoice.reference}`}
			badge={{ label: need.status, variant: 'error', icon: 'receipt' }}
			{lead}
			{isFocusedOnAppear}
		/>
		{@render facts([
			{ label: 'Amount', icon: 'receipt', value: formatAmount(invoice.amountCents), tone: 'overdue' },
			{ label: 'Sent', icon: 'paper-plane-tilt', value: invoiceSentWords(invoice, timeZone) },
			{ label: 'Due', icon: 'calendar-blank', value: `Due ${day(invoice.dueOn)}`, tone: 'overdue' },
			...invoiceReminderFacts(reminding, timeZone, canAct)
		])}
		{#if remindError}<Notice variant="error" message={remindError} />{/if}
		<div class="acts">
			{#if canAct && invoice.status === 'open' && !invoice.paymentProcessing}
				<Button label="Record payment" onClick={() => (isRecording = true)} />
				{#if reminding.canRemind}
					<Button
						label={`Remind ${nameOnly(need.name).firstName}`}
						variant="secondary"
						loading={isReminding}
						onClick={() => remindOfInvoice(invoice.id)}
					/>
				{/if}
			{/if}
			{@render open()}
		</div>
		<Drawer
			bind:open={() => isRecording, (value) => (isRecording = value)}
			heading="Record payment"
			description="{need.name}, {formatAmount(invoice.amountCents)}"
			initialFocus="first-field"
		>
			{#if isRecording}
				<RecordPaymentForm
					keeps="record-payment:{invoice.id}"
					label="Record payment"
					amountCents={invoice.amountCents}
					dateLabel="Date received"
					dateMissingMessage="Enter the date the payment was received"
					practiceTimezone={timeZone}
					onConfirm={(input) => confirmPayment(invoice, input)}
					onCancel={() => (isRecording = false)}
				/>
			{/if}
		</Drawer>
	{:else if need.kind === 'contract'}
		{@const contract = need.contract}
		<PanelHeader
			name={need.name}
			line={weeksLine ?? `${kindLabel(contract.engagementKind)} Contract`}
			badge={{ label: 'Unsigned', variant: 'warning', icon: 'signature' }}
			{lead}
			{isFocusedOnAppear}
		/>
		{@render facts([
			{ label: 'Sent', icon: 'paper-plane-tilt', value: `Sent ${day(contract.steppedOn)}` },
			contract.openedOn
				? { label: 'Opened', icon: 'eye', value: `Opened ${day(contract.openedOn)}` }
				: { label: 'Opened', icon: 'eye', value: 'Not opened' },
			contract.remindedOn || remindedContracts.includes(contract.contractId)
				? { label: 'Reminder', icon: 'signature', value: `Reminded ${contract.remindedOn ? day(contract.remindedOn) : 'today'}` }
				: false
		])}
		{#if remindError}<Notice variant="error" message={remindError} />{/if}
		<div class="acts">
			{#if contract.canRemind && !remindedContracts.includes(contract.contractId)}
				<Button
					label={`Remind ${nameOnly(need.name).firstName}`}
					loading={isReminding}
					onClick={() => remindOfContract(contract.engagementId, contract.contractId)}
				/>
			{/if}
			{@render recordLink(`${engagementHref(contract.engagementId)}#contract`, 'Open contract')}
		</div>
	{:else if need.kind === 'request'}
		{@const request = need.request}
		<PanelHeader
			name={need.name}
			line={`${kindLabel(request.kind)}${request.dueDate ? `, due ${day(request.dueDate)}` : ''}`}
			badge={{ label: 'New request', variant: 'accent', icon: 'tray' }}
			{lead}
			{isFocusedOnAppear}
		/>
		{@render facts([
			{ label: 'Asked by', icon: 'tray', value: `Asked by ${request.requestedByName}, ${formatInstant(request.requestedAt, timeZone)}` }
		])}
		<div class="acts">
			<Link
				href={resolve('/practices/[practiceId]/engagement-requests/[requestId]', { ...base, requestId: request.requestId })}
				label="Review request"
				variant="outline"
			/>
		</div>
	{:else if need.kind === 'consultation'}
		{@const request = waitingDetail(need.request)}
		{#snippet requestActs()}
			<ConsultationRequestActs
				{practiceId}
				{request}
				onDismiss={() => (isDismissingRequest = true)}
				onReplyChanged={(message) => onResolved(need.id, message)}
			/>
		{/snippet}
		<PanelHeader name={requestHeading(request)} line={requestLine(request, timeZone, now)} {lead} actions={requestActs} {isFocusedOnAppear} />
		<ConsultationRequestBody {practiceId} {request} {timeZone} {now} />
		<DismissRequestDrawer
			bind:open={isDismissingRequest}
			{practiceId}
			{request}
			onDismissed={() => onResolved(need.id, 'Request dismissed')}
		/>
	{:else if need.kind === 'cover'}
		{@const window = need.window}
		{#snippet openBirth()}{@render recordLink(engagementHref(need.engagementId), 'Open record')}{/snippet}
		<PanelHeader
			name={need.name}
			line={weeksLine}
			badge={{ label: window.noDoula ? 'No Doula' : 'Nobody on call', variant: 'warning', icon: 'warning' }}
			{lead}
			actions={openBirth}
			{isFocusedOnAppear}
		/>
		{#if need.noDoula}
			{@render facts([{ label: 'Reason', icon: 'user-plus', value: noDoulaFact(need.noDoula, timeZone) }])}
		{/if}
		{#key window.gaps.map((gap) => `${gap.id}${gap.coveringStaffId ?? ''}`).join(',')}
		<CoverGap
			{session}
			{practiceId}
			engagementId={need.engagementId}
			clientName={need.name}
			dueDate={window.dueDate}
			description={weeksLine}
			onDone={(message) => onResolved(need.id, message)}
		/>
		{/key}
	{:else if need.kind === 'covering'}
		<PanelHeader name={need.name} line={need.status} {lead} {isFocusedOnAppear} />
		<CantDo {practiceId} engagementId={need.engagementId} {timeZone} />
		<div class="acts">{@render recordLink(`${engagementHref(need.engagementId)}#on-call`)}</div>
	{:else if need.kind === 'cantDo'}
		{@const request = need.request}
		{#snippet openWork()}{@render recordLink(engagementHref(request.engagementId), 'Open record')}{/snippet}
		{#snippet addDoula()}
			<Link href={`${engagementHref(request.engagementId)}#add-doula`} label="Add a Doula" variant="pill" />
		{/snippet}
		<PanelHeader name={need.name} line={weeksLine} {lead} actions={openWork} {isFocusedOnAppear} />
		<CantDo
			{practiceId}
			engagementId={request.engagementId}
			{timeZone}
			add={addDoula}
			onAnswered={(message) => onResolved(need.id, message)}
			onTakenBack={() => onResolved(need.id, 'Taken back')}
		/>
	{:else if need.kind === 'away'}
		<PanelHeader
			name={need.name}
			badge={{ label: 'No backup', variant: 'warning', icon: 'warning' }}
			{lead}
			{isFocusedOnAppear}
		/>
		{@render facts(
			need.gaps.map((gap) => ({
				label: `Birth: ${gap.clientName}`,
				icon: 'phone-x' as const,
				value: gap.clientName,
				href: engagementHref(gap.engagementId)
			}))
		)}
		<div class="acts">
			{#if isOneDoula && canAct && need.births.length > 0}
				<Button label="Find a backup" onClick={() => (isBackupOpen = true)} />
			{:else}
				{@render recordLink(onCallHref, 'Find a backup')}
			{/if}
		</div>
		{#if isOneDoula && canAct && need.births.length > 0}
			<FindBackupDrawer
				bind:open={isBackupOpen}
				{practiceId}
				start={need.days.from}
				end={need.days.to}
				births={need.births}
				fetcher={apiFetchWithSession}
				onDone={() => onResolved(need.id, 'Offer sent')}
			/>
		{/if}
	{:else if need.kind === 'noDoula'}
		{@const item = need.item}
		<PanelHeader name={need.name} line={kindLabel(item.kind)} badge={{ label: 'No Doula', variant: 'warning', icon: 'warning' }} {lead} {isFocusedOnAppear} />
		{@render facts([
			{
				label: 'Reason',
				icon: 'user-plus',
				value: noDoulaFact(item, timeZone)
			}
		])}
		<div class="acts">{@render recordLink(`${engagementHref(item.engagementId)}#offers`, 'Offer to a Doula')}</div>
	{:else if need.kind === 'familyPick'}
		{@const pick = need.pick}
		{@const isDayPassed = pick.state === 'day_passed'}
		{@const offersHref = `${engagementHref(pick.engagementId)}#offers`}
		<PanelHeader
			name={need.name}
			line={weeksLine ?? kindLabel(pick.kind)}
			badge={isDayPassed ? undefined : { label: 'Nobody booked', variant: 'warning', icon: 'warning' }}
			{lead}
			{isFocusedOnAppear}
		/>
		{@render facts([
			pick.doulaName ? { label: "Family's pick", icon: 'hand-heart', value: pick.state === 'not_available' ? need.status : `Picked ${pick.doulaName}` } : false,
			{ label: 'Day', icon: 'calendar-blank', value: isDayPassed ? need.status : `Family decides by ${day(pick.familyDecidesBy)}` }
		])}
		{#if bookError}<Notice variant="error" message={bookError} />{/if}
		<div class="acts">
			{#if pick.offerId && pick.doulaName}
				{@const { offerId, doulaName } = pick}
				<BookDoulaButton name={doulaName} isPrimary onBook={() => book(offerId, doulaName)} bind:error={bookError} />
				{@render recordLink(offersHref, 'Open Offers')}
			{:else}
				<Link href={offersHref} label="Open Offers" variant="start" />
			{/if}
		</div>
	{:else if need.kind === 'offer'}
		<PanelHeader name={need.name} line={`Due ${day(need.offer.dueDate)}`} {lead} {isFocusedOnAppear} />
		<OfferInbox
			offers={[need.offer]}
			onDecide={onAnswerOffer}
			{practiceName}
			{timeZone}
			{engagementHref}
		/>
	{:else if need.kind === 'billing'}
		<PanelHeader name={need.name} line={need.status} {lead} {isFocusedOnAppear} />
		<div class="acts">{@render recordLink(billingHref(need), BILLING_LINKS[need.source] ?? 'Open')}</div>
	{:else if need.kind === 'connect'}
		<PanelHeader
			name={need.name}
			line={need.status}
			badge={connectStatus ? { label: connectStatus.label, variant: connectStatus.variant } : undefined}
			{lead}
			{isFocusedOnAppear}
		/>
		{#if connect?.status === 'not_connected'}
			{@render facts([
				need.isOwner
					? { label: 'Takes', icon: 'clock', value: 'About 15 minutes' }
					: { label: 'Who', icon: 'identification-card', value: 'A Practice Owner connects Stripe' }
			])}
			{#if need.isOwner}
				<div class="acts"><Link href={paymentsHref} label="Set up card payments" variant="start" /></div>
			{/if}
		{:else if connect}
			<div class="acts">{@render recordLink(paymentsHref, 'Getting paid')}</div>
		{/if}
	{:else if need.kind === 'invitations'}
		<PanelHeader name={need.name} line={need.status} {lead} {isFocusedOnAppear} />
		<div class="acts">{@render recordLink(staffHref, 'Manage staff')}</div>
	{/if}
</stack-l>

<style>
	@layer components {
		.acts {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-3);
		}
	}
</style>
