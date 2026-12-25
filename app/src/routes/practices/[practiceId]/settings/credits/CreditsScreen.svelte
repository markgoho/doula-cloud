<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
	import { onSettingSaved } from '#lib/settingContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import {
		disputeStatus,
		formatSignedQuantity,
		loadLedgerPage,
		ledgerHref,
		ledgerTitle,
		originLabel,
		purchaseCredits,
		type LedgerEntry
	} from '#lib/billing.js';
	import { formatMoney } from '#lib/money.js';
	import { formatCalendarDay, formatInstantThisYear } from '#lib/dates.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { readApprovalReturn } from '#lib/engagementRequest.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import type { FormError } from '#lib/formErrors.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import type { Balance } from '#lib/billing.js';
	import type { PracticeSession } from '../../+layout.js';

	const session = $derived((page.data as { session: PracticeSession }).session);
	const onSaved = onSettingSaved();

	const quantityId = 'buy-credits-quantity';

	// Balance and the ledger's first page come from +page.ts's read, once
	// it lands (#471, #2249). Later pages (#446) are appended locally.
	let { data }: { data: Balance } = $props();

	// untrack because capturing data.ledger's first page once is the point
	// (#446): the list grows itself from here, so re-deriving from `data`
	// would drop every page appended since.
	const ledger = new PaginatedList<LedgerEntry>({
		first: untrack(() => data.ledger),
		loadPage: (cursor) => loadLedgerPage(apiFetchWithSession, page.params.practiceId!, cursor),
		failureMessage: "We couldn't load more of the history."
	});

	let checkoutStatus = $derived(page.url.searchParams.get('checkout'));

	const historyItems = $state<HTMLLIElement[]>([]);

	// A page loaded by "Load more" moves focus to its first entry, so a
	// keyboard reader goes on from where the list grew.
	async function loadMoreHistory() {
		const firstNew = ledger.items.length;
		await ledger.loadMore();
		await tick();
		historyItems[firstNew]?.focus();
	}

	/*
	 * An approver sent here by an empty balance mid-decision (#502) is
	 * given the way back to the Request she was deciding. Stripe's return
	 * URLs point at this page and nothing else, so the approval screen
	 * leaves its own address, which holds no Client field and so is outside
	 * ADR-0059's guard (#1934), in sessionStorage on the way out and this
	 * page reads it -- read once on mount rather than derived, because
	 * nothing on this page changes it.
	 */
	let approvalReturn = $state('');

	// Defaults to 5, not 1: no minimum purchase, but the common case lands
	// nearer Stripe's 3.2% effective rate than the 4.4% a single Credit
	// pays (#286, decided on #429).
	let quantity = $state(5);
	const purchaseSubmission = new FormSubmission();

	// The price checkout charges today, from the version of the Terms in
	// force (#1834) -- the BFF reads it the same way the purchase does,
	// so it is always there and needs no Stripe call.
	const unitPrice = $derived(formatMoney(data.price.unitAmountCents, data.price.currency));
	const priceItems = $derived([
		{
			label: `${unitPrice} each`,
			value: `${formatMoney(data.price.unitAmountCents * quantity, data.price.currency)}, before New York sales tax`
		}
	]);
	// A new price that has been announced and has not started: the Terms
	// promise "until the new price starts you can buy as many Credits as
	// you like at the old one", so the screen says when it starts.
	const comingPrice = $derived(
		data.comingPrice
			? `From ${formatCalendarDay(data.comingPrice.effective)}, one Credit costs ${formatMoney(data.comingPrice.unitAmountCents, data.comingPrice.currency)}. Until then, you pay ${unitPrice}.`
			: ''
	);

	onMount(() => {
		approvalReturn = readApprovalReturn();
	});

	// #1228: the Quantity box's own `required min={1}` was the only refusal
	// this form had -- StackedForm's `novalidate` (ADR-0021) takes that away,
	// so this check replaces it before the endpoint ever sees an empty or
	// zero quantity.
	async function handlePurchase(event: SubmitEvent) {
		event.preventDefault();
		await purchaseSubmission.run(async () => {
			if (!Number.isFinite(quantity) || quantity < 1) {
				const error: FormError = { message: 'Enter a quantity of 1 or more', targetId: quantityId };
				return [error];
			}
			const checkoutUrl = await purchaseCredits(apiFetchWithSession, page.params.practiceId!, quantity);
			onSaved();
			location.assign(checkoutUrl);
		}, orThrownMessage);
	}
</script>

{#snippet intro()}
	<dl class="balance">
		<dt class="visually-hidden">Credit balance</dt>
		<dd><span class="count">{data.balance}</span> left</dd>
	</dl>
	{#if comingPrice}
		<Text text={comingPrice} />
	{/if}
{/snippet}

{#snippet content()}
	{#if approvalReturn}
		<Link href={approvalReturn} label="Back to the request you were deciding" />
	{/if}

	{#if checkoutStatus === 'success'}
		<Notice
			message="Credit purchase complete. The balance updates once Stripe confirms payment."
			variant="status"
		/>
	{:else if checkoutStatus === 'canceled'}
		<Notice message="Credit purchase canceled." variant="info" />
	{/if}

	{#if data.disputes.length > 0}
		<stack-l space="var(--space-related)">
			<Heading level={2} variant="card" text="Disputes" />
			{#if data.disputes.some((dispute) => dispute.state === 'open')}
				<div>
					<Text text="Adding care is paused" />
					<Link href="mailto:hello@doula.cloud" label="Write to hello@doula.cloud" />
				</div>
			{/if}
			<ul class="disputes">
				{#each data.disputes as dispute, index (index)}
					<li>
						<p class="plain">{formatMoney(dispute.amountCents, data.price.currency)} purchase, {disputeStatus(dispute).toLowerCase()}</p>
						<p class="day">
							Opened {formatInstantThisYear(dispute.openedAt, practiceTimeZone())}{#if dispute.closedAt}, closed {formatInstantThisYear(dispute.closedAt, practiceTimeZone())}{/if}
						</p>
					</li>
				{/each}
			</ul>
		</stack-l>
	{/if}

	<StackedForm onSubmit={handlePurchase} keeps="buy-credits">
		{#if purchaseSubmission.errors.length > 0}
			<ErrorSummary errors={purchaseSubmission.errors} />
		{/if}
		<!-- A count of Credits, GOV.UK's 4-character step (#1216). -->
		<LabeledField id={quantityId} label="Credits to buy" hint="Each covers one birth, or postpartum care on its own." error={purchaseSubmission.errorFor(quantityId)} width={4}>
			{#snippet children({ id, describedBy, invalid, width })}
				<TextInput
					{id}
					{describedBy}
					{invalid}
					{width}
					type="number"
					inputmode="numeric"
					min={1}
					required
					value={String(quantity)}
					onInput={(entered) => (quantity = Number(entered))}
				/>
			{/snippet}
		</LabeledField>

		<SummaryList rows={priceItems} />

		<!--
			Unconditional, and this screen reads no role of its own
			(#1162). Who may be here at all is ADR-0008's Credit row --
			Owner and Admin, never a Doula -- and both the balance read
			and the purchase declare that same seat,
			staffauth.OwnerAndAdmin in billing/mount.go. A session outside
			that seat has its balance read refused, and +page.svelte draws
			the refusal instead of this component; every session that does mount it
			may buy.
		-->
		<FormActions>
			<Button label="Buy Credits" type="submit" loading={purchaseSubmission.isSubmitting} />
		</FormActions>
	</StackedForm>

	<stack-l space="var(--space-related)">
		<Heading level={2} variant="card" text="History" />
		{#if ledger.items.length === 0}
			<Text text="You haven't used or bought any Credits yet" tone="muted" />
		{:else}
			<ul class="history">
				{#each ledger.items as entry, index (index)}
					{@const href = ledgerHref(page.params.practiceId!, entry)}
					<li bind:this={historyItems[index]} tabindex="-1">
						<span class="quantity">{formatSignedQuantity(entry.quantity)}</span>
						<div class="entry">
							<p class="what">
								{#if href}<Link {href} label={originLabel(entry.origin)} ariaLabel={ledgerTitle(entry)} />{:else}<span class="plain">{originLabel(entry.origin)}</span>{/if}{#if entry.clientName}<span>{` ${entry.clientName}`}</span>{/if}
							</p>
							<p class="day">{formatInstantThisYear(entry.createdAt, practiceTimeZone())}</p>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
		{#if ledger.loadMoreError}
			<Notice variant="error" message={ledger.loadMoreError} />
		{/if}
		{#if ledger.hasMore}
			<div>
				<Button
					variant="secondary"
					label={ledger.loadMoreError ? 'Try again' : 'Load more'}
					loading={ledger.isLoadingMore}
					onClick={loadMoreHistory}
				/>
			</div>
		{/if}
	</stack-l>
{/snippet}

{#snippet help()}
	<SettingHelp
		href={settingHelpHref('credits', session)}
		name="Credits"
		text="A Credit is used when you add care for a Client. Credits don't expire."
	/>
{/snippet}

<ListPage title="Credits" {intro} {content} {help} />

<style>
	@layer components {
		.balance {
			margin: 0;
		}

		.balance dd {
			margin: 0;
			color: var(--color-on-surface-muted);
		}

		.count {
			color: var(--color-on-surface);
			font-size: var(--text-display-size);
			font-variant-numeric: tabular-nums;
			font-weight: var(--font-weight-semibold);
			line-height: var(--text-display-leading);
		}

		.history {
			display: grid;
			grid-template-columns: max-content minmax(0, 1fr);
			gap: var(--space-4);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.history li {
			display: grid;
			grid-column: 1 / -1;
			grid-template-columns: subgrid;
			align-items: baseline;
		}

		.entry {
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.entry > p {
			margin: 0;
		}

		.what :global(a),
		.plain {
			font-weight: var(--font-weight-semibold);
		}

		.what :global(a) {
			color: inherit;
			text-decoration: underline;
			text-decoration-thickness: var(--link-underline-thickness);
			text-underline-offset: var(--link-underline-offset);
			text-decoration-color: var(--color-on-surface-variant);
		}

		.what :global(a:hover) {
			text-decoration-thickness: var(--border-active);
			text-decoration-color: currentcolor;
		}

		.what :global(a:focus-visible) {
			border-radius: var(--radius-chart);
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.day {
			color: var(--color-on-surface-muted);
		}

		.disputes {
			display: flex;
			flex-direction: column;
			gap: var(--space-4);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.disputes p {
			margin: 0;
			overflow-wrap: anywhere;
		}

		.quantity {
			font-variant-numeric: tabular-nums;
			font-weight: var(--font-weight-semibold);
			text-align: end;
		}
	}
</style>
