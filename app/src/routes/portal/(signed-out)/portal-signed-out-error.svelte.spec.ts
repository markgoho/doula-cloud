import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { expectSignInLink } from '#testing/wayOut.js';
import ErrorBoundary from './+error.svelte';

const pageState = vi.hoisted(() => ({ status: 404 }));
vi.mock('$app/state', () => ({ page: pageState }));

describe('portal/(signed-out)/+error.svelte', () => {
	it('renders the state matching page.status, inside the signed-out Portal chrome the layout above it still provides', async () => {
		pageState.status = 403;
		await render(ErrorBoundary, {});

		await expect.element(page.getByRole('heading', { name: "You can't view this" })).toBeVisible();
	});

	it('offers the way out to sign in', async () => {
		pageState.status = 404;
		await render(ErrorBoundary, {});

		await expectSignInLink('/portal/login');
	});
});
