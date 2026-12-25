import { createHash, randomBytes } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { bffPath, bffUrl } from './bffUrl';
import { press, scanSettled } from './keyboardWalk';
import { STAFF_PASSWORD, seedFoundingOwner } from './staffSignup';

const CLAUDE = {
	id: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
	redirect: 'https://claude.ai/api/mcp/auth_callback'
};

const NEW_TERMS = '## Photographs\nWe never share a photograph of you or your baby without asking.';

function ask(request: APIRequestContext, token: string, name: string, toolArguments: Record<string, unknown> = {}) {
	return request.post(bffUrl('POST /api/assistant', {}), {
		headers: { Authorization: `Bearer ${token}`, Accept: 'application/json, text/event-stream' },
		data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: toolArguments } }
	});
}

// #4636: the way Claude connects, from its first redirect to being cut off,
// with claude.ai itself played by the spec. Every press is a key.
test('An Owner connects Claude, reads what it suggests, saves it, and disconnects Claude', async ({
	page,
	context,
	request
}) => {
	const { email, practiceId } = await seedFoundingOwner(request);
	const verifier = randomBytes(32).toString('base64url');
	const challenge = createHash('sha256').update(verifier).digest('base64url');
	await context.route('https://claude.ai/**', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Claude</h1>' }));

	await page.goto(
		`${bffPath('GET /api/assistant/authorize', {})}?${new URLSearchParams({
			client_id: CLAUDE.id,
			redirect_uri: CLAUDE.redirect,
			response_type: 'code',
			code_challenge: challenge,
			code_challenge_method: 'S256',
			state: 'a state'
		})}`
	);
	await page.getByLabel('Email address').fill(email);
	await page.getByLabel('Password').fill(STAFF_PASSWORD);
	await page.keyboard.press('Enter');

	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/settings/assistants/connect`));
	await expect(page.getByRole('heading', { level: 1, name: 'Connect Claude' })).toBeVisible();
	await scanSettled(page, 'approving an AI assistant');
	await press(page, page.getByRole('button', { name: 'Connect Claude' }), 'Connect Claude');

	await expect(page).toHaveURL(/^https:\/\/claude\.ai\//);
	const back = new URL(page.url()).searchParams;
	expect(back.get('state')).toBe('a state');
	const exchanged = await request.post(bffUrl('POST /api/assistant/token', {}), {
		form: {
			grant_type: 'authorization_code',
			code: back.get('code') ?? '',
			client_id: CLAUDE.id,
			redirect_uri: CLAUDE.redirect,
			code_verifier: verifier
		}
	});
	expect(exchanged.ok(), `exchange failed: ${exchanged.status()} ${await exchanged.text()}`).toBe(true);
	const { access_token: token } = (await exchanged.json()) as { access_token: string };
	const suggested = await ask(request, token, 'suggest_contract_terms', { terms: NEW_TERMS });
	expect(await suggested.text()).not.toContain('"isError":true');

	await page.goto(`/practices/${practiceId}/settings/assistants`);
	await expect(page.getByRole('heading', { name: 'Connected', exact: true })).toBeVisible();
	await scanSettled(page, 'AI assistants in Settings');
	await press(page, page.getByRole('link', { name: /^Contract terms/ }), 'the Suggestion');
	await expect(page.getByRole('heading', { level: 1, name: 'Suggested Contract terms' })).toBeVisible();
	await expect(page.getByText('We never share a photograph')).toBeVisible();
	await scanSettled(page, 'a Suggestion');
	await press(page, page.getByRole('button', { name: 'Save', exact: true }), 'Save');
	await expect(page.getByText('Contract terms saved.')).toBeVisible();

	await press(page, page.getByRole('button', { name: 'Disconnect' }).filter({ visible: true }), 'Disconnect');
	await press(page, page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }), 'Disconnect in the question');
	await expect(page.getByText('Claude disconnected.')).toBeVisible();
	const afterwards = await ask(request, token, 'read_contract_terms');
	expect(afterwards.status()).toBe(401);

	await page.goto(`/practices/${practiceId}/settings/contract-template`);
	await expect(page.getByLabel(/Photographs/).first()).toBeVisible();
	await page.goto(`/practices/${practiceId}/activity`);
	await expect(page.getByText(/Claude/).first()).toBeVisible();
	await page.goto('/connect-assistant');
	await expect(page.getByRole('heading', { level: 1, name: 'Connect an AI assistant' })).toBeVisible();
	await scanSettled(page, 'a broken link to connect an AI assistant');
});
