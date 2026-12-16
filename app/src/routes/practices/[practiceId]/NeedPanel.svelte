<script lang="ts">
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatCalendarDay, formatCalendarDayThisYear, formatInstant } from '#lib/dates.js';
	import { remindContract } from '#lib/contract.js';
	import { formatAmount } from '#lib/invoice.js';
	import { kindLabel } from '#lib/engagementRequest.js';
	import { nameOnly, type Need } from '#lib/overview.js';
	import { CONNECT_STATUS_BADGES } from '#lib/payments.js';
	import type { ConnectHealth } from '#lib/practiceLanding.js';
	import { decideOffer, type DecisionOutcome } from '#lib/offer.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import IconCircle from '#lib/components/atoms/IconCircle.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import OfferInbox from '#lib/components/organisms/OfferInbox.svelte';
	import PanelHeader from '#lib/components/molecules/PanelHeader.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import MessagesPanel from './MessagesPanel.svelte';

	interface Properties {
		need: Need;
		practiceId: string;
		practiceName: string;
		timeZone: string;
		isOneDoula: boolean;
		connect?: ConnectHealth;
		isFocusedOnAppear: boolean;
		onResolved: (id: string, message: string) => void;
		onReminded: (contractId: string) => void;
		onDecided: () => Promise<void>;
		offerOutcome: DecisionOutcome | undefined;
	}

	let {
		need,
		practiceId,
		practiceName,
		timeZone,
		isOneDoula,
		connect,
		isFocusedOnAppear,
		onResolved,
		onReminded,
		onDecided,
		offerOutcome = $bindable()
	}: Properties = $props();

	const base = $derived({ practiceId });
	const engagementHref = (engagementId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', { ...base, engagementId });
	const clientHref = (clientId: string) => resolve('/practices/[practiceId]/clients/[clientId]', { ...base, clientId });
	const onCallHref = $derived(resolve('/practices/[practiceId]/on-call', base));
	const staffHref = $derived(resolve('/practices/[practiceId]/staff', base));
	const paymentsHref = $derived(resolve('/practices/[practiceId]/settings/payments', base));
	const day = (value: string) => formatCalendarDayThisYear(value, timeZone);

	let remindError = $state('');
	let isReminding = $state(false);
	let remindedContracts = $state<string[]>([]);

	async function remind(engagementId: string, contractId: string) {
		isReminding = true;
		remindError = '';
		try {
			await remindContract(apiFetchWithSession, practiceId, engagementId);
			remindedContracts = [...remindedContracts, contractId];
			onReminded(contractId);
		} catch (error_) {
			remindError = error_ instanceof Error ? error_.message : 'We could not send the reminder.';
		} finally {
			isReminding = false;
		}
	}

	function personLead(person: { name: string; id: string }, isColored: boolean) {
		return { ...nameOnly(person.name), personId: isColored ? person.id : undefined };
	}

	const connectStatus = $derived(connect && connect.status !== 'not_connected' ? CONNECT_STATUS_BADGES[connect.status] : undefined);

	function billingHref(current: Extract<Need, { kind: 'billing' }>): string {
		if (current.source === 'task') {
			return resolve('/practices/[practiceId]/enrollment-tasks/[taskId]', { ...base, taskId: current.key });
		}
		if (current.source === 'rejection') return resolve('/practices/[practiceId]/settings/billing-setup', base);
		return resolve('/practices/[practiceId]/staff/[staffId]/program-enrollments', { ...base, staffId: current.staffId! });
	}

	function ownerAsk(isOwner: boolean): string {
		return isOwner
			? 'Clients cannot pay you by card yet. To take card payments, connect Stripe. It takes about fifteen minutes, and then Stripe reviews your details.'
			: 'Clients cannot pay this Practice by card yet. A Practice Owner has to connect Stripe.';
	}
</script>

{#snippet leadOf(isLarge: boolean)}
	{#if 'person' in need.lead}
		{@const lead = personLead(need.lead.person, isOneDoula)}
		<Avatar firstName={lead.firstName} lastName={lead.lastName} personId={lead.personId} size={isLarge ? 'lg' : 'md'} />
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
		<PanelHeader name={need.name} line={need.status} {lead} actions={open} {isFocusedOnAppear} />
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
		{#snippet open()}{@render recordLink(`${engagementHref(invoice.engagementId)}#invoices`, 'Open invoice')}{/snippet}
		<PanelHeader
			name={need.name}
			line={`Invoice ${invoice.reference}`}
			badge={{ label: need.status, variant: 'error', icon: 'receipt' }}
			{lead}
			{isFocusedOnAppear}
		/>
		{@render facts([
			{ label: 'Amount', icon: 'receipt', value: formatAmount(invoice.amountCents), tone: 'overdue' },
			{ label: 'Sent', icon: 'paper-plane-tilt', value: `Sent ${day(invoice.raisedOn)}` },
			{ label: 'Due', icon: 'calendar-blank', value: `Due ${day(invoice.dueOn)}`, tone: 'overdue' }
		])}
		<div class="acts">{@render open()}</div>
	{:else if need.kind === 'contract'}
		{@const contract = need.contract}
		<PanelHeader
			name={need.name}
			line={`${kindLabel(contract.engagementKind)} Contract`}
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
					onClick={() => remind(contract.engagementId, contract.contractId)}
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
		{@const request = need.request}
		<PanelHeader name={need.name} line="Consultation request" {lead} {isFocusedOnAppear} />
		{@render facts([
			{ label: 'Email', icon: 'paper-plane-tilt', value: request.email },
			{ label: 'Received', icon: 'calendar-blank', value: `Received ${formatInstant(request.receivedAt, timeZone)}` },
			{ label: 'Deleted', icon: 'clock', value: `Deleted ${formatInstant(request.deleteOn, timeZone)}` }
		])}
		<div class="acts">
			<Link
				href={resolve('/practices/[practiceId]/consultation-requests/[requestId]', { ...base, requestId: request.requestId })}
				label="Open request"
				variant="outline"
			/>
		</div>
	{:else if need.kind === 'cover'}
		{@const window = need.window}
		<PanelHeader
			name={need.name}
			line={window.dueDate ? `Due ${day(window.dueDate)}` : undefined}
			badge={{ label: window.noDoula ? 'No Doula' : 'Nobody on call', variant: 'warning', icon: 'warning' }}
			{lead}
			{isFocusedOnAppear}
		/>
		{@render facts([
			{ label: 'Cover', icon: 'phone-x', value: need.status, tone: 'attention' },
			...window.onCall.map((doula) => ({
				label: `On call: ${doula.name}`,
				icon: 'phone-call' as const,
				value: `${doula.name}, ${day(doula.from)} to ${day(doula.to)}`
			}))
		])}
		<div class="acts">
			{@render recordLink(onCallHref, 'Open on call')}
			{@render recordLink(engagementHref(need.engagementId), 'Open record')}
		</div>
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
		<div class="acts">{@render recordLink(onCallHref, 'Find a backup')}</div>
	{:else if need.kind === 'noDoula'}
		{@const item = need.item}
		<PanelHeader name={need.name} line={kindLabel(item.kind)} badge={{ label: 'No Doula', variant: 'warning', icon: 'warning' }} {lead} {isFocusedOnAppear} />
		{@render facts([
			{
				label: 'Offer',
				icon: 'user-plus',
				value: `${item.name} ${item.reason === 'declined' ? 'declined' : 'was taken off'}, ${formatInstant(item.at, timeZone)}`
			}
		])}
		<div class="acts">{@render recordLink(`${engagementHref(item.engagementId)}#offers`, 'Offer to a Doula')}</div>
	{:else if need.kind === 'offer'}
		<PanelHeader name={need.name} line={`Due ${formatCalendarDay(need.offer.dueDate)}`} {lead} {isFocusedOnAppear} />
		<OfferInbox
			offers={[need.offer]}
			onDecide={async (offerId, action) => {
				const decision = await decideOffer(apiFetchWithSession, practiceId, offerId, action);
				await onDecided();
				return decision;
			}}
			{practiceName}
			timeZone={timeZone}
			engagementHref={engagementHref}
			bind:outcome={offerOutcome}
		/>
	{:else if need.kind === 'billing'}
		<PanelHeader name={need.name} line={need.status} {lead} {isFocusedOnAppear} />
		<div class="acts">{@render recordLink(billingHref(need), 'Open')}</div>
	{:else if need.kind === 'connect'}
		<PanelHeader
			name={need.name}
			badge={connectStatus ? { label: connectStatus.label, variant: connectStatus.variant } : undefined}
			{lead}
			{isFocusedOnAppear}
		/>
		{#if connect?.status === 'not_connected'}
			<Text text={ownerAsk(need.isOwner)} />
			{#if need.isOwner}
				<div class="acts"><Link href={paymentsHref} label="Set up card payments" variant="start" /></div>
			{/if}
		{:else if connect}
			<Text text={`Stripe is waiting on ${connect.requirementsDue.length} more ${connect.requirementsDue.length === 1 ? 'detail' : 'details'}.`} tone="variant" />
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
