<script lang="ts">
	/*
	 * The color a Doula is drawn in, as one question (#4589). The Change on the
	 * Color row of the Staff member's page opens it. Two Doulas may share a
	 * color, so each one says who has it now, picked or automatic.
	 */
	import { apiFetchWithSession } from '#lib/api.js';
	import { HUE_NAMES, PERSON_HUES, automaticHue, hueFill, hueText, type PersonHue } from '#lib/personHue.js';
	import { updateColor, type StaffSummary } from '#lib/staff.js';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import MembershipQuestion from '../MembershipQuestion.svelte';
	import { staffRoute } from '../staffRoute.svelte.js';

	const AUTOMATIC = 'automatic';
	type Answer = PersonHue | typeof AUTOMATIC;

	const route = staffRoute();
	const automatic = $derived(automaticHue(route.staffId));

	let answer = $state<Answer>(AUTOMATIC);
	let others = $state.raw<readonly StaffSummary[]>([]);

	const isDoula = (member: StaffSummary) => member.roles.includes('doula');

	function start(member: StaffSummary, members: readonly StaffSummary[]) {
		if (!isDoula(member)) throw new Error('Only a Doula has a color.');
		answer = member.color ?? AUTOMATIC;
		others = members.filter((other) => isDoula(other) && other.staffId !== member.staffId);
	}

	function usedBy(hue: PersonHue): string | undefined {
		const names = others.filter((other) => (other.color ?? automaticHue(other.staffId)) === hue).map((other) => other.name);
		return names.length === 0 ? undefined : `Used by ${names.join(', ')}`;
	}

	const options = $derived<{ value: Answer; label: string; description?: string }[]>([
		{ value: AUTOMATIC, label: 'Automatic', description: HUE_NAMES[automatic] },
		...PERSON_HUES.map((hue) => ({ value: hue, label: HUE_NAMES[hue], description: usedBy(hue) }))
	]);

	async function save(member: StaffSummary, practiceId: string): Promise<string> {
		const color = answer === AUTOMATIC ? undefined : answer;
		await updateColor(apiFetchWithSession, practiceId, member.staffId, color);
		return `${member.name}'s color is now ${color ? HUE_NAMES[color] : 'Automatic'}.`;
	}
</script>

<MembershipQuestion subject="color" question={(name) => `Choose a color for ${name}`} isAdminsForOwners {start} {save}>
	{#snippet controls()}
		<RadioGroup name="doula-color" {options} value={answer} onChange={(chosen) => (answer = chosen)}>
			{#snippet lead(value)}
				{@const hue = value === AUTOMATIC ? automatic : value}
				<span class="swatch" style:background-color={hueFill(hue)} style:color={hueText(hue)} aria-hidden="true"><Icon name="user" size={20} /></span>
			{/snippet}
		</RadioGroup>
	{/snippet}
</MembershipQuestion>

<style>
	@layer components {
		.swatch {
			display: grid;
			place-items: center;
			inline-size: var(--avatar-size);
			block-size: var(--avatar-size);
			border-radius: 50%;
		}
	}
</style>
