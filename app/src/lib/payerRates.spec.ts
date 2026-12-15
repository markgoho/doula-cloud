import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * The BFF embeds the canonical payer rates file, and the app bundles a
 * generated copy (ADR-0074, #3462) so a doula with no signal still sees her
 * limits. `bun run sync-payer-rates` writes the copy; this keeps a hand edit
 * to either one from making the app and the BFF disagree about a code or a
 * limit.
 */
describe('the payer rates file', () => {
	it('is the same bytes in app/ and in api/', () => {
		const appCopy = readFileSync(new URL('payerRates.json', import.meta.url), 'utf8');
		const canonical = readFileSync(new URL('../../../api/internal/payerrates/rates.json', import.meta.url), 'utf8');

		expect(appCopy.length).toBeGreaterThan(0);
		expect(appCopy).toBe(canonical);
	});
});
