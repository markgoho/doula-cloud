<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import NavLink from '$ui/atoms/NavLink.svelte';
	import type { IconName } from '$ui/atoms/Icon/manifest.js';
	import AvatarMenu from '$ui/molecules/AvatarMenu.svelte';
	import Drawer from '$ui/organisms/Drawer.svelte';
	import { closeOnLinkPress } from '../../../../app/src/lib/closeOnLinkPress.ts';
	import { resolve } from '$app/paths';
	import { endSession, SERVICE_PROBLEM, type Operator } from '../session.ts';

	let {
		operator,
		pathname,
		onsignedout,
		signOut = endSession
	}: {
		operator: Operator | undefined;
		pathname: string;
		onsignedout: () => void | Promise<void>;
		signOut?: () => Promise<void>;
	} = $props();

	const sections: { label: string; href: string; icon: IconName }[] = [
		{ label: 'Practices', href: resolve('/practices/(browse)'), icon: 'users' },
		{ label: 'Monthly Credits', href: resolve('/credits'), icon: 'coins' },
		{ label: 'Sales by state', href: resolve('/sales-by-state'), icon: 'map-pin' },
		{ label: 'Disputes', href: resolve('/disputes'), icon: 'warning-circle' },
		{ label: 'Unit cost', href: resolve('/costs'), icon: 'receipt' },
		{ label: 'Feedback', href: resolve('/feedback'), icon: 'chat-circle' },
		{ label: 'Questions', href: resolve('/questions/(browse)'), icon: 'magnifying-glass' },
		{ label: 'Reset two-factor authentication', href: resolve('/staff'), icon: 'identification-card' },
		{ label: 'Signup allowlist', href: resolve('/signup-allowlist'), icon: 'list-checks' },
		{ label: 'Signup gate', href: resolve('/signup-gate'), icon: 'user-plus' },
		{ label: 'Flags', href: resolve('/flags'), icon: 'bookmark-simple' },
		{ label: 'Segments', href: resolve('/segments'), icon: 'tag' },
		{ label: 'Legal versions', href: resolve('/legal-versions'), icon: 'file-text' },
		{ label: 'Stedi notices', href: resolve('/stedi-notices'), icon: 'envelope-simple' },
		{ label: 'System', href: resolve('/system'), icon: 'gear' },
		{ label: 'Claude connector', href: resolve('/connector'), icon: 'lock' },
		{ label: 'Passkeys', href: resolve('/passkeys'), icon: 'user-check' },
		{ label: 'Operator log', href: resolve('/operator-log'), icon: 'clock-counter-clockwise' }
	];

	let isMenuOpen = $state(false);

	const shutOnLinkPress = closeOnLinkPress<HTMLElement>(() => {
		isMenuOpen = false;
	});

	const firstNameOf = (name: string) => name.split(' ', 1).join('');
	const lastNameOf = (name: string) => name.split(' ').slice(1).join(' ');

	function isCurrent(href: string): boolean {
		return pathname === href || pathname.startsWith(`${href}/`);
	}

	async function endOperatorSession(): Promise<{ ok: true } | { ok: false; message: string }> {
		try {
			await signOut();
		} catch {
			return { ok: false, message: SERVICE_PROBLEM };
		}
		isMenuOpen = false;
		await onsignedout();
		return { ok: true };
	}
</script>

<header>
	<div class="top">
		{#if operator}
			<Link href={resolve('/')} label="DoulaCloud operations" variant="brand" />
			<div class="menu-toggle">
				<Button label="Menu" variant="secondary" size="sm" onClick={() => (isMenuOpen = true)} />
			</div>
		{:else}
			<p class="service">DoulaCloud operations</p>
		{/if}
	</div>
	{#if operator}
		{@const firstName = firstNameOf(operator.name)}
		{@const lastName = lastNameOf(operator.name)}
		<nav class="places" aria-label="Operations">
			<ul>
				{#each sections as section (section.href)}
					<li>
						<NavLink href={section.href} label={section.label} icon={section.icon} current={isCurrent(section.href)} />
					</li>
				{/each}
			</ul>
		</nav>
		<div class="foot">
			<AvatarMenu {firstName} {lastName} email={operator.email} signOut={endOperatorSession} named direction="up" align="start" />
		</div>
		<Drawer bind:open={isMenuOpen} heading="Menu">
			<div class="more" {@attach shutOnLinkPress}>
				<nav aria-label="Operations">
					<ul>
						{#each sections as section (section.href)}
							<li>
								<NavLink
									href={section.href}
									label={section.label}
									icon={section.icon}
									current={isCurrent(section.href)}
									variant="sheet"
								/>
							</li>
						{/each}
					</ul>
				</nav>
				<AvatarMenu {firstName} {lastName} signOut={endOperatorSession} inline />
			</div>
		</Drawer>
	{/if}
</header>

<style>
	@layer components {
		header {
			display: flex;
			flex-direction: column;
			min-inline-size: 0;
			padding: var(--space-5) var(--space-3) var(--space-2);
		}

		.top {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-3);
			padding: 0 var(--space-3) var(--space-5);
		}

		.service {
			margin: 0;
			font-size: var(--text-subheading-size);
			font-weight: var(--text-subheading-weight);
			letter-spacing: var(--text-subheading-tracking);
			line-height: var(--text-subheading-leading);
			color: var(--color-on-surface);
			text-decoration: none;
		}

		.menu-toggle {
			display: none;
		}

		.places {
			flex: 1 1 auto;
			min-block-size: 0;
			overflow-y: auto;
			scrollbar-width: thin;
		}

		ul {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.foot {
			display: flex;
			padding: var(--space-2) var(--space-3) 0;
		}

		.more {
			display: flex;
			flex-direction: column;
			gap: var(--space-4);
		}

		/* Unavoidable (ADR-0024): the side nav and the Menu drawer are two trees, because no intrinsic mechanism swaps one navigation for another. 48rem is the app shell's floor. */
		@container shell (width < 48rem) {
			header {
				padding-block: var(--space-3);
			}

			.top {
				padding-block-end: 0;
			}

			.menu-toggle {
				display: block;
			}

			.places,
			.foot {
				display: none;
			}
		}
	}
</style>
