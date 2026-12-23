import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { describe, expect, it } from 'vitest';
import UrgentCall from './UrgentCall.svelte';

const emergency = () => page.getByRole('link', { name: 'In an emergency, call 911', exact: true });

describe('UrgentCall', () => {
	it('links to 911 alone where the Practice set no number', async () => {
		const { container } = await render(UrgentCall);

		await expect.element(emergency()).toHaveAttribute('href', 'tel:911');
		expect(container).toHaveTextContent(/^\s*In an emergency, call 911\s*$/);
	});

	it("reaches 911 first by keyboard, then the Practice's number", async () => {
		await render(UrgentCall, { phone: '+15855550142' });

		await userEvent.keyboard('{Tab}');
		await expect.element(emergency()).toHaveFocus();
		await userEvent.keyboard('{Tab}');
		await expect.element(page.getByRole('link', { name: 'Call (585) 555-0142' })).toHaveFocus();
	});

	it('links the number to a call and says when to', async () => {
		await render(UrgentCall, { phone: '+15855550142', line: 'Labor, or bleeding' });

		const link = page.getByRole('link', { name: 'Call (585) 555-0142' });
		await expect.element(link).toHaveAttribute('href', 'tel:+15855550142');
		await expect.element(link).toHaveTextContent('(585) 555-0142');
		await expect.element(page.getByText('For anything urgent, call')).toBeVisible();
		await expect.element(page.getByText('Labor, or bleeding')).toBeVisible();
	});

	it("dials another country's number with its code", async () => {
		await render(UrgentCall, { phone: '+442079460958', line: 'Labor' });

		await expect
			.element(page.getByRole('link', { name: 'Call +442079460958' }))
			.toHaveAttribute('href', 'tel:+442079460958');
	});

	it('draws markup and an address in the line as their characters', async () => {
		const line = '<b>Labor</b> https://example.org';
		await render(UrgentCall, { phone: '+15855550142', line });

		await expect.element(page.getByText(line)).toBeVisible();
		expect(page.getByRole('link').elements()).toHaveLength(2);
	});

	it('draws the number with no line', async () => {
		const { container } = await render(UrgentCall, { phone: '+15855550142' });

		await expect.element(page.getByRole('link', { name: 'Call (585) 555-0142' })).toBeVisible();
		expect(container).toHaveTextContent(/^\s*In an emergency, call 911\s*For anything urgent, call\s*\(585\) 555-0142\s*$/);
	});
});
