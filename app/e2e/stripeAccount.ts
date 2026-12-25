import { createHmac } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { ACCOUNT_WEBHOOK_SECRET, seedStripeAccount, simulatedEpochSeconds } from './stack';

/**
 * Connects a Practice to Stripe without calling Stripe (#4663). The account
 * is made up and written to the Practice's row; the event Stripe would send
 * about it then goes to the BFF's own webhook, which writes the status and
 * its history the way it does for a real one.
 */
export async function connectStripeAccount(request: APIRequestContext, practiceId: string): Promise<void> {
	const accountId = seedStripeAccount(practiceId);
	const body = JSON.stringify({
		id: `evt_${accountId}`,
		object: 'v2.core.event',
		type: 'v2.core.account[configuration.merchant].capability_status_updated',
		created: new Date(simulatedEpochSeconds() * 1000).toISOString(),
		livemode: false,
		related_object: { id: accountId, type: 'v2.core.account', url: `/v2/core/accounts/${accountId}` }
	});
	// Stripe's library checks the signature's age against the machine's clock,
	// and the picture command holds Date still, so the time is read around it.
	const stamp = Math.floor((performance.timeOrigin + performance.now()) / 1000);
	const signature = createHmac('sha256', ACCOUNT_WEBHOOK_SECRET).update(`${stamp}.${body}`).digest('hex');
	const response = await request.post(bffUrl('POST /api/stripe/account-webhook', {}), {
		headers: { 'content-type': 'application/json', 'stripe-signature': `t=${stamp},v1=${signature}` },
		data: body
	});
	expect(response.status(), `delivering the account event: ${await response.text()}`).toBe(200);
}
