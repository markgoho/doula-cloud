<script lang="ts">
	/*
	 * What payers paid the Practice, beside what Clients paid (#3477, spec
	 * #3461 story 68): one line per payer, labeled by its name, for the
	 * period the totals above are narrowed to, counted by the day each
	 * payer paid. It is the deposit screen's summary; the deposits, trace
	 * numbers and Claims stay one click away. A payer's money is never an
	 * Invoice's payment, so none of it is added to the Client totals.
	 * Drawn only once it has something to say, so a Practice no payer has
	 * paid shows no empty block, and a read that fails leaves the Client
	 * totals alone.
	 */
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
		import Link from '#lib/components/atoms/Link.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { formatPayment, fromPaperWords, paidPeriodQuery, type ClaimPaymentsPage, type PayerTotal } from '#lib/claimPayments.js';
	import { sentPeriodWords, type SentDays } from '#lib/sentPeriod.js';

	let { read, days }: { read?: Promise<ClaimPaymentsPage | undefined>; days?: SentDays } = $props();

	let payers = $state.raw<PayerTotal[]>([]);
	let totalCents = $state(0);

	$effect(() => {
		const wanted = read;
		payers = [];
		void wanted?.then((payments) => {
			if (wanted !== read || !payments) return;
			payers = payments.payers ?? [];
			totalCents = payments.totalCents ?? 0;
		});
	});

	const rows = $derived(
		payers.map((payer) => ({
			label: payer.payerName,
			value: formatPayment(payer.totalCents),
			figure: formatPayment(payer.totalCents),
			note: `on\u{A0}${payer.claimCount}\u{A0}${payer.claimCount === 1 ? 'Claim' : 'Claims'}${payer.paperCents ? `, ${fromPaperWords(payer.paperCents)}` : ''}`
		}))
	);
	const href = $derived(
		`${resolve('/practices/[practiceId]/claim-payments', { practiceId: page.params.practiceId! })}${paidPeriodQuery(days)}`
	);
	const NOTE_ID = 'payer-payments-note';
</script>

{#snippet figure(row: { figure: string; note: string })}
	<span class="figure">{row.figure}</span><span class="note">{` ${row.note}`}</span>
{/snippet}

{#if payers.length > 0}
	<section class="payers" aria-label="Paid by payers">
		<p class="payers-note" id={NOTE_ID}>
			Paid by payers {days ? sentPeriodWords(days) : 'so far'}: {formatPayment(totalCents)}
		</p>
		<SummaryList {rows} value={figure} isCompact describedBy={NOTE_ID} />
		<Link {href} label="See payer payments" />
	</section>
{/if}

<style>
	@layer components {
		.payers {
			display: grid;
			gap: var(--space-label);
			font-size: var(--text-body-size);
			overflow-wrap: anywhere;
		}

		.payers-note {
			margin: 0;
			color: var(--color-on-surface-variant);
			font-size: var(--text-meta-size);
		}

		.figure {
			font-variant-numeric: tabular-nums;
		}

		.note {
			color: var(--color-on-surface-variant);
		}
	}
</style>
