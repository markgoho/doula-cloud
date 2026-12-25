<script lang="ts">
	/*
	 * #303: what a push notification is (and is not), and a durable way to
	 * turn it on or off without signing out.
	 *
	 * The explanation sits above the action deliberately, and nothing on
	 * this route calls turnOnPushSubscription except handleToggle below --
	 * the browser's own permission prompt only ever fires from that one
	 * click, after she has read what it is for. #61's content-free rule
	 * (ADR-0002/ADR-0009) means the copy can describe the mechanism but
	 * never show her a worked example naming her Practice.
	 *
	 * A Button rather than a Checkbox+Save: turning push on is not a value
	 * that "saves" quietly, it is an act with an immediate side effect (the
	 * browser's own permission dialog) -- the same shape the account page's
	 * "Send a new verification link" secondary button already uses for an
	 * async action rather than a form field.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { apiFetchWithSession } from '#lib/api.js';
	import { readRoute, routePath, routeRequest } from '#lib/bffRoute.js';
	import { connectionOr, RefusalError, refusalMessage, SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import {
		isHomeScreenRequiredForPush,
		pushPermission,
		requestPushPermission,
		turnOnPushSubscription,
		unregisterPushSubscription
	} from '#lib/pushRegistration.js';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	// The durable preference ("wants notifications") and this device's
	// actual ability to receive a push are two separate facts (#715) --
	// collapsed into one type rather than two booleans so "on but this
	// device can't receive" is a state this type names, not an invariant
	// two variables have to be kept in step to represent.
	type NotificationStatus = 'off' | 'on' | 'blocked';

	// A device that has not been asked is off: the press is what asks.
	const STATUS_BY_PERMISSION: Record<NotificationPermission, NotificationStatus> = {
		granted: 'on',
		default: 'off',
		denied: 'blocked'
	};

	// The preference's read. Its value is held in `notificationStatus`
	// below, which a toggle then moves.
	const preference = new PageRead();
	let notificationStatus: NotificationStatus = $state('off');
	let isSaving = $state(false);
	let saveError = $state('');
	let savedNotice = $state('');

	const isEnabled = $derived(notificationStatus !== 'off');

	const READ_PREFERENCE = 'GET /api/portal/engagements/{engagementId}/notification-preference' as const;
	const SAVE_PREFERENCE = 'PUT /api/portal/engagements/{engagementId}/notification-preference' as const;

	// A refusal says what the server said; a read that never answered --
	// a dropped connection, an unreadable body -- is the service's problem,
	// the same as the sibling Sign-in address screen words it.
	async function loadPreference() {
		const response = await apiFetchWithSession(routePath(READ_PREFERENCE, { engagementId: page.params.engagementId! }));
		if (!response.ok) throw new RefusalError(await refusalMessage(response));
		const data = await readRoute(READ_PREFERENCE, response);
		// A read of the device's current permission, never a subscribe
		// attempt -- catches permission having been revoked since this
		// device last subscribed, without the mere mount ever risking the
		// browser's own permission prompt (see registerPushSubscriptionIfEnabled's
		// doc comment for why that prompt is reserved for an explicit toggle).
		notificationStatus = data.enabled ? STATUS_BY_PERMISSION[pushPermission()] : 'off';
	}

	let isHomeScreenRequired = $state(false);

	onMount(() => {
		isHomeScreenRequired = isHomeScreenRequiredForPush();
		return preference.load(loadPreference, (error) =>
			error instanceof RefusalError ? error.message : connectionOr(error, SERVICE_PROBLEM)
		);
	});

	/*
	 * The durable preference is written before the device is
	 * registered/unregistered: it is the lasting truth #303's send-path
	 * filter reads, and the Message push path already refuses to send on a
	 * mute regardless of whether any subscription row exists. Writing it
	 * first means a failed subscribe/unsubscribe call never leaves the
	 * stored choice out of step with what she asked for.
	 *
	 * The browser's question comes before both, while the press still counts
	 * as one (#4473). A person who closes it has changed nothing.
	 */
	async function handleToggle(shouldEnable: boolean) {
		saveError = '';
		savedNotice = '';
		isSaving = true;
		try {
			const permission = shouldEnable ? await requestPushPermission() : undefined;
			if (permission === 'default') return;

			const response = await apiFetchWithSession(
				...routeRequest(SAVE_PREFERENCE, { engagementId: page.params.engagementId! }, {
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ enabled: shouldEnable })
				})
			);
			if (!response.ok) {
				saveError = await refusalMessage(response);
				return;
			}
			const saved = await readRoute(SAVE_PREFERENCE, response);

			const owner = { engagementId: page.params.engagementId! };
			if (saved.enabled) {
				const outcome = permission === 'granted' ? await turnOnPushSubscription(owner, apiFetchWithSession) : 'refused';
				if (outcome === 'registered') {
					notificationStatus = 'on';
					savedNotice = 'Notifications are on for this device.';
				} else if (outcome === 'not-installed') {
					notificationStatus = 'off';
					saveError = "Notifications didn't turn on. Try again.";
				} else {
					// A failed subscribe attempt must never claim success (#715) --
					// the status snippet below shows the device-level caveat instead.
					notificationStatus = 'blocked';
				}
			} else {
				await unregisterPushSubscription(owner, apiFetchWithSession);
				notificationStatus = 'off';
				savedNotice = 'Notifications are off.';
			}
		} catch (error) {
			saveError = connectionOr(error, SERVICE_PROBLEM);
		} finally {
			isSaving = false;
		}
	}
</script>

{#snippet intro()}
	{#if isHomeScreenRequired}
		<Notice
			variant="info"
			message="To hear when a message is waiting, add DoulaCloud to your Home Screen: tap Share, then Add to Home Screen. An iPhone or iPad only sends notifications to apps on your Home Screen."
		/>
	{/if}
	<Text
		text="This device can tell you when a message is waiting. If it's urgent, call {page.data.supportAccess ? page.data.practiceName : 'your doula'}."
		tone="variant"
	/>
	<!-- What a notification leaves out is behind a Details, so the intro stays one line (#2023). -->
	<Details summary="What a notification shows">
		<Text text="Never who sent the message or what it says. You open the app to read it." />
	</Details>
{/snippet}

{#snippet status()}
	{#if notificationStatus === 'off'}
		<Text text="Notifications are currently off." />
	{:else if notificationStatus === 'on'}
		<Text text="Notifications are currently on for this device." />
	{:else}
		<Notice
			variant="info"
			message="Notifications are turned on, but this device isn't receiving them. To fix this, allow notifications for this site in your browser's own settings."
		/>
	{/if}
{/snippet}

{#snippet actions()}
	<Button
		type="button"
		label={isEnabled ? 'Turn off notifications' : 'Turn on notifications'}
		loading={isSaving}
		onClick={() => handleToggle(!isEnabled)}
	/>
	{#if savedNotice}
		<Notice variant="status" message={savedNotice} />
	{/if}
	{#if saveError}
		<Notice variant="error" message={saveError} />
	{/if}
{/snippet}

<FormPage
	title="Notifications"
	serviceName={page.data.practiceName}
	backHref={resolve('/portal/(authenticated)/engagements/[engagementId]/account', { engagementId: page.params.engagementId! })}
	backLabel="Account"
	{intro}
	fieldsets={[{ content: status }]}
	{actions}
	read={preference.frame('Loading your notification settings')}
/>
