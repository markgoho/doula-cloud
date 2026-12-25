<!--
/doula-reimbursement: who pays for a doula in every state, and the way in to
each state's own page. Whether a state's Medicaid pays is read from the same
figures as /tools/medicaid-doula-fees, so the two can't disagree. Copy, and
the source of each fact: docs/copy/doula-reimbursement.md.
-->
<script lang="ts">
	import PageCards from '#lib/components/PageCards.svelte';
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import { formatCents, hasCalculator, isPaying, maximumCents, stateName, statePath, type StateFees } from '#lib/medicaidFees.js';
	import { STATE_FEES } from '#lib/medicaidFeeStates.js';
	import { searchPages } from '#lib/searchPages.js';
	import { INSURANCE_LAWS, MEDICAID_SINCE, UNSETTLED_LAWS } from './payers.js';
	import page from './search.js';

	const written = searchPages.filter((candidate) => candidate.path.startsWith(`${page.path}/`));
	const paying = STATE_FEES.filter((fees) => isPaying(fees.status));
	const payingStates = paying.filter((fees) => fees.code !== 'DC').length;
	const lawStates = new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' }).format(
		INSURANCE_LAWS.map((law) => stateName(law.code)).toSorted((a, b) => a.localeCompare(b))
	);

	// The most one pregnancy pays, as the state's own page works it out. Where the rate depends on the
	// place, it is the highest.
	function most(fees: StateFees): string | undefined {
		if (!hasCalculator(fees)) return undefined;
		const amounts = fees.regions.map((region) => maximumCents(fees, region.id)).filter((cents) => cents !== undefined);
		return amounts.length > 0 ? formatCents(Math.max(...amounts)).replace(/\.00$/, '') : undefined;
	}

	function medicaid({ code, status }: StateFees): string {
		if (isPaying(status)) {
			const since = MEDICAID_SINCE[code];
			return since === undefined ? 'Yes' : `Yes, since ${since}`;
		}
		if (status === 'not-yet-live') return 'Not yet, but a law says it will';
		return status === 'no-benefit' ? 'No' : 'Not confirmed';
	}

	const rows = STATE_FEES.map((fees) => {
		const law = INSURANCE_LAWS.find((candidate) => candidate.code === fees.code);
		return {
			code: fees.code,
			name: stateName(fees.code),
			medicaid: medicaid(fees),
			most: most(fees),
			insurance: law ? `Yes, since ${law.since}${law.reach ? `, for ${law.reach}` : ''}` : (UNSETTLED_LAWS[fees.code] ?? 'No law found')
		};
	}).toSorted((a, b) => a.name.localeCompare(b.name));
</script>

<SearchPageFrame {page}>
	<div class="opening">
		<p>
			Medicaid pays for a doula in {payingStates} states and Washington, DC. Six states also make some
			private insurance plans pay: {lawStates}. TRICARE, the health plan for military families, pays for birth doulas in
			every state.
		</p>
		<p>
			Everywhere else, and for everyone else, your client pays you. Some get part of it back from their health plan or
			their employer.
		</p>
	</div>

	<PageSection heading="Who pays for a doula in each state">
		<p>Pick your state to see each rate, or the bills about doulas there.</p>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="scroll" role="region" aria-label="Who pays for a doula in each state" tabindex="0">
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- static page and a plain table that reads with the script off; DataTable draws a second, hidden record tree of the same words at every width, which a crawler and a text search would read twice (#3578) -->
			<table>
				<caption>Checked by December 25, 2026</caption>
				<thead>
					<tr>
						<th scope="col">State</th>
						<th scope="col">Does Medicaid pay?</th>
						<th scope="col">Most it pays for a pregnancy</th>
						<th scope="col">Does private insurance have to?</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.code)}
						<tr>
							<th scope="row"><a href={statePath(row.code)}>{row.name}</a></th>
							<td>{row.medicaid}</td>
							<td>{row.most ?? ''}</td>
							<td>{row.insurance}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p>
			The most it pays is for every visit allowed and the birth, when the state pays you directly. A health
			plan's rate may be different. A blank means the state doesn't pay, or I couldn't work out one number.
			Some states pay more in some places, and this is the highest.
		</p>
		<p>
			"No law found" means I looked and didn't find one, but I haven't read every state's insurance laws.
		</p>
		<p>
			I couldn't confirm the year Minnesota started. In Florida and Kentucky, Medicaid itself
			doesn't pay for a doula, but some of its health plans do.
		</p>
	</PageSection>

	<PageSection heading="How it came about, state by state">
		<PageCards pages={written} hasKind={false} />
	</PageSection>

	<PageSection heading="Which states make private insurance pay for a doula?">
		<dl>
			{#each INSURANCE_LAWS as law (law.code)}
				<dt><a href={law.url}>{stateName(law.code)}</a></dt>
				<dd>{law.text}</dd>
			{/each}
		</dl>
		<p>
			Arkansas passed a law in 2025 that says health plans pay certified doulas. I couldn't confirm that
			insurance companies there have to follow it yet.
		</p>
		<p>
			These laws don't reach every plan. Many large employers pay their workers' medical bills themselves and
			only hire an insurance company to handle the paperwork, and a state can't tell those plans to cover a
			doula. Your client can call the number on the back of their insurance card and ask.
		</p>
	</PageSection>

	<PageSection heading="Does TRICARE pay for a doula?">
		<p>
			Yes, <a href="https://tricare.mil/FAQs/General/GEN_Doula?utm_source=doula.cloud&amp;utm_medium=referral">in every
			state</a>, for birth doulas. You have to meet its requirements and sign an agreement with it first, and it doesn't pay if
			the birth is in a military hospital. It started as a trial on January 1, 2022, and now runs to December
			31, 2031.
		</p>
	</PageSection>

	<PageSection heading="Do employers pay for a doula?">
		<p>
			Some do, through a benefit program such as Carrot, Maven or Progyny. Your client usually pays you first,
			then sends the program your itemized invoice and proof of payment. Most programs want you to be trained or
			certified, and Carrot has to approve you first.
		</p>
	</PageSection>

	<PageSection heading="Bill Medicaid from DoulaCloud">
		<p>
			I'm Mark, and I make DoulaCloud, software for running a doula business. Medicaid billing is built into it
			and included in the price. New York comes first, and I'm turning it on for one practice at a time
			after DoulaCloud opens in January 2027. If you bill Medicaid in any state, or want to start,
			<a href="mailto:hello@doula.cloud">email me</a> now.
			<a href="/doula-medicaid-billing">Medicaid billing for New York doulas</a>
		</p>
		<p>
			For a client with private insurance, DoulaCloud makes a superbill, the itemized receipt your client sends
			to the insurance company to ask for money back.
		</p>
	</PageSection>
</SearchPageFrame>

<style>
	.opening > p + p {
		margin-block-start: var(--space-4);
	}

	.scroll {
		overflow-x: auto;
	}

	table {
		min-inline-size: min(100%, var(--page-measure, var(--measure)));
		border-collapse: collapse;
	}

	caption {
		padding-block-end: var(--space-2);
		text-align: start;
		color: var(--color-on-surface-variant);
	}

	th,
	td {
		padding: var(--space-2);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
		text-align: start;
		vertical-align: top;
	}

	th[scope='row'] {
		font-weight: normal;
	}

	thead th {
		font-weight: var(--text-label-weight);
	}

	dl {
		margin: 0 auto;
		inline-size: 100%;
		max-inline-size: var(--page-measure, var(--measure));
	}

	dt {
		font-weight: var(--text-label-weight);
	}

	dt:not(:first-child) {
		margin-block-start: var(--space-4);
	}

	dd {
		margin: 0;
	}
</style>
