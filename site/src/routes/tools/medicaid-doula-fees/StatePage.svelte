<!--
@component
/tools/medicaid-doula-fees/<state> (#3086, #3326, ADR-0069): how one
state's Medicaid program pays a doula. A state with a published
fee-for-service schedule gets its rate table, plain HTML that reads with
the script off, and the calculator on top of it. A state whose Medicaid
does not pay doulas gets its bills about doulas, linked to their pages on
this site, or, with none open, a note to send a state legislator. Copy and
the source of each fact: docs/copy/medicaid-doula-fees.md.

Both state routes render this: [state=calculator] passes the calculator,
which is the only part that needs a script, and [state] passes nothing.
-->
<script lang="ts">
	import Notice from '$ui/atoms/Notice.svelte';
	import type { Snippet } from 'svelte';
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { STAGE_LABELS } from '#lib/legislation.js';
	import {
		formatCents,
		isPaying,
		legislatorNote,
		maximumCents,
		MEDICAID_FEES_PATH,
		stateName
	} from '#lib/medicaidFees.js';
	import hub from './search.js';
	import type { StateData } from './stateData.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';

	interface Properties {
		data: StateData;
		calculator?: Snippet;
	}

	let { data, calculator }: Properties = $props();

	const fees = $derived(data.fees);
	const name = $derived(stateName(fees.code));
	const hasOpenBill = $derived(data.bills.some((bill) => bill.isOpen));
	const hasOpenMedicaidBill = $derived(data.bills.some((bill) => bill.isOpen && bill.isAboutMedicaid));
	const maximums = $derived(fees.regions.map((region) => maximumCents(fees, region.id) ?? 0));
</script>

<SearchPageFrame page={data.page} isIndexed={fees.status !== 'unconfirmed'} parents={[hub]}>
	{#each fees.intro as paragraph (paragraph)}
		<p>{paragraph}</p>
	{/each}

	{#if fees.notice !== undefined}
		<Notice variant="info" message={fees.notice} />
	{/if}

	{#if fees.services.length > 0}
		<PageSection heading="The rates">
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- static page and a plain table that reads with the script off; DataTable draws a second, hidden record tree of the same words at every width, which a crawler and a text search would read twice (#3578) -->
			<table>
				{#if fees.caption !== undefined}
					<caption>{fees.caption}</caption>
				{/if}
				<thead>
					<tr>
						<th scope="col">Service</th>
						{#each fees.regions as region (region.id)}
							<th scope="col">{region.label}</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each fees.services as service (service.id)}
						<tr>
							<th scope="row">
								{service.code === undefined ? service.label : `${service.label} (${service.code})`}
								{#if service.detail !== undefined}
									<span class="detail">{service.detail}</span>
								{/if}
							</th>
							{#each fees.regions as region (region.id)}
								<td>{formatCents(service.cents[region.id] ?? 0)}</td>
							{/each}
						</tr>
					{/each}
					{#if fees.maximumLabel !== undefined}
						<tr>
							<th scope="row">{fees.maximumLabel}</th>
							{#each maximums as cents, index (fees.regions[index]?.id)}
								<td>{formatCents(cents)}</td>
							{/each}
						</tr>
					{/if}
				</tbody>
			</table>
		</PageSection>

		{#if calculator !== undefined}
			<PageSection heading="Add up your total">
				{@render calculator()}
			</PageSection>
		{/if}
	{/if}

	{#each fees.sections ?? [] as section (section.heading)}
		<PageSection heading={section.heading}>
			{#each section.paragraphs as paragraph (paragraph)}
				<p>{paragraph}</p>
			{/each}
		</PageSection>
	{/each}

	{#if !isPaying(fees.status)}
		{#if data.bills.length > 0}
			<PageSection heading="Bills about doulas in {name}">
				<ul class="bills">
					{#each data.bills as bill (bill.id)}
						<li>
							<a href={bill.path}>{bill.number}</a>
							<span class="detail">{bill.title}</span>
							<span class="detail">{STAGE_LABELS[bill.stage]}</span>
						</li>
					{/each}
				</ul>
				{#if data.legislationPath !== undefined}
					<p><a href={data.legislationPath}>Every bill about doulas in {name}</a></p>
				{/if}
			</PageSection>
		{/if}

		{#if fees.status === 'no-benefit'}
		<PageSection heading="Ask your state legislators">
			{#if hasOpenMedicaidBill}
				<p>A bill above names Medicaid. You could ask your legislators to support it.</p>
			{:else}
				{#if data.hasBillData}
					<p>
						{hasOpenBill
							? `None of the open bills about doulas in ${name} names Medicaid.`
							: `There's no open bill about doulas in ${name}.`}
					</p>
				{/if}
				<p>Here's a short note you could send.</p>
				<blockquote class="note">{legislatorNote(fees.code, data.paying)}</blockquote>
			{/if}
			{#if fees.findLegislator !== undefined}
				<p>
					<a href={fees.findLegislator.url}>Find your legislators on the site of {fees.findLegislator.name}</a>
				</p>
			{/if}
		</PageSection>
		{/if}
	{/if}

	<p><a href={MEDICAID_FEES_PATH}>See what Medicaid pays a doula in another state</a></p>

	{#if fees.code === 'NY'}
		<PageSection heading="Bill New York Medicaid from DoulaCloud">
			<p>
				With {PRODUCT_NAME}, you'll start a claim from the visits you've already written down. It isn't on yet, and
				after {PRODUCT_NAME} opens I'll turn it on for one practice at a time.
				<a href="/doula-medicaid-billing">Medicaid billing for New York doulas</a>
			</p>
		</PageSection>
	{:else}
		<PageSection heading="If you bill Medicaid">
			<p>
				Medicaid billing isn't on in {PRODUCT_NAME} yet, and New York comes first. If you want it for {name}, tell
				me at
				<a href="mailto:hello@doula.cloud">hello@doula.cloud</a>. That's how I'll pick the next state.
			</p>
		</PageSection>
	{/if}

	<PageSection heading="For the clients who pay you themselves">
		<p>
			For a client who pays you, you set what's due and when, once the contract is signed.
			<a href="/doula-payment-schedule">Getting paid by your clients</a>
		</p>
		<p>
			I'm Mark, and I'm building {PRODUCT_NAME}. It's software for running a doula practice, and it opens in
			January 2027. Put your name down and I'll write to you when it opens.
		</p>
	</PageSection>

	<WaitlistCard action={WAITLIST_FORM_ACTION} />
</SearchPageFrame>

<style>
	.note {
		margin-block: 0;
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
	}

	/* The table keeps the prose's edges. */
	table {
		box-sizing: border-box;
		inline-size: 100%;
		max-inline-size: var(--page-measure);
		margin-inline: auto;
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

	:is(th, td):first-child {
		padding-inline-start: 0;
	}

	:is(th, td):last-child {
		padding-inline-end: 0;
	}

	/* An amount never breaks mid-number; the service column takes the squeeze. */
	td {
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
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

	.bills {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: 0;
		list-style: none;
	}
</style>
