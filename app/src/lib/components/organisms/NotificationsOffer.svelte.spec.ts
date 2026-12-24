import { page } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { installPushDevice, removePushDevice } from '#testing/pushDevice.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import NotificationsOffer from './NotificationsOffer.svelte';

if (!customElements.get('stack-l')) registerLayoutPrimitives();

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

afterEach(() => {
	removePushDevice();
	localStorage.clear();
	apiFetchWithSession.mockReset();
});

interface SetupOptions {
	permission?: NotificationPermission;
	answer?: NotificationPermission;
	status?: number;
	isOffered?: boolean;
}

async function setup({ permission = 'default', answer = 'granted', status = 204, isOffered }: SetupOptions = {}) {
	const notification = installPushDevice({ permission, answer });
	apiFetchWithSession.mockResolvedValue(new Response(undefined, { status }));
	const screen = await render(NotificationsOffer, { props: { staffId: 'staff-1', practiceId: 'practice-1', about: 'New messages from your Clients', isOffered } });
	return { notification, screen };
}

const offer = () => page.getByRole('region', { name: 'Notifications' });
const turnOn = () => page.getByRole('button', { name: 'Turn on notifications' });
describe('NotificationsOffer.svelte', () => {
	it('asks the browser only on a press', async () => {
		const { notification } = await setup();

		await expect.element(offer()).toBeVisible();
		await expect.element(page.getByText('New messages from your Clients')).toBeVisible();
		expect(notification.requestPermission).not.toHaveBeenCalled();
		await turnOn().click();

		await expect.element(page.getByText('Notifications turned on')).toBeVisible();
		expect(notification.requestPermission).toHaveBeenCalledOnce();
	});

	it('registers an allowed device where no offer is to be drawn', async () => {
		await setup({ permission: 'granted', isOffered: false });

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalled());
		await expect.element(offer()).not.toBeInTheDocument();
	});

	it('draws nothing where it is not to be offered', async () => {
		await setup({ isOffered: false });

		await new Promise<void>((done) => {
			setTimeout(done, 100);
		});
		await expect.element(offer()).not.toBeInTheDocument();
	});

	it('says so where the browser is told to block', async () => {
		await setup({ answer: 'denied' });

		await turnOn().click();

		await expect.element(page.getByText('Your browser blocked notifications')).toBeVisible();
	});

	it('stays where the question was left unanswered', async () => {
		const { notification } = await setup({ answer: 'default' });

		await turnOn().click();

		expect(notification.requestPermission).toHaveBeenCalledOnce();
		await expect.element(turnOn()).toBeEnabled();
	});

	it('says so where this device could not be registered', async () => {
		await setup({ status: 500 });

		await turnOn().click();

		await expect.element(page.getByRole('alert')).toHaveTextContent("Notifications didn't turn on. Try again.");
	});

	it('stays closed on this device', async () => {
		const { screen } = await setup();

		await page.getByRole('button', { name: 'Close' }).click();
		await expect.element(offer()).not.toBeInTheDocument();
		await screen.unmount();
		await setup();

		await expect.element(offer()).not.toBeInTheDocument();
	});

	it('is not drawn after this person turned notifications off here', async () => {
		localStorage.setItem('doulacloud.notificationsOff.staff-1', '1');

		await setup();

		await expect.element(offer()).not.toBeInTheDocument();
	});

	it.each(['granted', 'denied'] as const)('is not drawn where the browser has answered %s', async (permission) => {
		await setup({ permission });

		await expect.element(offer()).not.toBeInTheDocument();
	});
});
