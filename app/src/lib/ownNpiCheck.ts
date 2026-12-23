import type { StaffauthOwnNPICheck } from './bff.generated.js';
import { NPI_KIND_LABELS } from './payerEnrollments.js';

export type OwnNpiCheck = StaffauthOwnNPICheck;

/**
The registry's entry beside the person's own name, only where the two differ.
*/
export function ownNpiCheckRows(check: OwnNpiCheck): { label: string; value: string }[] {
	const rows: { label: string; value: string }[] = [];
	if (check.nameDiffers) {
		rows.push({ label: 'NPI Registry name', value: check.registryName || 'None' }, { label: 'Your name', value: check.name });
	}
	if (check.kindDiffers) {
		rows.push({ label: 'NPI Registry kind', value: NPI_KIND_LABELS[check.registryKind] });
	}
	return rows;
}

/**
What Your account says once an NPI is saved.
*/
export function savedNpiOutcome(saved: { npi: string; npiStatus?: OwnNpiCheck['status'] }): string {
	if (saved.npi === '') return 'Your NPI is not given.';
	const kept = `Your NPI is ${saved.npi}.`;
	return saved.npiStatus === 'unavailable' ? `${kept} Not checked: no answer from the NPI Registry.` : kept;
}
