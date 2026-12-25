<script lang="ts">
	/*
	 * Claims' doulas-by-programs grid (#3468, spec #3461): one row
	 * per doula, one column per program or plan, and in each cell whether
	 * she can be billed to it or what stands in the way. The reasons are the
	 * server's, so this grid and the check before a claim agree. A solo
	 * doula sees the same grid with one row. Reading it is Owner and Admin;
	 * the page that holds it draws nothing for anyone else.
	 *
	 * The rows are the Practice's own roster, never a long list, so the table has no cursor.
	 *
	 * Above it, whether the Practice bills as a group or as an individual
	 * doula, which the server reads from the NPIs on file (#3869).
	 *
	 * A Practice that bills as a group signs a New York Certification
	 * Statement of its own (#3999), which is entered here.
	 *
	 * Each row is a link to that doula's own Program enrollments, where an
	 * Owner or Admin records them for her.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { SectionState } from '#lib/sectionState.svelte.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { addGroupCertification, billerRows, cellSummary, loadGrid, removeGroupCertification, STATUS_LABELS, type Grid, type GridCell, type GridRow } from '#lib/programEnrollment.js';
	import Details from '#lib/components/atoms/Details.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import DataTable, { type DataTableColumns } from '#lib/components/organisms/DataTable.svelte';
	import CertificationStatements from '../../staff/[staffId]/program-enrollments/CertificationStatements.svelte';

	const section = new SectionState<Grid | undefined>(undefined);
	const grid = $derived(section.value);
	const practiceId = $derived(page.params.practiceId!);
	const groupSubmission = new FormSubmission();

	onMount(() => section.load(() => loadGrid(apiFetchWithSession, page.params.practiceId!), 'Failed to load the doulas'));

	const billingDetails = $derived(resolve('/practices/[practiceId]/settings/billing-details', { practiceId: page.params.practiceId! }));
	const biller = $derived.by((): SummaryListRow[] =>
		grid ? billerRows(grid.biller).map((row) => (row.label === 'Billing NPI' ? { ...row, changes: 'billing NPI' } : row)) : []
	);

	const cellFor = (row: GridRow, payerId: string): GridCell | undefined =>
		row.cells.find((cell) => cell.payerId === payerId);

	const text = (row: GridRow, payerId: string): string => {
		const cell = cellFor(row, payerId);
		if (!cell) return '';
		return cell.status === 'none' || cell.ready ? cellSummary(cell) : `${STATUS_LABELS[cell.status]}. ${cellSummary(cell)}`;
	};

	const columns = $derived<DataTableColumns<GridRow>>([
		{ label: 'Doula', accessor: (row: GridRow) => row.name },
		...(grid?.columns ?? []).map((program) => ({
			label: program.name,
			accessor: (row: GridRow) => text(row, program.payerId)
		}))
	]);
</script>

<stack-l space="var(--space-group)">
	<stack-l space="var(--space-related)">
		<Heading level={2} variant="card" text="Doulas and programs" />
		{#if section.error}
			<Notice variant="error" message={section.error} />
		{:else if grid}
			<SummaryList rows={biller}>
				{#snippet action(_row, describedBy)}
					<Link href={billingDetails} label="Change" {describedBy} />
				{/snippet}
			</SummaryList>
			<Details summary={grid.rows.length === 1 ? '1 doula' : `${grid.rows.length} doulas`} open={grid.rows.length <= 3}>
			<DataTable
				caption="Each doula's standing with each program"
				{columns}
				rows={grid.rows}
				rowHref={(row) =>
					resolve('/practices/[practiceId]/staff/[staffId]/program-enrollments', {
						practiceId: page.params.practiceId!,
						staffId: row.staffId
					})}
				rowLinkLabel={(row) => `${row.name}, program enrollments`}
				hasMore={false}
				emptyMessage="No doulas in this Practice yet."
			/>
			</Details>
		{:else}
			<Skeleton variant="row" lines={3} label="Loading the doulas" />
		{/if}
	</stack-l>
	{#if grid?.groupCertification && grid.certificationAsked}
		<stack-l space="var(--space-related)">
			<Heading level={2} variant="card" text="Your group's {grid.certificationAsked.name}" />
			<ErrorSummary errors={groupSubmission.errors} />
			<CertificationStatements
				id="group-certification-signed-on"
				certification={grid.groupCertification}
				submission={groupSubmission}
				add={(signedOn) => addGroupCertification(apiFetchWithSession, practiceId, signedOn)}
				remove={(signedOn) => removeGroupCertification(apiFetchWithSession, practiceId, signedOn)}
				onSaved={async (response) => {
					section.value = await response.json();
				}}
			/>
		</stack-l>
	{/if}
</stack-l>
