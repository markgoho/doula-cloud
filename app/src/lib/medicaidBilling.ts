/**
 * Whether Medicaid billing is on for a Practice (#4608, docs/flags.md). It
 * decides what a screen draws; the BFF is what refuses.
 */
import type { FlagKey } from './bff.generated.js';

export const MEDICAID_BILLING_OFF = "Medicaid billing isn't on for your Practice yet.";

const KEY: FlagKey = 'medicaid-billing';

export function hasMedicaidBilling(session: { flags?: readonly FlagKey[] }): boolean {
	return session.flags?.includes(KEY) ?? false;
}

/**
What Settings and the page behind it call where Claims are set up.
*/
export const billingSetupName = (session: Parameters<typeof hasMedicaidBilling>[0]) =>
	hasMedicaidBilling(session) ? 'Claims' : 'Medicaid billing';

const BILLING_SCREENS = [
	/^claim-payments$/,
	/^enrollment-tasks\//,
	/^engagements\/[^/]+\/claims\//,
	/^staff\/[^/]+\/program-enrollments$/,
	/^settings\/claim-charges$/
];

/**
Whether `path`, what follows the Practice in an address, is a screen that only
Medicaid billing uses. Settings, Claims is not one: it is where the screens
that are held back send a person, and it says so.
*/
export function isMedicaidBillingScreen(path: string): boolean {
	return BILLING_SCREENS.some((screen) => screen.test(path));
}
