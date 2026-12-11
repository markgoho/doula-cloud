<!--
/tools/ny-medicaid-doula-fees (#3086, ADR-0069): what New York Medicaid's
fee-for-service schedule pays a doula. Copy, and the source of each fact:
docs/copy/ny-medicaid-doula-fees.md.

The table is plain HTML and reads with the script off. The calculator
under it is added by script and reads the same fees.ts.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { PRODUCT_NAME } from '#lib/product.js';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
	import Calculator from './Calculator.svelte';
	import {
		BIRTH_CODE,
		EFFECTIVE_DATE,
		formatCents,
		MAX_BIRTHS,
		MAX_PERINATAL_VISITS,
		maximumCents,
		MIN_VISIT_MINUTES,
		PERINATAL_CODE,
		RATES_IN_CENTS
	} from './fees.js';
	import page from './search.js';
</script>

<SearchPageFrame {page}>
	<p>
		New York Medicaid pays for up to {MAX_PERINATAL_VISITS} perinatal visits and {MAX_BIRTHS} birth in each pregnancy.
		The rate is higher in New York City than in the rest of the state.
	</p>

	<p class="notice">
		These are the fee-for-service rates, which the state pays directly. Since April 1, 2025, a client in a
		Medicaid managed care plan is billed to the plan instead. The plan pays whatever rate is in its
		contract with you, so that rate may be different.
	</p>

	<PageSection heading="The rates">
		<div class="scroll">
			<table>
				<caption>Fee-for-service rates in effect since {EFFECTIVE_DATE}</caption>
				<thead>
					<tr>
						<th scope="col">Service</th>
						<th scope="col">New York City</th>
						<th scope="col">Rest of State</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<th scope="row">
							Perinatal visit ({PERINATAL_CODE})
							<span class="detail">
								Up to {MAX_PERINATAL_VISITS} in a pregnancy. Each one is {MIN_VISIT_MINUTES} minutes or more, in
								person or by telehealth.
							</span>
						</th>
						<td>{formatCents(RATES_IN_CENTS.nyc.perinatalVisit)}</td>
						<td>{formatCents(RATES_IN_CENTS['rest-of-state'].perinatalVisit)}</td>
					</tr>
					<tr>
						<th scope="row">
							Birth ({BIRTH_CODE})
							<span class="detail">You're there in person. {MAX_BIRTHS} in a pregnancy.</span>
						</th>
						<td>{formatCents(RATES_IN_CENTS.nyc.birth)}</td>
						<td>{formatCents(RATES_IN_CENTS['rest-of-state'].birth)}</td>
					</tr>
					<tr>
						<th scope="row">
							Most you can bill for one pregnancy ({MAX_PERINATAL_VISITS} visits and the birth)
						</th>
						<td>{formatCents(maximumCents('nyc'))}</td>
						<td>{formatCents(maximumCents('rest-of-state'))}</td>
					</tr>
				</tbody>
			</table>
		</div>
	</PageSection>

	<PageSection heading="Add up your total">
		<Calculator />
	</PageSection>

	<PageSection heading="Which counties are New York City">
		<p>
			New York City means the five boroughs, which are the Bronx, Brooklyn (Kings County), Manhattan (New York
			County), Queens and Staten Island (Richmond County). The state's overview of the benefit sets the
			New York City rate for those and the Rest of State rate for everywhere else in the state.
		</p>
		<p>
			The claim form for doulas asks for your address and the kind of place you saw the client, like a
			client's home. The state's billing guidelines say to leave the facility name, the facility address
			and the locator code blank.
		</p>
		<p>
			The billing rules point to your address or the client's county, and the documents under Sources
			don't say which one sets the rate. Ask eMedNY, New York's Medicaid billing site, before you count on
			the New York City rate.
		</p>
	</PageSection>

	<PageSection heading="About {PRODUCT_NAME}">
		<p>
			I'm Mark, and I'm building {PRODUCT_NAME}, software for running a doula practice. {PRODUCT_NAME} opens
			in January 2027. If you'd like an email from me when it opens, put your name down below.
		</p>
	</PageSection>

	<WaitlistCard action={WAITLIST_FORM_ACTION} />
</SearchPageFrame>

<style>
	.notice {
		padding: var(--space-4);
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius);
		background-color: var(--color-surface-bright);
	}

	.scroll {
		overflow-x: auto;
	}

	table {
		inline-size: 100%;
		border-collapse: collapse;
	}

	caption {
		padding-block-end: var(--space-2);
		text-align: start;
		color: var(--color-on-surface-variant);
	}

	th,
	td {
		padding: var(--space-3) var(--space-2);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
		text-align: start;
		vertical-align: top;
	}

	/* An amount never breaks mid-number; the service column takes the squeeze. */
	td {
		white-space: nowrap;
	}

	th[scope='row'] {
		font-weight: normal;
	}

	.detail {
		display: block;
		color: var(--color-on-surface-variant);
	}

	thead th {
		font-weight: var(--text-label-weight);
	}

	td {
		font-variant-numeric: tabular-nums;
	}
</style>
