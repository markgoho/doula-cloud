<script lang="ts">
	/*
	 * What payers have paid the Practice (#3477, spec #3461): each deposit a
	 * payer's remittance made, under the trace number a bank statement shows,
	 * with the Claims it paid, and each payment a person entered from a paper
	 * remittance, with who entered it (#4274). It sits beside the Invoices screen, which
	 * holds what Clients paid: a payer's money is never an Invoice's payment,
	 * so nothing here changes an Invoice.
	 */
	import { failedAs } from '#lib/formErrors.js';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import {
		claimStateWords,
		depositSource,
		depositsSummary,
		formatPayment,
		fromPaperWords,
		isRefused,
		loadClaimPayments,
		paidPeriodErrors,
		paidPeriodOf,
		typedPaidDays,
		type ClaimPaymentsPage,
		type Deposit,
		type DepositClaimState
	} from '#lib/claimPayments.js';
	import DateRangeFields from '#lib/components/molecules/DateRangeFields.svelte';
	import { sentPeriodWords } from '#lib/sentPeriod.js';
	import { formatCalendarDay } from '#lib/dates.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';

	let {
		data,
		isReading = false,
		hasReadFailed = false,
		onRetry = async () => {}
	}: {
		data?: ClaimPaymentsPage;
		// The page's read is running, so `data` is still the one before it.
		isReading?: boolean;
		// The page's read failed in a way that may work a second time.
		hasReadFailed?: boolean;
		onRetry?: () => Promise<void>;
	} = $props();

	const LOAD_FAILED = 'Your payer payments did not load.';
	const LOAD_MORE_FAILED = 'More deposits did not load. Try again.';

	// #3477: the days the address names, counted by the day a payer paid.
	// Read from the search as a string: a summary link changes only the address's fragment, and must not reseed what was typed.
	const search = $derived(page.url.search);
	const typed = $derived(typedPaidDays(new URLSearchParams(search)));
	const period = $derived(paidPeriodOf(typed));
	const isAddressRefused = $derived(isRefused(paidPeriodErrors(typed)));
	let draftFrom = $derived(typed.from);
	let draftTo = $derived(typed.to);

	// #3493: days that are not a range are refused, whether Apply or the address brought them.
	let rangeErrors = $derived(paidPeriodErrors(typed));
	const daysId = $props.id();
	const errors = $derived(
		[
			{ message: rangeErrors.from, targetId: `${daysId}-from` },
			{ message: rangeErrors.to, targetId: `${daysId}-to` }
		].filter((error): error is { message: string; targetId: string } => error.message !== undefined)
	);
	function applyDays(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		rangeErrors = paidPeriodErrors({ from: draftFrom, to: draftTo }, !event.currentTarget.checkValidity());
		if (isRefused(rangeErrors)) event.preventDefault();
	}
	const basePath = $derived(resolve('/practices/[practiceId]/claim-payments', { practiceId: page.params.practiceId! }));

	const deposits = new PaginatedList<Deposit>({
		first: { items: [], hasMore: false },
		loadPage: async (cursor) => {
			try {
				return await loadClaimPayments(apiFetchWithSession, page.params.practiceId!, cursor, period);
			} catch (error) {
				throw failedAs(error, LOAD_MORE_FAILED);
			}
		},
		failureMessage: LOAD_MORE_FAILED
	});

	$effect(() => {
		if (data) deposits.reset(data);
	});

	const isBusy = $derived(isReading && data === undefined);
	const isEmpty = $derived(data !== undefined && data.depositCount === 0);

	const stateVariants: Record<DepositClaimState, 'success' | 'warning' | 'error'> = {
		paid: 'success',
		paid_in_part: 'warning',
		reversed: 'error'
	};

	const claimHref = (engagementId: string, claimId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]/claims/[claimId]', {
			practiceId: page.params.practiceId!,
			engagementId,
			claimId
		});
</script>

{#snippet content()}
	{#if hasReadFailed && data === undefined}
		<ReadFailure message={LOAD_FAILED} {onRetry} />
	{:else}
		{@render periodForm()}
		{#if isAddressRefused}
			<!-- Nothing was read for days that are not a range. -->
		{:else if isBusy || data === undefined}
			<Skeleton variant="row" lines={4} label="Loading your payer payments" />
		{:else if isEmpty}
			<p>
				{period
					? `No payer paid a Claim ${sentPeriodWords(period)}.`
					: "No payer has paid a Claim yet. A payment shows here when the payer's remittance arrives, or when you enter one from paper."}
			</p>
		{:else}
			{@render deposited(data)}
		{/if}
	{/if}
{/snippet}

{#snippet periodForm()}
	<!-- typed-work:ignore: a filter, kept in the address. -->
	<!-- stacked-form:ignore: a GET filter of two dates and Apply, which reaches the right address with no script, as FilterRow's does -->
	<form method="get" action={basePath} aria-label="Choose which days to show" class="period" novalidate onsubmit={applyDays}>
		<DateRangeFields
			id={daysId}
			bind:from={draftFrom}
			bind:to={draftTo}
			fromError={rangeErrors.from}
			toError={rangeErrors.to}
			hint="Both days are included. Counted by the day a payer paid."
		/>
		<div class="period-actions">
			<Button label="Apply" type="submit" variant="secondary" />
			{#if period || isAddressRefused}
				<Link href={basePath} label="Clear days" />
			{/if}
		</div>
	</form>
	{#if period}
		<p class="note">Payments made {sentPeriodWords(period)}.</p>
	{/if}
{/snippet}

{#snippet deposited(data: ClaimPaymentsPage)}
	<p class="note">{depositsSummary(data.depositCount, data.payers.length)}</p>
		<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a payer's totals in the screen's own quiet table; moving it to DataTable is left to the Claims screens' own pass (#3574) -->
		<table class="quiet totals" aria-label="Paid by payer">
			<thead>
				<tr><th scope="col">Payer</th><th scope="col">Claims</th><th scope="col" class="figure">Paid</th></tr>
			</thead>
			<tbody>
				{#each data.payers as total (total.payerName)}
					<tr>
						<th scope="row">
							{total.payerName}
							{#if total.paperCents}<span class="note from-paper">{fromPaperWords(total.paperCents)}</span>{/if}
						</th>
						<td>{total.claimCount}</td>
						<td class="figure">{formatPayment(total.totalCents)}</td>
					</tr>
				{/each}
			</tbody>
			<tfoot>
				<tr><th scope="row">Paid by payers</th><td></td><td class="figure">{formatPayment(data.totalCents)}</td></tr>
			</tfoot>
		</table>

		<stack-l space="var(--space-section)">
			{#each deposits.items as deposit (deposit.id)}
				<section aria-labelledby={`deposit-${deposit.id}`}><!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
					<stack-l space="var(--space-related)">
						<Heading
							level={2}
							variant="section"
							id={`deposit-${deposit.id}`}
							text={`${formatCalendarDay(deposit.paidOn)}, ${deposit.payerName}`}
						/>
						<p class="deposit">
							<span class="figure">{formatPayment(deposit.totalCents)}</span>
							<span class="note">{depositSource(deposit)}</span>
						</p>
						<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the claims one deposit paid, in the screen's own quiet table; moving it to DataTable is left to the Claims screens' own pass (#3574) -->
						<table class="quiet" aria-label={deposit.traceNumber ? `Claims paid on ${deposit.traceNumber}` : `Claim paid on paper, ${formatCalendarDay(deposit.paidOn)}`}>
							<thead>
								<tr><th scope="col">Client</th><th scope="col">Status</th><th scope="col" class="figure">Paid</th></tr>
							</thead>
							<tbody>
								{#each deposit.claims as paid (paid.claimId + paid.paidCents)}
									<tr>
										<th scope="row">
											<Link href={claimHref(paid.engagementId, paid.claimId)} label={`${paid.clientName}, ${formatCalendarDay(paid.serviceOn)}`} />
										</th>
										<td><Badge label={claimStateWords(paid.state)} variant={stateVariants[paid.state]} /></td>
										<td class="figure">{formatPayment(paid.paidCents)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</stack-l>
				</section>
			{/each}
		</stack-l>

		{#if deposits.loadMoreError}
			<Notice variant="error" message={deposits.loadMoreError} />
		{/if}
		{#if deposits.hasMore}
			<div>
				<Button label="Show more deposits" variant="secondary" onClick={() => deposits.loadMore()} loading={deposits.inFlight !== undefined} />
			</div>
		{/if}
{/snippet}

{#snippet errorSummary()}
	<ErrorSummary {errors} />
{/snippet}

<ListPage title="Payer payments" errorSummary={errors.length > 0 ? errorSummary : undefined} {content} />

<style>
	@layer components {
		section,
		.totals,
		.note {
			overflow-wrap: anywhere;
		}

		.note {
			color: var(--color-on-surface-variant);
			font-size: var(--text-meta-size);
		}

		.from-paper {
			display: block;
		}

		.period {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-end;
			gap: var(--space-related);
		}

		.period-actions {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-related);
		}

		.deposit {
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			gap: var(--space-2) var(--space-5);
		}

		.figure {
			font-variant-numeric: tabular-nums;
		}

		.quiet {
			inline-size: 100%;
			font-size: var(--text-body-size);
			border-collapse: separate;
			border-spacing: 0 var(--space-1);
		}

		.quiet th,
		.quiet td {
			padding: var(--space-3);
			text-align: start;
			vertical-align: middle;
			font-weight: var(--font-weight-normal);
			overflow-wrap: break-word;
		}

		.quiet thead th {
			color: var(--color-on-surface-variant);
			font-size: var(--text-meta-size);
		}

		.quiet tbody :is(th, td),
		.quiet tfoot :is(th, td) {
			background-color: var(--color-surface-container);
		}

		.quiet tbody :is(th, td):first-child,
		.quiet tfoot :is(th, td):first-child {
			border-start-start-radius: var(--radius-field);
			border-end-start-radius: var(--radius-field);
		}

		.quiet tbody :is(th, td):last-child,
		.quiet tfoot :is(th, td):last-child {
			border-start-end-radius: var(--radius-field);
			border-end-end-radius: var(--radius-field);
		}

		.quiet tfoot th,
		.quiet tfoot td {
			font-weight: var(--font-weight-semibold);
		}

		.quiet:not(.totals) {
			table-layout: fixed;
		}

		.quiet:not(.totals) :is(th, td):nth-child(2) {
			/* tokens:ignore -- the Status column's width, the same in every deposit's table so the columns line up down the page. */
			inline-size: 11rem;
		}

		.quiet:not(.totals) :is(th, td):nth-child(3) {
			/* tokens:ignore -- the Paid column's width, the same in every deposit's table. */
			inline-size: 8rem;
		}

		.quiet td:nth-child(2) {
			white-space: nowrap;
		}

		section {
			container-type: inline-size;
		}

		@container (max-inline-size: 30rem) {
			.quiet:not(.totals) thead {
				position: absolute;
				inline-size: 0;
				block-size: 0;
				overflow: hidden;
				clip-path: inset(50%);
			}

			.quiet:not(.totals),
			.quiet:not(.totals) tbody {
				display: block;
			}

			.quiet:not(.totals) tbody tr {
				display: grid;
				grid-template-columns: minmax(0, 1fr) auto;
				align-items: center;
				margin-block-end: var(--space-1);
				border-radius: var(--radius-field);
				background-color: var(--color-surface-container);
			}

			.quiet:not(.totals) tbody th {
				grid-column: 1 / -1;
			}

			.quiet:not(.totals) tbody :is(th, td) {
				background: none;
			}
		}

		.quiet .figure {
			text-align: end;
			font-weight: var(--font-weight-semibold);
			white-space: nowrap;
		}
	}
</style>
