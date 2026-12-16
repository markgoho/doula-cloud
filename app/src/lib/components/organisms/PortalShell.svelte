<script module lang="ts">
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';

	export interface PortalNavItem {
		label: string;
		href: string;
		current: boolean;
		icon: IconName;
		/**
		The places a Client reaches most are in the phone's bar. The rest are
		behind More, with her account.
		*/
		isInBar: boolean;
	}

	/**
	The first two words of a name, for the initials its mark carries.
	*/
	export function nameParts(name: string): { first: string; last: string } {
		const [first, last = ''] = name.trim().split(/\s+/, 2) as [string, string?];
		return { first, last };
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import NavLink from '#lib/components/atoms/NavLink.svelte';
	import AvatarMenu from '#lib/components/molecules/AvatarMenu.svelte';
	import SignOutButton from '#lib/components/molecules/SignOutButton.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import PortalFooter from '#lib/components/organisms/PortalFooter.svelte';
	import { closeOnLinkPress } from '#lib/closeOnLinkPress.js';
	import type { SignOutOutcome } from '#lib/signOut.js';
	import { resolve } from '$app/paths';

	/*
	 * The Client portal's shell (ADR-0077). Deliberately not the Staff answer:
	 * the Practice's name is the portal's identity rather than `DoulaCloud`,
	 * because a Client's relationship is with her doula's Practice and not
	 * with the software it runs on (#431). The name is a plain link to the
	 * portal root, the address a Client whose Portal Account reaches more than
	 * one Engagement uses to move between them (#310).
	 *
	 * Wide, the places are a left nav on the page's ground with her account at
	 * its foot, and the page is a white panel beside it. Narrow, the places
	 * she reaches most are a bar at the bottom of the screen where a thumb
	 * rests, and More holds the rest with her account, in a drawer: there is
	 * one form for six places at 320px, and no hamburger.
	 *
	 * The bar is the room the page has, never the window: `.shell` is a named
	 * container (#540).
	 */
	interface Properties {
		practiceName: string;
		/**
		The accessible name for the portal-root link, built by
		`clientRegister.ts`'s `engagementLabel` from the Practice's name and
		when this Engagement began (#310).
		*/
		switcherLabel: string;
		navItems: PortalNavItem[];
		/**
		The one name the portal knows the Client by (#1537).
		*/
		name: string;
		accountHref?: string;
		onOpenFeedback?: () => void;
		signOut: () => Promise<SignOutOutcome>;
		children: Snippet;
	}

	let { practiceName, switcherLabel, navItems, name, accountHref, onOpenFeedback, signOut, children }: Properties =
		$props();

	const inBar = $derived(navItems.filter((item) => item.isInBar));
	const behindMore = $derived(navItems.filter((item) => !item.isInBar));
	const isCurrentBehindMore = $derived(behindMore.some((item) => item.current));
	const mark = $derived(nameParts(practiceName));
	const person = $derived(nameParts(name));

	let isMoreOpen = $state(false);

	const shutOnLinkPress = closeOnLinkPress<HTMLElement>(() => {
		isMoreOpen = false;
	});
</script>

{#snippet brand()}
	<div class="brand">
		<Avatar firstName={mark.first} lastName={mark.last} size="md" />
		<Link href={resolve('/(signed-out)')} label={practiceName} ariaLabel={switcherLabel} variant="brand" />
	</div>
{/snippet}

{#snippet account(isInDrawer: boolean)}
	{#if isInDrawer}
		{#if name}
			<div class="who">
				<Avatar firstName={person.first} lastName={person.last} size="sm" />
				<span class="who-name">{name}</span>
			</div>
		{/if}
		<div class="rows">
			{#if accountHref}
				<Link href={accountHref} label="Account" variant="menu" />
			{/if}
			{#if onOpenFeedback}
				{@const open = onOpenFeedback}
				<Button
					label="Tell us what you think"
					variant="menu"
					onClick={() => {
						isMoreOpen = false;
						open();
					}}
				/>
			{/if}
			<SignOutButton {signOut} variant="menu" />
		</div>
	{:else}
		<AvatarMenu
			firstName={person.first}
			lastName={person.last}
			{accountHref}
			{onOpenFeedback}
			{signOut}
			named
			direction="up"
			align="start"
		/>
	{/if}
{/snippet}

<div class="shell">
	<div class="frame">
		<header class="side">
			{@render brand()}
			<nav aria-label="Your care">
				<ul>
					{#each navItems as item (item.href)}
						<li><NavLink href={item.href} label={item.label} icon={item.icon} current={item.current} /></li>
					{/each}
				</ul>
			</nav>
			<div class="foot">{@render account(false)}</div>
		</header>

		<header class="topbar">{@render brand()}</header>

		<div class="stage">
			<main id="main" tabindex="-1">
				{@render children()}
			</main>
			<PortalFooter />
		</div>

		<!-- jscpd:ignore-start -- the bottom bar StaffShell draws too: its places and a More button in a list, two shells that differ in their places and their account, and a shared component for one list is the heavier choice (ADR-0018) -->
		<div class="tabs">
			<nav aria-label="Your care">
				<ul>
					{#each inBar as item (item.href)}
						<li>
							<NavLink href={item.href} label={item.label} icon={item.icon} current={item.current} variant="tab" />
						</li>
					{/each}
					<li>
						<NavLink
							label="More"
							icon="dots-three"
							variant="tab"
							current={isMoreOpen || isCurrentBehindMore}
							expanded={isMoreOpen}
							onClick={() => (isMoreOpen = true)}
						/>
					</li>
				</ul>
			</nav>
		</div>
		<!-- jscpd:ignore-end -->
	</div>

	<Drawer bind:open={isMoreOpen} heading="More">
		<div class="more" {@attach shutOnLinkPress}>
			<ul>
				{#each behindMore as item (item.href)}
					<li><NavLink href={item.href} label={item.label} icon={item.icon} current={item.current} variant="sheet" /></li>
				{/each}
			</ul>
			<div class="foot">{@render account(true)}</div>
		</div>
	</Drawer>
</div>

<style>
	@layer components {
		/* jscpd:ignore-start -- the shell's frame StaffShell draws too (left nav on the ground, white panel beside it, bottom bar under 48rem): the two differ in their places, their account and their identity, and a shared shell with slots for all three is the heavier choice (ADR-0018) */
		/* The shell is a container, named because `body` is one too (#540): an
		   unnamed query that failed to find this declaration would resolve
		   against the page and be a viewport query again, and no test could
		   tell. */
		.shell {
			container: portal-shell / inline-size;
			display: flex;
			flex: 1 0 auto;
			flex-direction: column;
		}

		/* The base size re-resolved against the shell (#544): a `cqi`
		   resolves against the nearest ANCESTOR container, so the shell
		   cannot answer its own. */
		.shell > *,
		main > :global(*) {
			font-size: var(--text-body-size);
		}

		/* The phone's bar sits over the end of the window, so a field the
		   browser scrolls into view stops above it. */
		:global(html) {
			scroll-padding-block-end: calc(var(--shell-tab-height) + var(--space-4));
		}

		.frame {
			display: flex;
			flex: 1 0 auto;
			flex-direction: column;
			min-inline-size: 0;
			background-color: var(--color-surface-bright);
			--dock-offset: calc(var(--shell-tab-height) + var(--space-2) + var(--space-1));
		}

		@media print {
			.side,
			.topbar,
			.tabs {
				display: none;
			}
		}

		.side {
			display: none;
		}

		ul {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.brand {
			display: flex;
			align-items: center;
			gap: var(--space-3);
			min-inline-size: 0;
		}

		.topbar {
			display: flex;
			align-items: center;
			min-block-size: var(--top-bar-height);
			padding-inline: var(--page-gutter);
		}

		.stage {
			display: flex;
			flex: 1 0 auto;
			flex-direction: column;
			min-inline-size: 0;
		}

		/* The panel. `--page-gutter` and `--page-top` are the two lengths every
		   Template starts its heading from, fixed here so the heading sits in
		   one place on every page. */
		main {
			container-type: inline-size;
			flex: 1 0 auto;
			min-inline-size: 0;
			--page-gutter: var(--panel-inset);
			--page-top: var(--panel-top);
		}

		main:focus-visible {
			outline-offset: calc(-1 * var(--focus-ring-width));
		}

		/* The phone's bar. Sticky at the foot of the shell rather than fixed:
		   it takes its own room, so the end of a page is never under it. */
		.tabs {
			position: sticky;
			inset-block-end: 0;
			z-index: 1;
			padding-block: var(--space-1) var(--space-2);
			background-color: var(--color-surface-bright);
			box-shadow: 0 calc(-1 * var(--border-thin)) 0 var(--color-surface-container-high);
		}

		.tabs ul {
			flex-direction: row;
			justify-content: space-between;
			gap: 0;
		}

		.tabs li {
			display: flex;
			flex: 1 1 auto;
			justify-content: center;
		}

		.tabs li > :global(*) {
			inline-size: 100%;
			min-block-size: var(--shell-tab-height);
		}

		.more {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
		}

		.foot {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			padding-block-start: var(--space-2);
		}

		.who {
			display: flex;
			align-items: center;
			gap: var(--space-3);
			padding-inline: var(--space-3);
			min-inline-size: 0;
		}

		.who-name {
			min-inline-size: 0;
			overflow-wrap: anywhere;
			font-weight: var(--font-weight-medium);
		}

		.rows {
			display: flex;
			flex-direction: column;
		}

		/* Unavoidable (ADR-0024): the left nav and the phone's bar are two
		   different trees, one always display:none, because no intrinsic
		   mechanism swaps one navigation for another. 48rem is the nav's 15rem
		   and a panel of 33rem, which holds the portal's column at its floor. */
		@container portal-shell (min-width: 48rem) {
			.frame {
				display: grid;
				grid-template-columns: var(--shell-nav-width) minmax(0, 1fr);
				background-color: var(--color-surface);
				--dock-offset: inherit;
			}

			.side {
				position: sticky;
				inset-block-start: 0;
				display: flex;
				flex-direction: column;
				gap: var(--space-5);
				align-self: start;
				block-size: 100dvh;
				padding: var(--space-5) var(--space-3) var(--space-3);
				background-color: var(--color-surface);
				overflow-y: auto;
				scrollbar-width: thin;
			}

			.side .foot {
				margin-block-start: auto;
				padding-inline: var(--space-3);
			}

			.topbar,
			.tabs {
				display: none;
			}

			.stage {
				margin: var(--shell-ground) var(--shell-ground) var(--shell-ground) 0;
			}

			main {
				border-radius: var(--radius-panel);
				background-color: var(--color-surface-bright);
			}
		}
		/* jscpd:ignore-end */
	}
</style>
