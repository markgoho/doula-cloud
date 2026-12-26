<script lang="ts">
	// PROTOTYPE (#2435): what support sees. The real birth page, as one Staff member, with the hidden parts taken out by the server.
	import Button from '#lib/components/atoms/Button.svelte';
	import Dialog from '#lib/components/molecules/Dialog.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import { on } from 'svelte/events';
	import { typical } from '../practices/[practiceId]/engagements/[engagementId]/page.fixture.js';
	import EngagementScreen from '../practices/[practiceId]/engagements/[engagementId]/EngagementScreen.svelte';
	import { TYPICAL_STAFF } from '../typicalAgency.js';
	import StaffFrame from './StaffFrame.svelte';
	import { ENDS, hidden, PRACTICE, sessionOf } from './world.js';

	let { staffId, isInitials, onPerson, onLeave }: { staffId: string; isInitials: boolean; onPerson: (id: string) => void; onLeave: () => void } = $props();

	const member = $derived(TYPICAL_STAFF.find((each) => each.staffId === staffId)!);
	const words = (each: (typeof TYPICAL_STAFF)[number]) => (each.roles.includes('owner') ? 'Owner' : each.roles.includes('admin') ? 'Admin' : each.employmentType === 'contractor' ? 'Contractor' : 'Doula');
	const given = (typical.component as unknown as { props: { data: Record<string, unknown> } }).props.data;
	const data = $derived({ ...hidden(given, isInitials), session: sessionOf(staffId) });

	let isChoosing = $state(false);
	let chosen = $state('staff-1');
	let isRefused = $state(false);

	// The server refuses every change; a press that would start one says so.
	function lookOnly(node: HTMLElement) {
		return on(node, 'click', (event) => {
			const control = (event.target as Element).closest('button, a, summary, label');
			if (!control || control.closest('header, [role=tablist], nav')) return;
			const label = control.getAttribute('aria-label') ?? control.textContent ?? '';
			if (!/\b(add|move|reassign|decline|approve|withdraw|print|send|change|save|end|record|remove|edit|void|refund|reverse|mark|write|log|book|start|cancel|call|message|reply|delete|upload|download)\b/i.test(label)) return;
			event.preventDefault();
			event.stopPropagation();
			isRefused = true;
			setTimeout(() => (isRefused = false), 3500);
		}, { capture: true });
	}
</script>

<div class="support" role="region" aria-label="Support access">
	<p><strong>{PRACTICE}</strong> <span>as {member.name}, {words(member)}</span></p>
	<p class="end">Ends {ENDS}</p>
	<div class="acts">
		<Button label="Change person" variant="secondary" size="sm" onClick={() => { chosen = staffId; isChoosing = true; }} />
		<Button label="Leave" variant="secondary" size="sm" onClick={onLeave} />
	</div>
	<p class="said" role="status">{isRefused ? 'Look only. Nothing changed.' : ''}</p>
</div>
<div {@attach lookOnly}>
	<StaffFrame place="Clients" person={member.name} practiceName={PRACTICE} isContractor={member.employmentType === 'contractor'}>
		{#key `${staffId} ${isInitials}`}<EngagementScreen {...{ data } as never} />{/key}
	</StaffFrame>
</div>

<Dialog bind:open={isChoosing} label="Whose screens?">
	{#if isChoosing}
		<stack-l space="var(--space-4)">
			<RadioGroup legend="Whose screens?" findLabel="Find a person" name="person" value={chosen} onChange={(value) => (chosen = value)} options={TYPICAL_STAFF.map((each) => ({ value: each.staffId, label: `${each.name}, ${words(each)}` }))} />
			<FormActions>
				<Button label="Show these screens" onClick={() => { isChoosing = false; onPerson(chosen); }} />
				<Button label="Cancel" variant="secondary" onClick={() => (isChoosing = false)} />
			</FormActions>
		</stack-l>
	{/if}
</Dialog>

<style>
	.support { position: sticky; inset-block-start: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-5); padding: var(--space-3) var(--space-5); background: var(--color-surface); border-block-end: 3px solid var(--color-primary, currentcolor); }
	.support p { margin: 0; }
	.end { color: var(--color-on-surface-muted); }
	.acts { display: flex; gap: var(--space-2); margin-inline-start: auto; }
	.said { flex-basis: 100%; font-weight: 600; }
	.said:empty { display: none; }
</style>
