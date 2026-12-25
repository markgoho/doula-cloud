import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import type { FormError } from '../authRefusal.ts';
import { CheckAct } from '../checkAct.svelte.ts';
import StepUpFields from './StepUpFields.svelte';
import { STEP_UP_CODE_FIELD, STEP_UP_PASSWORD_FIELD } from '../stepUp.ts';

function confirming(errors: FormError[] = [], hasPasskey = false) {
	const act = new CheckAct<string>({
		onsignedout: vi.fn(),
		stepUp: { operator: () => ({ name: 'Mark Goho', email: 'mark@example.com', hasPasskey }), freshIdToken: vi.fn() }
	});
	if (errors.length > 0) act.refuse(errors);
	return { act };
}

describe('StepUpFields', () => {
	it('asks for the password and a code from the authenticator app', async () => {
		await render(StepUpFields, confirming());

		await expect.element(page.getByLabelText('Password')).toHaveAttribute('id', STEP_UP_PASSWORD_FIELD);
		await expect.element(page.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password');
		const code = page.getByLabelText('Authenticator app code');
		await expect.element(code).toHaveAttribute('id', STEP_UP_CODE_FIELD);
		await expect.element(code).toHaveAttribute('autocomplete', 'one-time-code');
		await expect.element(code).toHaveAttribute('inputmode', 'numeric');
		await expect.element(page.getByText('This act needs a new code, even though you are signed in.')).toBeVisible();
	});

	it('names the operator as the username, so the browser fills no other field with it', async () => {
		const { container } = await render(StepUpFields, confirming());

		const username = container.querySelector<HTMLInputElement>('input[autocomplete="username"]');
		expect(username?.value).toBe('mark@example.com');
		expect(username?.checkVisibility()).toBe(false);
	});

	it('shows a refused code in plain words beside the code', async () => {
		await render(StepUpFields, confirming([{ message: 'Enter the 6-digit code your authenticator app shows now', targetId: STEP_UP_CODE_FIELD }]));

		const code = page.getByLabelText('Authenticator app code');
		await expect.element(code).toHaveAttribute('aria-invalid', 'true');
		await expect.element(page.getByText('Enter the 6-digit code your authenticator app shows now')).toBeVisible();
		await expect.element(page.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'false');
	});

	it('keeps what the operator types', async () => {
		await render(StepUpFields, confirming());

		await page.getByLabelText('Password').fill('a password');
		await page.getByLabelText('Authenticator app code').fill('123456');

		await expect.element(page.getByLabelText('Password')).toHaveValue('a password');
		await expect.element(page.getByLabelText('Authenticator app code')).toHaveValue('123456');
	});

	it('shows a refused password beside the password', async () => {
		await render(StepUpFields, confirming([{ message: 'Enter the correct password', targetId: STEP_UP_PASSWORD_FIELD }]));

		await expect.element(page.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(page.getByText('Enter the correct password')).toBeVisible();
	});

	it('asks for nothing when the operator has a passkey, and still offers the password and a code', async () => {
		await render(StepUpFields, confirming([], true));

		await expect.element(page.getByText('Your passkey confirms it is you.')).toBeVisible();
		await expect.element(page.getByLabelText('Password')).not.toBeInTheDocument();

		await page.getByRole('button', { name: 'Use your password and a code' }).click();
		await expect.element(page.getByLabelText('Password')).toBeVisible();

		await page.getByRole('button', { name: 'Use your passkey' }).click();
		await expect.element(page.getByLabelText('Password')).not.toBeInTheDocument();
	});
});
