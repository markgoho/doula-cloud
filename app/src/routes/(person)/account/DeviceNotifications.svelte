<script lang="ts">
	/*
	 * Notifications on this device (#4347): on or off where the browser lets a
	 * person choose, or why it doesn't.
	 */
	import { onMount } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		registerStaffDevice,
		turnOffStaffDevice,
		turnOnStaffDevice,
		type DeviceNotifications,
		type StaffDevice
	} from '#lib/staffPush.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';

	let { device }: { device: StaffDevice } = $props();

	const REASONS: Partial<Record<DeviceNotifications, { value: string; hint: string }>> = {
		blocked: { value: 'Blocked by your browser', hint: "Allow notifications for this site in your browser's settings, then reload." },
		unsupported: { value: 'Not supported by this browser', hint: 'Use a current version of Chrome, Edge, Firefox, or Safari.' },
		'home-screen': { value: 'Not on your Home Screen', hint: 'Tap Share, then Add to Home Screen, and open DoulaCloud from there.' }
	};

	type Choice = 'on' | 'off';

	let current = $state<DeviceNotifications>();
	let wanted = $state<Choice>();
	let refusal = $state('');

	const reason = $derived(current && REASONS[current]);
	const chosen = $derived(wanted ?? (current === 'on' ? 'on' : 'off'));
	const isChanging = $derived(wanted !== undefined);

	onMount(async () => {
		current = await registerStaffDevice(device, apiFetchWithSession);
	});

	async function choose(choice: Choice) {
		refusal = '';
		wanted = choice;
		current = await (choice === 'on' ? turnOnStaffDevice : turnOffStaffDevice)(device, apiFetchWithSession);
		wanted = undefined;
		if (current === 'blocked') refusal = 'Your browser blocked notifications';
		else if (current === (choice === 'on' ? 'off' : 'on')) refusal = `Notifications didn't turn ${choice}. Try again.`;
	}
</script>

{#if current === undefined}
	Checking
{:else if reason}
	{reason.value}
	<Text text={reason.hint} step="meta" tone="muted" />
{:else}
	<RadioGroup
		legend="Notifications on this device"
		isLegendHidden
		options={[
			{ value: 'on', label: 'On', isDisabled: isChanging },
			{ value: 'off', label: 'Off', isDisabled: isChanging }
		]}
		value={chosen}
		onChange={choose}
	/>
	{#if current === 'unasked'}
		<Text text="Your browser asks you to allow them." step="meta" tone="muted" />
	{/if}
{/if}
{#if refusal}
	<Notice variant="error" message={refusal} isFocusedOnAppear={current === 'blocked'} />
{/if}
