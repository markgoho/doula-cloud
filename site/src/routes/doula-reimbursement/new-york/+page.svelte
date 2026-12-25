<!--
/doula-reimbursement/new-york: who pays a doula in New York, how that came to
be, and a graph of every enrollment count the state published. Copy, and the
source of each fact: docs/copy/doula-reimbursement-new-york.md.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import { formatUpdated } from '#lib/practicePage.js';
	import { allCounts } from './counts.js';
	import EnrolledGraph from './EnrolledGraph.svelte';
	import hub from '../search.js';
	import page from './search.js';
</script>

<SearchPageFrame {page} parents={[hub]}>
	<div class="opening">
		<p>
			New York Medicaid pays for a doula. Since March 1, 2024 it has paid doulas in every county, up to $1,500 a
			pregnancy in New York City and up to $1,350 in the rest of the state. Private insurance doesn't have to pay.
		</p>
		<p>
			On December 18, 2026, 473 doulas were enrolled in New York Medicaid. In April 2024, a month after enrollment
			opened to doulas in every county, there were 57. The history starts in 2018 with a pilot planned for two
			counties, and only one of them got it.
		</p>
	</div>

	<EnrolledGraph />

	<PageSection heading="Does private insurance pay for a doula in New York?">
		<p>
			<a href="https://www.nyc.gov/health/doula?utm_source=doula.cloud&amp;utm_medium=referral">Some plans do</a>, but I found no New York law that makes them. Bills to do it go back to the 2017-2018
			session. The newest,
			<a href="https://www.nysenate.gov/legislation/bills/2025/S6494?utm_source=doula.cloud&amp;utm_medium=referral">S6494</a>, passed the State Senate
			57 to 1 on April 29, 2026, and went to the Assembly's insurance committee. It was still there on
			December 25, 2026.
		</p>
		<p>
			Some employers pay through a benefit program, such as Carrot, Maven or Progyny. Your client usually pays
			you first, then sends the program your itemized invoice and proof of payment.
		</p>
	</PageSection>

	<PageSection heading="Does TRICARE pay for a doula in New York?">
		<p>
			Yes. TRICARE, the health plan for military families,
			<a href="https://tricare.mil/FAQs/General/GEN_Doula?utm_source=doula.cloud&amp;utm_medium=referral">pays for birth doulas</a> in every state. You
			have to meet its requirements and sign an agreement with it first, and it doesn't pay if the birth is in
			a military hospital. It started as a trial on January 1, 2022, and now runs to December 31, 2031.
		</p>
	</PageSection>

	<PageSection heading="2018: New York plans a pilot">
		<p>
			On April 23, 2018, the state
			<a href="https://www.health.ny.gov/health_care/medicaid/program/doula/docs/2026/pilot_summary.pdf?utm_source=doula.cloud&amp;utm_medium=referral">announced
			a plan</a> to lower the number of deaths from pregnancy and birth, and to make them less unequal by
			race. Part of the plan was a pilot in which Medicaid would pay for a doula.
		</p>
		<p>
			The state picked Erie County, around Buffalo, and Kings County, which is Brooklyn. Doulas in both
			could enroll from December 1, 2018.
		</p>
	</PageSection>

	<PageSection heading="2019: Erie County starts and Brooklyn doesn't">
		<p>
			The pilot started in Erie County on March 1, 2019. It paid about $600 for a pregnancy, and that
			covered up to 4 visits before the birth, the birth itself, and up to 4 visits after.
		</p>
		<p>
			It never started in Brooklyn. Too few doulas enrolled there, and
			<a href="https://www.health.ny.gov/health_care/medicaid/program/doula/docs/2026/pilot_summary.pdf?utm_source=doula.cloud&amp;utm_medium=referral">the
			state's own report</a> says the pay was why.
		</p>
		<p>
			In Erie County, between 20 and 23 doulas billed for their work in each of the pilot's five years. By
			the end, 1,337 people on Medicaid had been cared for by a doula.
		</p>
	</PageSection>

	<PageSection heading="2023: the state agrees to pay more">
		<p>
			In March 2023 the State Senate held a hearing on doula care. Thirty-seven doulas were enrolled in the
			Erie County pilot by then, more than had billed in any one year,
			<a href="https://nysenate.gov/sites/default/files/new_york_state_department_of_health_-_testimony.docx25736.pdf?utm_source=doula.cloud&amp;utm_medium=referral">the
			State Health Department said</a>. The New York Coalition for Doula Access wanted $1,930 a pregnancy,
			and the Senate
			<a href="https://www.nysenate.gov/sites/default/files/admin/structure/media/manage/filefile/a/2023-08/brouk-doula-medicaid-report_0.pdf?utm_source=doula.cloud&amp;utm_medium=referral">put
			that number in its budget proposal</a> the same month.
		</p>
		<p>
			In May the state
			<a href="https://www.health.ny.gov/health_care/medicaid/program/doula/docs/2023-05-30_doula_town_hall.pdf?utm_source=doula.cloud&amp;utm_medium=referral">said
			what it would pay</a> once coverage opened to every county. It was up to $1,500 a pregnancy in New
			York City and up to $1,350 in the rest of the state.
		</p>
		<p>
			In November, Governor Hochul
			<a href="https://www.governor.ny.gov/news/governor-hochul-takes-infant-and-maternal-mortality-crisis?utm_source=doula.cloud&amp;utm_medium=referral">signed
			a law</a> telling the State Health Department to publish a directory of doulas who take Medicaid. The
			newest counts on the graph come from that directory.
		</p>
	</PageSection>

	<PageSection heading="2024: doulas in every county can enroll">
		<p>
			The state had planned to open coverage to every county on January 1, 2024. It opened on March 1, the
			day after the pilot ended. The federal government approved it on March 25.
		</p>
		<p>
			At first, someone on Medicaid needed a written recommendation from a health care provider before
			Medicaid would pay for a doula. On June 10 the state health commissioner
			<a href="https://www.health.ny.gov/press/releases/2024/2024-06-10_doula.htm?utm_source=doula.cloud&amp;utm_medium=referral">signed
			one recommendation that covers everyone</a>, called a standing order.
		</p>
		<p>
			By the end of the year, 167 doulas were enrolled.
		</p>
	</PageSection>

	<PageSection heading="2025: some of the bills go to health plans">
		<p>
			At the end of January 2025, 172 doulas were enrolled, and 41 of them had come from the pilot. At the
			end of February there were 141. Doulas from the pilot had until February 28 to renew their enrollment.
			The state doesn't say that's why the count fell, but it's my best guess. A month later it was 185.
		</p>
		<p>
			On April 1, 2025,
			<a href="https://www.health.ny.gov/health_care/medicaid/program/doula/docs/town_hall/2025-04-08.pdf?utm_source=doula.cloud&amp;utm_medium=referral">who
			you bill changed</a>. For the first year of statewide coverage, the state paid every doula claim
			itself. Now, if your client gets Medicaid through a health plan, which the state calls managed care,
			you bill the plan. You need a contract with that plan first. If your client isn't in a health plan,
			you still bill the state. New York City has
			<a href="https://www.nyc.gov/assets/doh/downloads/pdf/csi/doula-report-2026.pdf?utm_source=doula.cloud&amp;utm_medium=referral">eight
			of these plans</a>.
		</p>
	</PageSection>

	<PageSection heading="How many enrolled doulas have been paid">
		<p>
			The state
			<a href="https://www.health.ny.gov/health_care/medicaid/program/doula/docs/town_hall/2025-12-09.pdf?utm_source=doula.cloud&amp;utm_medium=referral">counted
			144 doulas</a> paid by Medicaid as of October 31, 2025. On November 25, 341 were enrolled. The state
			doesn't say if the 144 includes doulas paid by a health plan.
		</p>
	</PageSection>

	<PageSection heading="2026: 473 doulas are enrolled">
		<p>
			What the state pays hasn't changed since coverage opened to every county. It's up to $1,500 a
			pregnancy in New York City and up to $1,350 in the rest of the state, and that covers the birth and up
			to 8 visits. A health plan pays the rate in its contract with you, which may be different.
		</p>
		<p>
			The New York City Health Department
			<a href="https://www.nyc.gov/assets/doh/downloads/pdf/csi/doula-report-2026.pdf?utm_source=doula.cloud&amp;utm_medium=referral">wants
			Medicaid to pay at least $2,100</a> for a birth and 8 visits.
		</p>
		<p>
			You can <a href="/tools/medicaid-doula-fees/new-york">add up what the state pays for a pregnancy</a>,
			or see <a href="/how-many-doulas">how many doulas are registered in New York</a>, whether or not they
			take Medicaid.
			For other states, see <a href="/doula-reimbursement">who pays for a doula in each state</a>.
		</p>
	</PageSection>

	<PageSection heading="Where the counts come from">
		<p>
			The 2023 count is the State Health Department's, from the Senate hearing. The counts from April 2024
			to November 2025 are from
			<a href="https://www.health.ny.gov/health_care/medicaid/program/doula/overview.htm?utm_source=doula.cloud&amp;utm_medium=referral">the
			slides the state showed</a> at its online meetings for doulas. The 2026 counts are from
			<a href="https://www.health.ny.gov/health_care/medicaid/program/doula/directory/directory.htm?utm_source=doula.cloud&amp;utm_medium=referral">the
			state's doula directory</a>.
		</p>
		<p>
			I couldn't find a count for the whole state between March 2023 and April 2024, or between November
			2025 and September 2026. The dashed line on the graph joins the counts on either side of the second
			gap, so it isn't a count.
		</p>
		<p>
			The state's slides list the 57 doulas from April 2024 as enrolled by February 29, before enrollment
			opened to every county. The counts for April and May 2024 include 13 doulas from the pilot who hadn't
			sent in their form for the state's directory. The state said it would drop anyone who still hadn't by
			the end of May.
		</p>
		<p>
			The directory says 473 doulas are enrolled, but its list had 458 different doulas on December 25,
			2026. The directory doesn't say why.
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
						<th scope="col">Source</th>
					</tr>
				</thead>
				<tbody>
					{#each allCounts as count (count.date)}
						<tr>
							<th scope="row">{formatUpdated(count.date).text}</th>
							<td>{count.doulas}</td>
							<td>{count.source}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</PageSection>

	<PageSection heading="Bill New York Medicaid from DoulaCloud">
		<p>
			I'm Mark, and I make DoulaCloud, software for running a doula business. Medicaid billing for New York is
			built into it and included in the price. I'm turning it on for one practice at a time after DoulaCloud
			opens in January 2027. If you bill Medicaid, or want to start, <a href="mailto:hello@doula.cloud">email
			me</a> now. <a href="/doula-medicaid-billing">Medicaid billing for New York doulas</a>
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
