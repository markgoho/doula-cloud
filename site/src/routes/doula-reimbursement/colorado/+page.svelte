<!--
/doula-reimbursement/colorado: who pays a doula in Colorado, and how that came to be. The source of each fact:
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
			Colorado Medicaid, called Health First Colorado, pays for a doula. It started on July 1, 2024 and
			pays up to $1,470 a pregnancy. Private insurance has to pay too if a large employer bought the plan
			and it started or renewed on or after July 1, 2025.
		</p>
		<p>
			Nearly 1,000 people on Medicaid had a doula in the first year. Most of them had a doula from one
			Denver hospital, which offers one when you come in to have the baby.
		</p>
	</div>

	<PageSection heading="Does private insurance pay for a doula in Colorado?">
		<p>
			It depends on who bought the plan. If a large employer did,
			<a href="https://content.leg.colorado.gov/sites/default/files/2024a_175_signed.pdf?utm_source=doula.cloud&amp;utm_medium=referral">the
			law</a> says the plan has to cover what Colorado Medicaid covers: 3 hours before the birth, the
			birth, and 3 hours after.
		</p>
		<p>
			A small employer's plan, or one your client bought for themselves, only has to pay a doula for care
			it already pays someone else to give. In 2025 the state was
			<a href="https://doi.colorado.gov/sites/doi/files/documents/DRAFT%20Proposed%20New%20Bulletin%20B-4.1XX%20Doula%20Coverage_0.pdf?utm_source=doula.cloud&amp;utm_medium=referral">still
			asking insurance companies</a> what that includes. I couldn't find a final answer.
		</p>
		<PlanLimits />
	</PageSection>

	<TricareSection state="Colorado" />

	<PageSection heading="2023: the first law">
		<p>
			On May 30, 2023 the governor signed
			<a href="https://www.leg.colorado.gov/bills/sb23-288?utm_source=doula.cloud&amp;utm_medium=referral">Senate
			Bill 288</a>. It gave the state until July 1, 2024 to ask the federal government to let Medicaid pay
			for a doula. It also told the state to meet with doulas first, and to help pay for doula training.
		</p>
	</PageSection>

	<PageSection heading="2024: Medicaid starts paying">
		<p>
			Coverage
			<a href="https://hcpf.colorado.gov/doula-manual?utm_source=doula.cloud&amp;utm_medium=referral">started
			on July 1, 2024</a>, for up to 3 hours of visits before the birth, the birth, and 3 hours after. In
			June the governor had signed the second law, the one for private insurance.
		</p>
		<p>
			Colorado's Medicaid health plans don't include doula care. You bill the state for every Medicaid
			client, whichever plan they have.
		</p>
	</PageSection>

	<PageSection heading="2025: the first year">
		<p>
			By early March,
			<a href="https://coloradosun.com/2025/04/25/colorados-medicaid-program-now-covers-doula-services/?utm_source=doula.cloud&amp;utm_medium=referral">50
			doulas were enrolled</a>. By June 13 it was
			<a href="https://hcpf.colorado.gov/sites/g/files/lrnvjt4251/files/HCPF_DAC-June18-2025.pptx%20(1).pdf?utm_source=doula.cloud&amp;utm_medium=referral">80,
			with 18 more almost done</a>, and just over half of the 80 had billed for a client.
		</p>
		<p>
			<a href="https://hcpf.colorado.gov/sites/g/files/lrnvjt4251/files/Doula%20One%20Year%20Evaluation%20Results_FINAL.pdf?utm_source=doula.cloud&amp;utm_medium=referral">The
			state's own report</a> on the first year counted nearly 1,000 people who had a doula, about 4 in 100
			of those who gave birth on Medicaid. Denver Health, a hospital that hires doulas, cared for 63
			percent of them. Only about 1 in 4 saw a doula after the birth.
		</p>
	</PageSection>

	<PageSection heading="2026: the pay goes down">
		<p>
			On July 1, 2026 the state
			<a href="https://hcpf.colorado.gov/sites/g/files/lrnvjt4251/files/01_CO_Fee%20Schedule_Health%20First%20Colorado_07012026%20v1.7.xlsx?utm_source=doula.cloud&amp;utm_medium=referral">cut
			what it pays</a>. The birth went from $914.40 to $882, and each 15 minutes of a visit from $25.40 to
			$24.50. The most a pregnancy can pay went from $1,524 to $1,470.
		</p>
		<p>
			By March 2026,
			<a href="https://hcpf.colorado.gov/sites/g/files/lrnvjt4251/files/Doula%20One%20Year%20Evaluation%20Results_FINAL.pdf?utm_source=doula.cloud&amp;utm_medium=referral">170
			doulas were enrolled</a>, and more than 2,000 people on Medicaid had used one. You can
			<a href="/tools/medicaid-doula-fees/colorado">add up what the state pays for a pregnancy</a>, or see
			<a href="/doula-reimbursement">who pays for a doula in each state</a>.
		</p>
	</PageSection>

	<BillingSection state="Colorado" />
</SearchPageFrame>

<style>
	.opening > p + p {
		margin-block-start: var(--space-4);
	}
</style>
