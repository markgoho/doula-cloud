<script lang="ts">
	/*
	 * The one offer of notifications (#4503), to someone the browser has never
	 * asked. It also registers this device where the browser already allows it,
	 * whether or not the offer is drawn.
	 */
	import { onMount } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		closeNotificationsOffer,
		isNotificationsOfferOpen,
		registerStaffDevice,
		turnOnStaffDevice,
		type DeviceNotifications,
		type StaffDevice
	} from '#lib/staffPush.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	let { staffId, practiceId, about, isOffered = true }: StaffDevice & { about: string; isOffered?: boolean } = $props();

	const headingId = $props.id();

	let status = $state<DeviceNotifications>();
	let isOpen = $state(false);
	let isAsking = $state(false);
	let outcome = $state('');
	let error = $state('');

	onMount(async () => {
		isOpen = isNotificationsOfferOpen(staffId);
		status = await registerStaffDevice({ staffId, practiceId }, apiFetchWithSession);
	});

	async function turnOn() {
		isAsking = true;
		error = '';
		status = await turnOnStaffDevice({ staffId, practiceId }, apiFetchWithSession);
		if (status === 'on') outcome = 'Notifications turned on';
		else if (status === 'blocked') outcome = 'Your browser blocked notifications';
		else if (status !== 'unasked') error = "Notifications didn't turn on. Try again.";
		isAsking = false;
	}

	function close() {
		closeNotificationsOffer(staffId);
		isOpen = false;
		document.querySelector<HTMLElement>('#main')?.focus();
	}
</script>

{#if outcome}
	<Notice variant="status" message={outcome} isFocusedOnAppear />
{:else if isOffered && isOpen && (status === 'unasked' || error)}
	<section aria-labelledby={headingId}><!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<stack-l space="var(--space-2)">
			<Heading level={2} variant="card" id={headingId} text="Notifications" />
			<Text text={about} step="meta" tone="muted" />
			{#if error}
				<Notice variant="error" message={error} />
			{/if}
			<div class="acts">
				<Button label="Turn on notifications" variant="secondary" loading={isAsking} onClick={turnOn} />
				<Button label="Close" variant="text" describedBy={headingId} onClick={close} />
			</div>
		</stack-l>
	</section>
{/if}

<style>
	@layer components {
		/* A quiet card (ADR-0077): a tint of the ground and no border. */
		section {
			max-inline-size: var(--measure);
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
		}

		.acts :global(button) {
			inline-size: auto;
		}
	}
</style>
