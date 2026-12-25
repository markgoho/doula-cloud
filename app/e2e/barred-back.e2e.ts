import { expect, test } from '@playwright/test';
import { signInEnrolled } from './mfa';
import { bffPath, bffUrl } from './bffUrl';
import { PRESSES, openRequestLink, pressWhileLeaving, setupStaff } from './leaving';

test.use({ serviceWorkers: 'block' });

for (const presses of PRESSES) {
	const pressed = presses.join(' then ');

	test(`${pressed} still ends at two-factor setup once the Practice requires it (#4606)`, async ({ page, request }) => {
		const { practiceId, idToken, localId, goTo } = await setupStaff(page, request);
		await openRequestLink(page, goTo);
		const enrolled = await signInEnrolled(request, idToken, localId);
		const required = await request.put(bffUrl('PUT /api/practices/{practiceId}/mfa-required', { practiceId }), {
			headers: { ...enrolled, 'X-Confirmed': 'true' },
			data: { required: true }
		});
		expect(required.status()).toBe(204);

		await pressWhileLeaving(page, goTo, presses, 403);

		const from = presses.length === 1 ? 'settings/request-link' : 'staff';
		await expect(page).toHaveURL(`/mfa/enroll?returnTo=${encodeURIComponent(`/practices/${practiceId}/${from}`)}`);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	});

	// terms-agreement.e2e.ts has the service refuse for a real change to the Terms; here the refusal is the
	// browser's stand-in, since a real one moves the whole stack's clock.
	test(`${pressed} still ends at the Terms agreement once one is due (#4606)`, async ({ page, request }) => {
		const { practiceId, goTo } = await setupStaff(page, request);
		await openRequestLink(page, goTo);
		const inPractice = bffPath('GET /api/practices/{practiceId}/session', { practiceId }).replace(/session$/, '');
		await page.route(
			(url) => url.pathname.startsWith(inPractice),
			(route) => route.fulfill({ status: 403, json: { code: 'TERMS_AGREEMENT_REQUIRED', message: 'agree first' } })
		);

		await pressWhileLeaving(page, goTo, presses, 403);

		await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/agreement$`));
		await expect(page.getByRole('button', { name: 'Agree and continue' })).toBeVisible();
	});
}
