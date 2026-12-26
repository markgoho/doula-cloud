<script lang="ts">
	// PROTOTYPE (#2435): the real Staff shell with sample people.
	import type { Snippet } from 'svelte';
	import StaffShell, { type StaffNavItem } from '#lib/components/organisms/StaffShell.svelte';
	import type { PracticeOption } from '#lib/components/molecules/PracticeSwitcher.svelte';

	type Place = 'Clients' | 'Settings' | 'Schedule' | 'On call' | 'Staff';

	let { place, person, isContractor = false, practiceName = 'Riverside Doula Collective', children }: { place?: Place; person: string; practiceName?: string; isContractor?: boolean; children: Snippet } = $props();

	const names = $derived(person.split(' '));
	const items: readonly (Omit<StaffNavItem, 'href' | 'current'> & { isPractice?: boolean })[] = [
		{ label: 'Overview', icon: 'house', group: 'daily' },
		{ label: 'Clients', icon: 'users', group: 'daily' },
		{ label: 'On call', icon: 'phone-call', group: 'daily' },
		{ label: 'Schedule', icon: 'calendar-blank', group: 'daily' },
		{ label: 'Invoices', icon: 'receipt', group: 'daily' },
		{ label: 'Contracts', icon: 'signature', group: 'practice' },
		{ label: 'Offers', icon: 'handshake', group: 'practice' },
		{ label: 'Staff', icon: 'identification-card', group: 'practice' },
		{ label: 'Settings', icon: 'gear', group: 'practice' }
	];
	const navItems = $derived<StaffNavItem[]>(
		items
			.filter((item) => !isContractor || (item.label !== 'Invoices' && item.label !== 'Staff'))
			.map((item) => ({ ...item, href: `#/nav-${item.label}`, current: item.label === place }))
	);
	const practices = $derived<PracticeOption[]>([
		{
			practiceId: 'p1',
			practiceName,
			roles: isContractor ? ['doula'] : ['owner', 'admin', 'doula'],
			employmentType: isContractor ? 'contractor' : 'employee',
			href: '#/practice'
		}
	]);
	const signOut = async () => ({ ok: true }) as const;
</script>

<StaffShell {navItems} {practices} currentPracticeId="p1" firstName={names[0] ?? ''} lastName={names[1] ?? ''} pictureOf="staff-1" accountHref="#/account" {signOut}>
	{@render children()}
</StaffShell>