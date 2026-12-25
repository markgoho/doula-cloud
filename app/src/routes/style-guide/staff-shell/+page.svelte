<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		role?: 'owner' | 'doula' | 'none';
	}

	/*
	 * #1837: a screen that offers no section -- the agreement screen while
	 * an agreement is due (#1549), and /account -- hands the shell an empty
	 * list, and it draws no bottom bar and no More for it. A Doula's nav is
	 * the same tree with fewer places in it, but it is its own subject for
	 * the check: the Practice's group then holds one place.
	 */
	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Staff shell, for a Doula', props: { role: 'doula' } },
		{ name: 'Staff shell, on a screen that offers no section', props: { role: 'none' } }
	];

	export const hasModal = true;
</script>

<script lang="ts">
	import StaffShell, { type StaffNavItem } from '#lib/components/organisms/StaffShell.svelte';
	import type { PracticeOption } from '#lib/components/molecules/PracticeSwitcher.svelte';
	import type { SignOutOutcome } from '#lib/signOut.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	let { role = 'owner' }: Properties = $props();

	/*
	 * The longest realistic value, not a representative one (ADR-0025):
	 * the nav an Owner or an Admin sees, every place
	 * `practices/+layout.svelte` offers, in its order. A Doula's shorter
	 * list is the same tree with fewer links in it.
	 */
	const ownerItems: StaffNavItem[] = [
		{ label: 'Overview', href: '#overview', icon: 'house', group: 'daily', current: false },
		{ label: 'Clients', href: '#clients', icon: 'users', group: 'daily', current: true },
		{ label: 'On call', href: '#on-call', icon: 'phone-call', group: 'daily', current: false },
		{ label: 'Schedule', href: '#schedule', icon: 'calendar-blank', group: 'daily', current: false },
		{ label: 'Invoices', href: '#invoices', icon: 'receipt', group: 'daily', current: false },
		{ label: 'Contracts', href: '#contracts', icon: 'signature', group: 'practice', current: false },
		{ label: 'Offers', href: '#offers', icon: 'handshake', group: 'practice', current: false },
		{ label: 'Staff', href: '#staff', icon: 'identification-card', group: 'practice', current: false },
		{ label: 'Credits', href: '#credits', icon: 'coins', group: 'practice', current: false },
		{ label: 'Settings', href: '#settings', icon: 'gear', group: 'practice', current: false }
	];
	const doulaItems = ownerItems.filter((item) => ['Overview', 'Clients', 'On call', 'Schedule', 'Contracts', 'Settings'].includes(item.label));
	const navItems = $derived(role === 'owner' ? ownerItems : (role === 'doula' ? doulaItems : []));

	/*
	 * A Practice registers under its legal name and a Doula's address is on
	 * the Practice's domain -- those are what the nav has to fit too.
	 */
	const practices: PracticeOption[] = [
		{
			practiceId: 'p1',
			practiceName: 'Highland Midwifery & Birth Support Collective of Western New York',
			roles: ['owner', 'admin'],
			employmentType: 'employee',
			href: '#highland'
		},
		{
			practiceId: 'p2',
			practiceName: 'Finger Lakes Birth Support and Postpartum Care Cooperative',
			roles: ['doula'],
			employmentType: 'contractor',
			href: '#finger-lakes'
		}
	];

	function signOut(): Promise<SignOutOutcome> {
		return Promise.resolve({ ok: true });
	}
</script>

<StaffShell
	{navItems}
	{practices}
	currentPracticeId="p1"
	firstName="Persephone"
	lastName="Adeyemi-Wollstonecraft"
	email="persephone.adeyemi-wollstonecraft@highland-midwifery-group.example.org"
	accountHref="#account"
	helpHref="https://doula.cloud/help"
	{signOut}
>
	<stack-l class="demo" space="var(--space-group)">
		<Heading level={1} variant="page" text="Clients" />
		<Text
			text="The nav sits on its own tint at the left and folds to icons with Collapse, the account at its foot, and this panel holds the page. Narrow, the nav is a bar at the bottom with four places and More; More opens the rest, the Practice and the account in a drawer, and a person in several Practices reads the current one's name above the page. A screen that offers no section draws a slim bar at the top."
		/>
	</stack-l>
</StaffShell>

<style>
	.demo {
		padding: var(--page-top) var(--page-gutter) var(--space-8);
	}
</style>
