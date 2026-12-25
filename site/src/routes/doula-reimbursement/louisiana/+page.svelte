<!--
/doula-reimbursement/louisiana: who pays a doula in Louisiana, how that came to be, and a graph of the doulas on the state registry. The source of each fact:
docs/copy/doula-reimbursement-states.md.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import { formatUpdated } from '#lib/practicePage.js';
	import BillingSection from '../BillingSection.svelte';
	import PlanLimits from '../PlanLimits.svelte';
	import hub from '../search.js';
	import TricareSection from '../TricareSection.svelte';
	import page from './search.js';
	import CountsGraph from '../CountsGraph.svelte';
	import { counts, first, latest, scale } from './counts.js';
</script>

<SearchPageFrame {page} parents={[hub]}>
	<div class="opening">
		<p>
			Louisiana Medicaid pays for a doula, and has since January 2026. When the state pays you directly,
			it's up to $1,016.52 a pregnancy. A health plan sets its own rate. Private insurance has had to pay
			since 2024, and a plan can stop at $1,500 a pregnancy.
		</p>
		<p>
			To be paid by either one, you have to be on the Louisiana Doula Registry. It listed 185 doulas in
			November 2026, up from 78 in March 2025.
		</p>
	</div>

	<CountsGraph
		title="Doulas on the Louisiana Doula Registry"
		note="Each dot is a count from the state's registry board."
		description={`Line graph. ${first.doulas} doulas were on the registry in March 2025 and ${latest.doulas} in November 2026. The table of every count is further down the page.`}
		{scale}
		ticks={[0, 50, 100, 150, 200, 250]}
		years={['2025', '2026']}
		{counts}
		lines={[{ counts }]}
		change={{ date: '2026-01-01', text: 'Medicaid starts paying' }}
		words={[
			{ count: first, side: 'below', from: 'start' },
			{ count: latest, side: 'above', from: 'end' }
		]}
	/>

	<PageSection heading="Does private insurance pay for a doula in Louisiana?">
		<p>
			Yes, if the plan covers maternity care.
			<a href="https://legis.la.gov/Legis/ViewDocument.aspx?d=1332432&amp;utm_source=doula.cloud&amp;utm_medium=referral">The
			law</a> reached new plans on January 1, 2024 and older ones by January 1, 2025. Your client may
			still owe a deductible or a copay, and the plan can stop at $1,500 a pregnancy.
		</p>
		<PlanLimits />
	</PageSection>

	<TricareSection state="Louisiana" />

	<PageSection heading="2021: a registry before any pay">
		<p>
			In 2021 Louisiana passed
			<a href="https://legis.la.gov/Legis/ViewDocument.aspx?d=1235115&amp;utm_source=doula.cloud&amp;utm_medium=referral">a
			law</a> that set up a Doula Registry Board. Its job is to approve doulas who want to be paid by
			insurance. No insurance had to pay a doula yet.
		</p>
	</PageSection>

	<PageSection heading="2023: private insurance goes first">
		<p>
			In June 2023 Louisiana became the second state to make private insurance pay for a doula, after
			Rhode Island. It was
			<a href="https://healthlaw.org/doula-medicaid-project-february-2024-state-roundup/?utm_source=doula.cloud&amp;utm_medium=referral">the
			first to do it</a> while its Medicaid still didn't.
		</p>
	</PageSection>

	<PageSection heading="2025: the registry opens">
		<p>
			The state
			<a href="https://www.ldh.la.gov/news/DoulaRegistry?utm_source=doula.cloud&amp;utm_medium=referral">started
			taking applications</a> for
			<a href="https://ldh.la.gov/page/DoulaRegistry?utm_source=doula.cloud&amp;utm_medium=referral">the
			registry</a> in February 2025, more than a year after the first plans had to pay. The board approved
			78 doulas on March 12.
		</p>
		<p>
			That summer the legislature passed
			<a href="https://legis.la.gov/LEGIS/ViewDocument.aspx?d=1425484&amp;utm_source=doula.cloud&amp;utm_medium=referral">a
			law</a> telling Medicaid to pay for a doula too. It
			<a href="https://lailluminator.com/2025/08/07/medicaid-doula/?utm_source=doula.cloud&amp;utm_medium=referral">didn't
			set how much</a>.
		</p>
	</PageSection>

	<PageSection heading="2026: Medicaid starts paying">
		<p>
			Medicaid's health plans
			<a href="https://ldh.la.gov/news/doula-provider-enrollment?utm_source=doula.cloud&amp;utm_medium=referral">started
			on January 1, 2026</a>, and the state started paying directly on January 20. That covers up to 5
			visits before the birth, the birth, and 3 visits after. Each health plan sets its own rate.
		</p>
		<p>
			You enroll with Medicaid after the board has approved you. You can
			<a href="/tools/medicaid-doula-fees/louisiana">add up what the state pays for a pregnancy</a>, or
			see <a href="/doula-reimbursement">who pays for a doula in each state</a>.
		</p>
	</PageSection>

	<PageSection heading="Where the counts come from">
		<p>
			The counts through July 2026 are from the board's minutes for
			<a href="https://ldh.la.gov/assets/oph/familyhealth/bfh-boards-comms/Doula_Registry_Board/2026/DRB-draft-meeting-minutes-01142026.pdf?utm_source=doula.cloud&amp;utm_medium=referral">January</a>
			and
			<a href="https://ldh.la.gov/assets/oph/familyhealth/bfh-boards-comms/Doula_Registry_Board/2026/DRB_JULY-15-2026-Minutes_final-draft.pdf?utm_source=doula.cloud&amp;utm_medium=referral">July
			2026</a>, which list how many doulas it approved at each meeting. The last is the number of names on
			<a href="https://ldh.la.gov/assets/oph/Center-PHCH/Center-PH/maternal/DoulaRegistryBoard/Louisiana-Doula-Registry_Board-Approved-Doulas_November-2026.pdf?utm_source=doula.cloud&amp;utm_medium=referral">the
			registry the state posted for November 2026</a>. Being on the registry doesn't mean a doula has
			enrolled in Medicaid, and I couldn't find a count of those who have.
		</p>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="scroll" role="region" aria-label="Every count on the graph" tabindex="0">
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- static page and a plain table that reads with the script off; DataTable draws a second, hidden record tree of the same words at every width, which a crawler and a text search would read twice (#3578) -->
			<table>
				<caption>Every count on the graph</caption>
				<thead>
					<tr>
						<th scope="col">Date</th>
						<th scope="col">Doulas</th>
					</tr>
				</thead>
				<tbody>
					{#each counts as count (count.date)}
						<tr>
							<th scope="row">{formatUpdated(count.date).text}</th>
							<td>{count.doulas}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</PageSection>

	<BillingSection state="Louisiana" />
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

	td {
		font-variant-numeric: tabular-nums;
	}

	th[scope='row'] {
		font-weight: normal;
	}

	thead th {
		font-weight: var(--text-label-weight);
	}
</style>
