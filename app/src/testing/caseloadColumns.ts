import type { NonEmpty } from '#lib/nonEmpty.js';

export type Column<Row> = { label: string; accessor: (row: Row) => string };

export function nameAndStatusColumns<Row extends { name: string; status: string }>(): NonEmpty<Column<Row>> {
	return [
		{ label: 'Name', accessor: (row) => row.name },
		{ label: 'Status', accessor: (row) => row.status }
	];
}
