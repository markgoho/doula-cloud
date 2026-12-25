<script lang="ts">
	/*
	 * Everything this device holds that the service does not have yet, whichever
	 * Practice it is for (#1933). What it can send it sends by itself; what somebody
	 * else changed in the meantime, or the service refused, is settled here.
	 */
	import { untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { apiFetch, apiFetchWithSession } from '#lib/api.js';
	import { formatScheduledVisit } from '#lib/dates.js';
	import { loadEngagement, loadVisitsPage } from '#lib/engagementDetail.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { deleteUnsent, sendAllTheSame, didSendUnsent, unsentState, type UnsentWrite } from '#lib/unsentWrites.svelte.js';
	import NotSentScreen from './NotSentScreen.svelte';

	const writes = $derived(unsentState.writes.filter((write) => write.sent === undefined));

	const clientNames = new SvelteMap<string, string>();
	const visitDays = new SvelteMap<string, string>();

	// Only names what is listed: a card stands without either.
	async function nameCare({ practiceId, engagementId }: UnsentWrite) {
		clientNames.set(engagementId, 'A Client');
		const reference = { practiceId, engagementId };
		const [care, visits] = await Promise.allSettled([
			loadEngagement(apiFetchWithSession, reference),
			loadVisitsPage(apiFetchWithSession, reference, '')
		]);
		if (care.status === 'fulfilled') clientNames.set(engagementId, care.value.clientDisplayName);
		if (visits.status === 'rejected') return;
		for (const visit of [...visits.value.upcoming, ...visits.value.earlier]) {
			visitDays.set(visit.visitId, formatScheduledVisit(visit.scheduledAt, practiceTimeZone()));
		}
	}
	$effect(() => {
		for (const write of writes) if (!untrack(() => clientNames.has(write.engagementId))) void untrack(() => nameCare(write));
	});

	async function didSend({ id }: UnsentWrite): Promise<boolean> {
		await sendAllTheSame(id);
		await didSendUnsent(apiFetch);
		return unsentState.writes.every((write) => write.id !== id || write.sent !== undefined);
	}
</script>

<NotSentScreen {writes} {clientNames} {visitDays} onSend={didSend} onDelete={({ id }) => deleteUnsent(id)} />
