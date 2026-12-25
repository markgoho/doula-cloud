<!--
/how-many-doulas (#3093, ADR-0069): a data page that counts the doulas and
doula organizations a public register lists, with the method and the date.
Copy, and the source of each fact: docs/copy/doula-registers-page.md.

The numbers are read at build time from the newest
site/src/lib/data/doula-registers-<date>.json, which
scripts/doula-registers.ts writes. The page never calls the API.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import { formatUpdated } from '#lib/practicePage.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import { counts, formatCount as n, otherAddresses, STATE_NAMES, stateRows } from './registers.js';
	import page from './search.js';

	const ran = formatUpdated(counts.ranOn).text;
	const { totals, byState } = counts;
	const ny = byState['NY']!; // every dated file has New York, the state the search is run for
	const rows = stateRows(byState);
	const other = otherAddresses(byState);
	const hasOther = other.individuals.any + other.organizations.any > 0;
	const cappedStates = counts.splits
		.filter((split) => !split.includes('*'))
		.map((split) => STATE_NAMES[split.split(' ', 1)[0] ?? ''] ?? split);
	const cappedList = new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' }).format(cappedStates);

	const QUERY =
		'https://npiregistry.cms.hhs.gov/api/?version=2.1&taxonomy_description=Doula&state=NY&enumeration_type=NPI-1&limit=200&skip=0';
	const QUERY_ZIP = `${QUERY}&postal_code=10*`;
</script>

<SearchPageFrame {page}>
	<stack-l>
		<p>
			This is a count of the doulas and doula organizations that a public register lists, and how I
			counted them, so you can check it or run it again. I ran it on {ran}.
		</p>
		<p>
			On that day the register listed {n(totals.individuals.any)} people and {n(totals.organizations.any)}
			organizations with doula as one of their kinds of provider, which the register calls taxonomies.
			Doula is the main one for {n(totals.individuals.primary)} of the people and {n(
				totals.organizations.primary
			)} of the organizations.
		</p>
		<p>A listing is a registration, so it doesn't tell you who is working as a doula today.</p>
		<p>
			An NPI is a National Provider Identifier, the ten-digit number the register gives each
			provider. A record can list several taxonomies and marks one of them as its primary one. In the
			tables, primary counts the records where doula is that one, and any counts every record that
			lists doula at all.
		</p>
	</stack-l>

	<PageSection heading="The whole country">
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="scroll" role="region" aria-label="Counts for the whole country" tabindex="0">
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- static page and a plain table that reads with the script off; DataTable draws a second, hidden record tree of the same words at every width, which a crawler and a text search would read twice (#3578) -->
			<table>
				<caption>Doulas and doula organizations in the NPI Registry on {ran}</caption>
				<thead>
					<tr>
						<th scope="col">Who</th>
						<th scope="col">Doula is the primary taxonomy</th>
						<th scope="col">Doula is any taxonomy</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<th scope="row">People <span class="detail">Individual NPIs</span></th>
						<td>{n(totals.individuals.primary)}</td>
						<td>{n(totals.individuals.any)}</td>
					</tr>
					<tr>
						<th scope="row">Organizations <span class="detail">Organization NPIs</span></th>
						<td>{n(totals.organizations.primary)}</td>
						<td>{n(totals.organizations.any)}</td>
					</tr>
				</tbody>
			</table>
		</div>
	</PageSection>

	<PageSection heading="New York">
		<p>
			New York has {n(ny.individuals.any)} people and {n(ny.organizations.any)} organizations with doula
			as any taxonomy. Doula is the main one for {n(ny.individuals.primary)} of the people and {n(
				ny.organizations.primary
			)} of the organizations.
		</p>
		<p>
			The New York State Medicaid fee-for-service doula directory is a second list. On December 25,
			2026, it said "Revised: December 2026" and had 459 rows and 458 different NPIs. The state's site
			refused my script, so these counts come from the page opened in my browser.
		</p>
		<p>
			The directory is self-reported and lists only doulas enrolled in fee-for-service Medicaid, where
			the state pays the doula directly, and not those who bill a managed care plan. The directory is a different
			list from the register, so you can't subtract {n(ny.individuals.any)} and 458 to find the doulas
			who aren't enrolled.
		</p>
	</PageSection>

	<PageSection heading="Each state">
		<div class="states-room">
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="scroll" role="region" aria-label="Counts for each state and territory" tabindex="0">
					<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- static page and a plain table that reads with the script off; DataTable draws a second, hidden record tree of the same words at every width, which a crawler and a text search would read twice (#3578) -->
					<table class="states">
						<caption>
							Doulas and doula organizations in the NPI Registry on {ran}, by state or territory
						</caption>
						<thead>
							<tr>
								<th scope="col">State or territory</th>
								<th scope="col">People, primary</th>
								<th scope="col">People, any</th>
								<th scope="col">Organizations, primary</th>
								<th scope="col">Organizations, any</th>
							</tr>
						</thead>
						<tbody>
							{#each rows as row (row.code)}
								<tr>
									<th scope="row">{row.name}</th>
									<td>{n(row.counts.individuals.primary)}</td>
									<td>{n(row.counts.individuals.any)}</td>
									<td>{n(row.counts.organizations.primary)}</td>
									<td>{n(row.counts.organizations.any)}</td>
								</tr>
							{/each}
							{#if hasOther}
								<tr>
									<th scope="row">Military or foreign address</th>
									<td>{n(other.individuals.primary)}</td>
									<td>{n(other.individuals.any)}</td>
									<td>{n(other.organizations.primary)}</td>
									<td>{n(other.organizations.any)}</td>
								</tr>
							{/if}
						</tbody>
						<tfoot>
							<tr>
								<th scope="row">Whole country</th>
								<td>{n(totals.individuals.primary)}</td>
								<td>{n(totals.individuals.any)}</td>
								<td>{n(totals.organizations.primary)}</td>
								<td>{n(totals.organizations.any)}</td>
							</tr>
						</tfoot>
					</table>
			</div>
		</div>
		<p>
			A state or territory with no row has no record that lists doula. Each record is counted in the
			state of its practice location.
		</p>
	</PageSection>

	<PageSection heading="How I counted">
		<p>
			The register is the NPPES NPI Registry, run by the Centers for Medicare &amp; Medicaid Services.
			Its taxonomy code set is kept by the National Uniform Claim Committee (NUCC), and the code for a
			doula is 374J00000X, added on July 1, 2009. I asked the registry's API, version 2.1, for every
			record whose taxonomy description is Doula. This is the query for New York people, first page
			of results.
		</p>
		<p><code>{QUERY}</code></p>
		<p>
			I ran one search for each state and territory, once for people (NPI-1) and once for
			organizations (NPI-2). That took {n(counts.requests)} requests, one at a time with a pause between
			each.
		</p>
		<p>
			The API returns 200 records a request and stops at 1,200 for any one search. {#if cappedStates.length > 0}Searches
				for people in {cappedList} reached that.{:else}No search reached that.{/if}
			For those I added a ZIP code prefix, two digits at first, and ran the search again for each prefix.
			Here is one, for New York ZIP codes starting with 10.
		</p>
		<p><code>{QUERY_ZIP}</code></p>
		<p>
			A record can match more than one search, so I kept one record for each NPI. I counted it in the
			state of its practice location address, or its first address if it has no practice location.
			Then I checked each record's own taxonomy list for the doula code, and for whether the doula
			code is the one marked primary.
		</p>
	</PageSection>

	<PageSection heading="What this count leaves out">
		<ul class="prose-list">
			<li>
				The API shows the register as it is on the day I ran it, and the register changes every day.
				The register also publishes a full file each month, which I haven't used.
			</li>
			<li>
				The register lists active NPIs only, so a doula whose NPI was deactivated isn't counted.
			</li>
			<li>
				Holding an NPI doesn't mean a doula is practicing today, and a doula without one isn't counted.
			</li>
			<li>
				Whoever registers chooses the taxonomies, so a listing isn't proof of a certification or
				training. The NUCC lists the code under individuals, yet {n(totals.organizations.any)} organizations
				have it as any taxonomy.
			</li>
		</ul>
	</PageSection>

	<PageSection heading="Running it again">
		<p>
			I run the count once a year, and again right before {PRODUCT_NAME} opens in January 2027. Each
			run adds a new dated file and the old ones stay, so you can compare years. If you'd like the script, <a href="mailto:hello@doula.cloud">email me</a> and I'll send it.
		</p>
	</PageSection>

	<PageSection heading="Who keeps this page">
		<p>
			I'm Mark, and I keep this page. I'm also building {PRODUCT_NAME}, software for running a doula practice.
			It opens in January 2027. <a href="/">What it does</a>
		</p>
	</PageSection>
</SearchPageFrame>

<style>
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
		padding: var(--space-3) var(--space-2);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
		text-align: start;
		vertical-align: top;
	}

	td {
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}

	th[scope='row'] {
		font-weight: normal;
	}

	thead th,
	tfoot th {
		font-weight: var(--text-label-weight);
	}

	/* Five columns need more room than a 320px screen has, so the table
	   scrolls in its own box. Where the whole table fits, the box is
	   turned off, so the heading row can stay in view down fifty-odd
	   states: a heading sticks to its nearest scroll box, and with none
	   that is the page. */
	.states-room {
		container-type: inline-size;
	}

	.states-room > * {
		font-size: var(--text-body-size);
	}

	@container (min-width: 34rem) {
		.states-room .scroll {
			overflow: visible;
		}
	}

	.states thead th {
		position: sticky;
		inset-block-start: 0;
		background-color: var(--color-surface);
		box-shadow: inset 0 calc(-1 * var(--border-thin)) 0 var(--color-outline-variant);
		vertical-align: bottom;
	}

	.detail {
		display: block;
		color: var(--color-on-surface-variant);
	}

	code {
		overflow-wrap: anywhere;
	}

	ul {
		padding-inline-start: var(--space-4);
	}
</style>
