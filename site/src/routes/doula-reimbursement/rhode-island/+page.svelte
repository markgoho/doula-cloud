<!--
/doula-reimbursement/rhode-island: who pays a doula in Rhode Island, and how that came to be. The source of each fact:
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
			Rhode Island Medicaid pays for a doula, up to $1,500 a pregnancy, for care since July 1, 2021.
			Private insurance has to pay too, for plans that started or renewed on or after July 1, 2022. Rhode
			Island was the first state to make both of them pay.
		</p>
		<p>
			The first bill was filed in 2019 and the law passed in 2021. When the state first said what Medicaid
			would pay, it was $850. Doulas said that was too low, and it became $1,500.
		</p>
	</div>

	<PageSection heading="Does private insurance pay for a doula in Rhode Island?">
		<p>
			Yes.
			<a href="https://webserver.rilegislature.gov/Statutes/TITLE27/27-18/27-18-87.htm?utm_source=doula.cloud&amp;utm_medium=referral">The
			law</a> covers individual and group plans that started or renewed on or after July 1, 2022. It
			doesn't set a dollar amount, so each insurance company pays what its own rules say. It has to be
			care that the plan already pays someone else to give, and
			<a href="https://www.ricertboard.org/certified-perinatal-doula-cpd?utm_source=doula.cloud&amp;utm_medium=referral">the
			Rhode Island Certification Board</a> has to have certified you.
		</p>
		<PlanLimits />
	</PageSection>

	<TricareSection state="Rhode Island" />

	<PageSection heading="2019: the first bill">
		<p>
			Five state senators
			<a href="https://webserver.rilegislature.gov/BillText19/SenateText19/S0678aa.pdf?utm_source=doula.cloud&amp;utm_medium=referral">filed
			a bill</a> on March 21, 2019 to have Medicaid pay for a doula.
			<a href="https://webserver.rilegislature.gov/BillText20/SenateText20/S2124.pdf?utm_source=doula.cloud&amp;utm_medium=referral">Another
			was filed</a> in 2020. Neither became law.
		</p>
	</PageSection>

	<PageSection heading="2021: the law passes, and the pay goes up">
		<p>
			In July 2021 the governor signed the Rhode Island Doula Reimbursement Act. It covered Medicaid and
			private insurance together.
		</p>
		<p>
			The state had just asked the public about paying up to $850 a pregnancy, with $502.27 of it for the
			birth. It got 18 comments about the pay, and
			<a href="https://eohhs.ri.gov/sites/g/files/xkgbur226/files/2021-09/response-to-comments-doula-093021.pdf?utm_source=doula.cloud&amp;utm_medium=referral">its
			written answer</a> agreed that $850 wasn't enough. The new amount was $1,500: $900 for the birth and
			$100 for each visit, up to 3 before the birth and 3 after.
		</p>
	</PageSection>

	<PageSection heading="2022: doulas get paid">
		<p>
			The federal government
			<a href="https://www.medicaid.gov/medicaid/spa/downloads/RI-21-0013.pdf?utm_source=doula.cloud&amp;utm_medium=referral">approved
			Medicaid's part</a> on May 23, 2022, for care going back to July 1, 2021. Private insurance started
			on July 1, 2022. Before that month was over, doulas said
			<a href="https://healthlaw.org/current-state-of-doula-medicaid-implementation-efforts-in-november-2022/?utm_source=doula.cloud&amp;utm_medium=referral">Medicaid
			had paid them</a>.
		</p>
	</PageSection>

	<PageSection heading="What doulas said about the billing">
		<p>
			The U.S. Department of Labor
			<a href="https://www.govinfo.gov/content/pkg/GOVPUB-L36_100-PURL-gpo223667/pdf/GOVPUB-L36_100-PURL-gpo223667.pdf?utm_source=doula.cloud&amp;utm_medium=referral">talked
			with a small group of Rhode Island doulas</a> for a report that came out after the law started. They
			described joining each insurance company's network one at a time, waiting to be paid, and having
			claims turned down. One doula was never paid for a client whose insurance said no.
		</p>
		<p>
			Some of them formed a co-op. Its members pay a fee, and it hires people to handle the claims.
		</p>
	</PageSection>

	<PageSection heading="What Rhode Island Medicaid pays now">
		<p>
			The newest
			<a href="https://eohhs.ri.gov/sites/g/files/xkgbur226/files/2023-07/Doula%20Services%20Manual%20July%202023%20V1.2_0.pdf?utm_source=doula.cloud&amp;utm_medium=referral">state
			manual</a> I found is from July 2023, and the pay in it is still $1,500 a pregnancy. A visit has to
			last at least 60 minutes. Medicaid doesn't pay a doula for a home birth.
		</p>
		<p>
			If your client gets Medicaid through a health plan, you bill the plan. The manual names
			Neighborhood, United and Tufts.
		</p>
		<p>
			I couldn't find a count of the doulas enrolled in Rhode Island Medicaid. You can
			<a href="/tools/medicaid-doula-fees/rhode-island">add up what the state pays for a pregnancy</a>, or
			see <a href="/doula-reimbursement">who pays for a doula in each state</a>.
		</p>
	</PageSection>

	<BillingSection state="Rhode Island" />
</SearchPageFrame>

<style>
	.opening > p + p {
		margin-block-start: var(--space-4);
	}
</style>
