/**
 * A Practice's claim charges (#3705): what it charges for each service a
 * Claim bills, apart from what a payer is expected to pay for it.
 */
import type { Fetcher } from './fetcher.js';

import { readRoute, routeRequest } from './bffRoute.js';
import type { ClaimchargeCharge } from './bff.generated.js';
import { refusalError } from './formErrors.js';
import { formatAmount } from './invoice.js';

export type ClaimCharge = ClaimchargeCharge;

const READ = 'GET /api/practices/{practiceId}/claim-charges' as const;
const SAVE = 'PUT /api/practices/{practiceId}/claim-charges' as const;

export async function loadClaimCharges(fetcher: Fetcher, practiceId: string): Promise<ClaimCharge[]> {
	const response = await fetcher(...routeRequest(READ, { practiceId }));
	if (!response.ok) throw await refusalError(response);
	const { charges } = await readRoute(READ, response);
	return charges;
}

export async function saveClaimCharges(
	fetcher: Fetcher,
	practiceId: string,
	charges: readonly ClaimCharge[]
): Promise<ClaimCharge[]> {
	const response = await fetcher(
		...routeRequest(SAVE, { practiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ charges })
		})
	);
	if (!response.ok) throw await refusalError(response);
	const saved = await readRoute(SAVE, response);
	return saved.charges;
}

export function chargeCode(charge: Pick<ClaimCharge, 'procedureCode' | 'modifiers'>): string {
	return [charge.procedureCode, ...charge.modifiers].join(' ');
}

export function chargeUnit(charge: Pick<ClaimCharge, 'unit'>): string {
	return charge.unit === '15-minute' ? 'per 15 minutes' : `per ${charge.unit}`;
}

export function claimChargesValue(charges: readonly ClaimCharge[]): string {
	if (charges.every((charge) => charge.amountCents === undefined)) return 'Not set';
	return charges
		.map((charge) => `${chargeCode(charge)} ${charge.amountCents === undefined ? 'none' : formatAmount(charge.amountCents)}`)
		.join(', ');
}
