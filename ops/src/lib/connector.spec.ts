import { describe, expect, it, vi } from 'vitest';
import { keyFacts, readConnectorKey, sendConnectorKey, sendConnectorKeyOff } from './connector.ts';

const key = { madeAt: '2026-11-02T14:05:00Z', expiresAt: '2027-01-31T14:05:00Z', expired: false };

describe('keyFacts', () => {
	it('says a key is on and not used yet', () => {
		expect(keyFacts(key)).toEqual([
			{ label: 'Key', value: 'On' },
			{ label: 'Made', value: 'November 2, 2026' },
			{ label: 'Stops working', value: 'January 31, 2027' },
			{ label: 'Last used', value: 'Not used yet' }
		]);
	});

	it('says a key has expired and when it was last used', () => {
		const facts = keyFacts({ ...key, expired: true, lastUsedAt: '2026-11-03T14:05:00Z' });

		expect(facts).toContainEqual({ label: 'Key', value: 'Expired' });
		expect(facts).toContainEqual({ label: 'Stopped working', value: 'January 31, 2027' });
		expect(facts).toContainEqual({ label: 'Last used', value: 'November 3, 2026 at 9:05 AM EST' });
	});
});

describe('the connector key', () => {
	it('is read, made and turned off', async () => {
		const address = 'https://ops.doula.cloud/connect';
		const made = { address, token: 't', expiresAt: key.expiresAt };
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(Response.json({ address, key }))
			.mockResolvedValueOnce(Response.json(made))
			.mockResolvedValueOnce(Response.json({ address }));

		expect(await readConnectorKey(fetcher)).toEqual({ kind: 'ok', value: { address, key } });
		expect(await sendConnectorKey('k-1', fetcher)).toEqual({ kind: 'ok', value: made });
		expect(await sendConnectorKeyOff('k-2', fetcher)).toEqual({ kind: 'ok', value: { address } });

		expect(fetcher.mock.calls.map(([path]) => path)).toEqual(['/api/connector-key', '/api/connector-keys', '/api/connector-key/turn-off']);
	});
});
