<script lang="ts" module>
	export const hasModal = true;
</script>

<script lang="ts">
	import PortalShell from '#lib/components/organisms/PortalShell.svelte';
	import type { SignOutOutcome } from '#lib/signOut.js';

	/*
	 * The longest realistic value, not a representative one (ADR-0025): the
	 * places are the product's own and cannot grow, but the Practice name
	 * and the Client's name are hers. All six places, the most the
	 * authenticated layout ever passes: the bottom bar holds three of them
	 * and More, so the demo measures the drawer's full list as well.
	 */
	const navItems = [
		{ label: 'Your care', href: '#care', current: true, icon: 'hand-heart' as const, isInBar: true },
		{ label: 'Messages', href: '#messages', current: false, icon: 'chat-circle' as const, isInBar: true },
		{ label: 'Birth plan', href: '#birth-plan', current: false, icon: 'file-text' as const, isInBar: false },
		{ label: 'Contract', href: '#contract', current: false, icon: 'signature' as const, isInBar: false },
		{ label: 'Invoices', href: '#invoices', current: false, icon: 'receipt' as const, isInBar: true },
		{ label: 'Notifications', href: '#notifications', current: false, icon: 'tray' as const, isInBar: false }
	];

	function signOut(): Promise<SignOutOutcome> {
		return Promise.resolve({ ok: true });
	}
</script>

<stack-l space="var(--space-6)">
	<h1>Portal shell</h1>

	<p>
		Deliberately not the Staff answer. The Practice's name is the portal's identity rather than
		<code>DoulaCloud</code>, because a Client's relationship is with the Client's doula practice and
		not with the software it runs on; there is no Practice switcher, because a Client's own Client
		record belongs to exactly one Practice. The name is a plain link to the portal root. Wide, the
		places are a left nav with the account at its foot and the page a white panel beside it. Narrow,
		three places and More are a bar at the bottom, and More opens the rest with the account.
	</p>

	<PortalShell
		practiceName="Highland Midwifery &amp; Birth Support Collective of Western New York"
		switcherLabel="Highland Midwifery &amp; Birth Support Collective of Western New York, started Mar 12, 2026"
		{navItems}
		name="Anne-Marie Ochieng-Whitfield"
		accountHref="#sign-in-address"
		onOpenFeedback={() => {}}
		{signOut}
	>
		<p>The page.</p>
	</PortalShell>
</stack-l>
