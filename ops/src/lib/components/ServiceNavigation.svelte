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

	interface Place {
		label: string;
		href: string;
		icon: IconName;
	}

	const groups: { heading: string; places: Place[] }[] = [
		{
			heading: 'People',
			places: [
				{ label: 'Practices', href: resolve('/practices/(browse)'), icon: 'users' },
				{ label: 'Feedback', href: resolve('/feedback'), icon: 'chat-circle' },
				{ label: 'Questions', href: resolve('/questions/(browse)'), icon: 'magnifying-glass' }
			]
		},
		{
			heading: 'Money',
			places: [
				{ label: 'Monthly Credits', href: resolve('/credits'), icon: 'coins' },
				{ label: 'Unit cost', href: resolve('/costs'), icon: 'receipt' },
				{ label: 'Sales by state', href: resolve('/sales-by-state'), icon: 'map-pin' },
				{ label: 'Disputes', href: resolve('/disputes'), icon: 'warning-circle' }
			]
		},
		{
			heading: 'Signup',
			places: [
				{ label: 'Signup gate', href: resolve('/signup-gate'), icon: 'user-plus' },
				{ label: 'Signup allowlist', href: resolve('/signup-allowlist'), icon: 'list-checks' },
				{ label: 'Legal versions', href: resolve('/legal-versions'), icon: 'file-text' }
			]
		},
		{
			heading: 'Releases',
			places: [
				{ label: 'Flags', href: resolve('/flags'), icon: 'bookmark-simple' },
				{ label: 'Segments', href: resolve('/segments'), icon: 'tag' }
			]
		},
		{
			heading: 'Service',
			places: [
				{ label: 'System', href: resolve('/system'), icon: 'gear' },
				{ label: 'Stedi notices', href: resolve('/stedi-notices'), icon: 'envelope-simple' },
				{ label: 'Operator log', href: resolve('/operator-log'), icon: 'clock-counter-clockwise' }
			]
		}
	];
	const ownPages = [
		{ label: 'Passkeys', href: resolve('/passkeys') },
		{ label: 'Claude connector', href: resolve('/connector') }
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

{#snippet places(variant: 'side' | 'sheet')}
	{#each groups as group (group.heading)}
		<section>
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a menu group's name is smaller than any size the Heading atom has -->
			<h2 id="{variant}-{group.heading}">{group.heading}</h2>
			<ul aria-labelledby="{variant}-{group.heading}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
				{#each group.places as place (place.href)}
					<li><NavLink href={place.href} label={place.label} icon={place.icon} current={isCurrent(place.href)} {variant} /></li>
				{/each}
			</ul>
		</section>
	{/each}
{/snippet}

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
			{@render places('side')}
		</nav>
		<div class="foot">
			<AvatarMenu {firstName} {lastName} email={operator.email} signOut={endOperatorSession} pages={ownPages} named direction="up" align="start" />
		</div>
		<Drawer bind:open={isMenuOpen} heading="Menu">
			<div class="more" {@attach shutOnLinkPress}>
				<nav aria-label="Operations">
					{@render places('sheet')}
				</nav>
				<AvatarMenu {firstName} {lastName} signOut={endOperatorSession} pages={ownPages} inline />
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

		section + section {
			margin-block-start: var(--space-4);
		}

		h2 {
			margin: 0;
			padding: 0 var(--space-3) var(--space-1);
			color: var(--color-on-surface-muted);
			font-size: var(--text-meta-size);
			font-weight: var(--font-weight-semibold);
			line-height: var(--text-label-leading);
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
