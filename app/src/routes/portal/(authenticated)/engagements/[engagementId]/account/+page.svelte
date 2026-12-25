<script lang="ts">
	/*
	 * What the person signed in can set, each on a page of its own and each row
	 * with what it is now (ADR-0089, "Overview page"). These are jobs a person
	 * does and leaves, not places, so they are here and not in the side nav.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { readRoute, routePath } from '#lib/bffRoute.js';
	import { connectionOr, refusalError, SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { pushPermission } from '#lib/pushRegistration.js';
	import { SHARE_CARE_HEADING, loadSharedWith } from '#lib/sharedCare.js';
	import LinkRows from '#lib/components/molecules/LinkRows.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';

	const SESSION = 'GET /api/portal/session' as const;
	const PREFERENCE = 'GET /api/portal/engagements/{engagementId}/notification-preference' as const;

	interface Settings {
		signInAddress: string;
		hasNotifications?: boolean;
		sharedWith?: string;
	}

	const settings = new PageRead<Settings>({ hold: 'portal-account', holdSearch: [] });
	const engagementId = $derived(page.params.engagementId!);
	// A person the care is shared with has a sign-in of their own and nothing else to set (ADR-0083).
	const isOwnCare = $derived(!page.data.supportAccess);

	async function readSignInAddress(): Promise<string> {
		const response = await apiFetchWithSession(routePath(SESSION, {}));
		if (!response.ok) throw await refusalError(response);
		const session = await readRoute(SESSION, response);
		return session.signInAddress;
	}

	async function areNotificationsOn(): Promise<boolean> {
		const response = await apiFetchWithSession(routePath(PREFERENCE, { engagementId }));
		if (!response.ok) throw await refusalError(response);
		const preference = await readRoute(PREFERENCE, response);
		return preference.enabled && pushPermission() === 'granted';
	}

	onMount(() =>
		settings.load(async () => {
			const [signInAddress, hasNotifications, person] = await Promise.all([
				readSignInAddress(),
				isOwnCare ? areNotificationsOn() : undefined,
				isOwnCare ? loadSharedWith(apiFetchWithSession, engagementId) : undefined
			]);
			return { signInAddress, hasNotifications, sharedWith: person?.name };
		}, (error) => connectionOr(error, SERVICE_PROBLEM))
	);

	const rows = $derived([
		...(isOwnCare
			? [
					{
						label: SHARE_CARE_HEADING,
						value: settings.value?.sharedWith ?? 'Nobody',
						href: resolve('/portal/(authenticated)/engagements/[engagementId]/share-care', { engagementId })
					},
					{
						label: 'Notifications',
						value: settings.value?.hasNotifications ? 'On for this device' : 'Off',
						href: resolve('/portal/(authenticated)/engagements/[engagementId]/notifications', { engagementId })
					}
				]
			: []),
		{
			label: 'Email you sign in with',
			value: settings.value?.signInAddress ?? '',
			href: resolve('/portal/(authenticated)/engagements/[engagementId]/sign-in-address', { engagementId })
		}
	]);
</script>

{#snippet content()}
	<LinkRows {rows} />
{/snippet}

<DocumentPage title="Account" serviceName={page.data.practiceName} read={settings.frame('Loading your account')} {content} />
