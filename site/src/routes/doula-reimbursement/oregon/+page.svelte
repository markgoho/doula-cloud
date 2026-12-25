<!--
/doula-reimbursement/oregon: who pays a doula in Oregon, and how that came to be. The source of each fact:
docs/copy/doula-reimbursement-states.md.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import BillingSection from '../BillingSection.svelte';
	import PlanLimits from '../PlanLimits.svelte';
	import hub from '../search.js';
	import TricareSection from '../TricareSection.svelte';
	import page from './search.js';
</script>

<SearchPageFrame {page} parents={[hub]}>
	<div class="opening">
		<p>
			Oregon Medicaid, called the Oregon Health Plan, has paid for a doula since 2014. When the state pays
			you directly, it's $1,505 for the birth and 4 visits, and $215 for each of up to 4 more. That's up to
			$2,365 a pregnancy. A local health plan sets its own rate. Private insurance has to pay too, for plans that
			started or renewed on or after January 1, 2026.
		</p>
		<p>
			Oregon and Minnesota were
			<a href="https://healthlaw.org/doula-medicaid-project-february-2024-state-roundup/?utm_source=doula.cloud&amp;utm_medium=referral">the
			first two states</a> where Medicaid paid for a doula, both in 2014. Oregon paid $75 for a birth.
		</p>
	</div>

	<PageSection heading="Does private insurance pay for a doula in Oregon?">
		<p>
			Yes.
			<a href="https://dfr.oregon.gov/laws-rules/Documents/Bulletins/bulletin2026-09.pdf?utm_source=doula.cloud&amp;utm_medium=referral">The
			state's rule</a> is that a plan has to cover the birth and at least 24 hours of care before or after
			it. The plan can stop at $3,760 a year. You have to be on the state's registry, as a birth doula,
			when you do the work.
		</p>
		<p>
			If an insurance company told you in 2026 that this didn't start until 2028, the state had told it so
			by mistake. On October 14, 2026 the state wrote to every company to correct that, and said it
			expects them to pay for care since January 1, 2026. If your claim was turned down because of that,
			ask the company to look at it again.
		</p>
		<PlanLimits />
	</PageSection>

	<TricareSection state="Oregon" />

	<PageSection heading="2011: the state looks into it">
		<p>
			In 2011 the Oregon legislature
			<a href="https://olis.oregonlegislature.gov/liz/2025r1/Downloads/CommitteeMeetingDocument/300774?utm_source=doula.cloud&amp;utm_medium=referral">told
			the state's health department</a> to study whether doulas could make births safer for people on
			Medicaid.
			<a href="https://www.oregon.gov/oha/EI/Documents/Doula%20Workforce%20Needs%20Assesment%20Full%20Report%202018.pdf?utm_source=doula.cloud&amp;utm_medium=referral">Its
			report in 2012</a> said yes, and that Medicaid and private insurance should both pay.
		</p>
	</PageSection>

	<PageSection heading="2014: Medicaid pays $75">
		<p>
			Coverage started in 2014, at $75. In 2017 it
			<a href="https://olis.oregonlegislature.gov/liz/2025r1/Downloads/CommitteeMeetingDocument/300774?utm_source=doula.cloud&amp;utm_medium=referral">went
			up to $350</a>.
		</p>
		<p>
			Not many doulas took it. On September 28, 2018,
			<a href="https://www.oregon.gov/oha/EI/Documents/Doula%20Workforce%20Needs%20Assesment%20Full%20Report%202018.pdf?utm_source=doula.cloud&amp;utm_medium=referral">42
			were on the state's registry</a>, which you have to be on to be paid. From January 2016 through June
			2018, doulas sent in 121 claims for the whole state, and 29 of them were turned down.
		</p>
	</PageSection>

	<PageSection heading="2022: $1,500">
		<p>
			After years of doulas asking, the state
			<a href="https://healthlaw.org/current-state-of-doula-medicaid-implementation-efforts-in-november-2022/?utm_source=doula.cloud&amp;utm_medium=referral">said
			in May 2022</a> that it would pay $1,500, more than four times as much. Of the doulas on the
			registry in September 2025, 26 had signed up or renewed in 2022, 130 in 2023, and
			<a href="https://oregonperinatalcollaborative.org/wp-content/uploads/2025/11/Doula-Workforce-Analysis-Final-Report-2025.pdf?utm_source=doula.cloud&amp;utm_medium=referral">192
			in 2024</a>.
		</p>
	</PageSection>

	<PageSection heading="2025: more visits, and private insurance">
		<p>
			On January 1, 2025 the pay became $1,505, and the state
			<a href="https://www.oregon.gov/oha/HSD/OHP/Tools/Doula-Billing-Guide.pdf?utm_source=doula.cloud&amp;utm_medium=referral">started
			paying for up to 4 more visits</a>, any time until 12 months after the pregnancy ends. In September,
			<a href="https://oregonperinatalcollaborative.org/wp-content/uploads/2025/11/Doula-Workforce-Analysis-Final-Report-2025.pdf?utm_source=doula.cloud&amp;utm_medium=referral">496
			doulas were on the registry</a>.
		</p>
		<p>
			That year the legislature also passed Senate Bill 692, which made private insurance pay from January
			1, 2026.
		</p>
		<p>
			Many people on Medicaid in Oregon get it through a local health plan, called a coordinated care
			organization. Each one decides what it pays, so ask before the first visit.
		</p>
	</PageSection>

	<PageSection heading="What changes next">
		<p>
			In 2026 the legislature
			<a href="https://dfr.oregon.gov/laws-rules/Documents/Bulletins/bulletin2026-09.pdf?utm_source=doula.cloud&amp;utm_medium=referral">changed
			the law again</a>. For plans that start or renew on or after January 1, 2028, it spells out what
			kinds of doula care they have to cover.
		</p>
		<p>
			You can <a href="/tools/medicaid-doula-fees/oregon">add up what the state pays for a pregnancy</a>,
			or see <a href="/doula-reimbursement">who pays for a doula in each state</a>.
		</p>
	</PageSection>

	<BillingSection state="Oregon" />
</SearchPageFrame>

<style>
	.opening > p + p {
		margin-block-start: var(--space-4);
	}
</style>
