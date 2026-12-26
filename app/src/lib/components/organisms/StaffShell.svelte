<script module lang="ts">
	export { PLACES_IN_BAR, placesInBar } from './StaffShell.types.js';
	import { PLACES_IN_BAR, placesInBar } from './StaffShell.types.js';
	export type { StaffNavItem } from './StaffShell.types.js';
	import type { StaffNavItem } from './StaffShell.types.js';
</script>

<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import NavLink from '#lib/components/atoms/NavLink.svelte';
	import AvatarMenu from '#lib/components/molecules/AvatarMenu.svelte';
	import BrandLockup from '#lib/components/molecules/BrandLockup.svelte';
	import PracticeSwitcher, {
		currentPracticeOf,
		type PracticeOption
	} from '#lib/components/molecules/PracticeSwitcher.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import type { SignOutOutcome } from '#lib/signOut.js';
	import { closeOnLinkPress } from '#lib/closeOnLinkPress.js';
	import { isNavFolded, rememberNavFolded } from '#lib/navFolded.js';
	import type { Properties } from './StaffShell.types.js';

	/*
	 * The Staff shell (ADR-0077): the left nav on its own tint, which folds to
	 * icons, the work in a white panel beside it, the account at the nav's foot. It replaces
	 * the top bar (#3505).
	 *
	 * Narrow, the nav is a bar at the bottom of the screen with four places
	 * and More. More opens the rest of the nav, the Practice and the
	 * account in a drawer, which a native <dialog> traps focus in and
	 * Escape shuts. A person in several Practices also gets a row above the
	 * page that names the one they are in and switches from there (#3759).
	 * A screen that offers no section (the agreement screen, Your account
	 * for a person in no Practice) has no bar to draw, so a slim bar at the top keeps
	 * the lockup and the account in reach.
	 *
	 * `main` is the panel and a container, so a Template inside it reads the
	 * room the panel has, not the window's. It draws the page; the shell
	 * draws everything around it.
	 */
	let {
		navItems,
		practices,
		currentPracticeId,
		firstName,
		lastName,
		pictureOf,
		email,
		accountHref,
		helpHref,
		onOpenFeedback,
		signOut,
		find,
		children
	}: Properties = $props();

	const hasSections = $derived(navItems.length > 0);
	const hasPractice = $derived(currentPracticeOf(practices, currentPracticeId) !== undefined);
	const isInSeveral = $derived(hasSections && hasPractice && practices.length > 1);
	const dailyItems = $derived(navItems.filter((item) => item.group === 'daily'));
	const practiceItems = $derived(navItems.filter((item) => item.group === 'practice'));
	const inBar = $derived(placesInBar(navItems));
	const behindMore = $derived(navItems.filter((item) => !inBar.includes(item)));
	const dailyBehindMore = $derived(behindMore.filter((item) => item.group === 'daily'));
	const practiceBehindMore = $derived(behindMore.filter((item) => item.group === 'practice'));
	const isCurrentBehindMore = $derived(behindMore.some((item) => item.current));

	let isMoreOpen = $state(false);
	let isFolded = $state(isNavFolded());

	function toggleFolded() {
		isFolded = !isFolded;
		rememberNavFolded(isFolded);
	}

	let findPlace = $state<HTMLElement>();
	async function unfoldToFind() {
		toggleFolded();
		await tick();
		findPlace?.querySelector('input')?.focus();
	}

	function openFeedbackFromMore() {
		isMoreOpen = false;
		onOpenFeedback?.();
	}

	const shutOnLinkPress = closeOnLinkPress<HTMLElement>(() => {
		isMoreOpen = false;
	});
</script>

<div class="shell" class:folded={isFolded}>
	<div class="frame">
		<header class="side">
			<div class="brand">
				<BrandLockup isMarkOnly={isFolded} />
			</div>
			{#if find}
				<div class="find-side" bind:this={findPlace}>
					{#if isFolded}
						<NavLink label="Find a Client" icon="magnifying-glass" folded onClick={unfoldToFind} />
					{:else}
						{@render find()}
					{/if}
				</div>
			{/if}
			<div class="places">
				{#if hasSections || hasPractice}
					<nav aria-label="Practice">
						{#if dailyItems.length > 0}
							<ul>
								{#each dailyItems as item (item.href)}
									<li>
										<NavLink
											href={item.href}
											label={item.label}
											icon={item.icon}
											current={item.current}
											count={item.count}
											folded={isFolded}
										/>
									</li>
								{/each}
							</ul>
						{/if}
						{#if hasPractice}
							<div class="group-heading">
								<PracticeSwitcher {practices} {currentPracticeId} variant="heading" />
							</div>
						{/if}
						{#if practiceItems.length > 0}
							<ul>
								{#each practiceItems as item (item.href)}
									<li>
										<NavLink
											href={item.href}
											label={item.label}
											icon={item.icon}
											current={item.current}
											count={item.count}
											folded={isFolded}
										/>
									</li>
								{/each}
							</ul>
						{/if}
					</nav>
				{/if}
			</div>
			<div class="foot">
				{#if hasSections}
					<NavLink
						label={isFolded ? 'Expand' : 'Collapse'}
						icon="sidebar-simple"
						folded={isFolded}
						onClick={toggleFolded}
					/>
				{/if}
				<div class="account">
					<AvatarMenu
						{firstName}
						{lastName}
						{pictureOf}
						{email}
						{accountHref}
						{helpHref}
						{onOpenFeedback}
						{signOut}
						named={!isFolded}
						direction="up"
						align="start"
					/>
				</div>
			</div>
		</header>

		{#if !hasSections}
			<header class="topbar">
				<BrandLockup />
				<PracticeSwitcher {practices} {currentPracticeId} />
				<div class="end">
					<AvatarMenu {firstName} {lastName} {pictureOf} {email} {accountHref} {helpHref} {onOpenFeedback} {signOut} />
				</div>
			</header>
		{/if}

		{#if isInSeveral}
			<header class="which">
				<PracticeSwitcher {practices} {currentPracticeId} variant="heading" />
			</header>
		{/if}

		{#if find}
			<div class="find-top">{@render find()}</div>
		{/if}

		<main id="main" tabindex="-1">
			{@render children()}
		</main>

		{#if hasSections}
			<div class="tabs">
				<nav aria-label="Practice">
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
		{/if}
	</div>

	{#if hasSections}
		<Drawer bind:open={isMoreOpen} heading="More">
			<div class="more" {@attach shutOnLinkPress}>
				{#if dailyBehindMore.length > 0}
					<ul>
						{#each dailyBehindMore as item (item.href)}
							<li>
								<NavLink href={item.href} label={item.label} icon={item.icon} current={item.current} variant="sheet" />
							</li>
						{/each}
					</ul>
				{/if}
				{#if hasPractice}
					<div class="group-heading">
						<PracticeSwitcher {practices} {currentPracticeId} variant="heading" />
					</div>
				{/if}
				{#if practiceBehindMore.length > 0}
					<ul>
						{#each practiceBehindMore as item (item.href)}
							<li>
								<NavLink href={item.href} label={item.label} icon={item.icon} current={item.current} variant="sheet" />
							</li>
						{/each}
					</ul>
				{/if}
				<div class="foot">
					<AvatarMenu
						{firstName}
						{lastName}
						{pictureOf}
						{email}
						{accountHref}
						{helpHref}
						onOpenFeedback={onOpenFeedback && openFeedbackFromMore}
						{signOut}
						inline
					/>
				</div>
			</div>
		</Drawer>
	{/if}
</div>

<style>
	@layer components {
		/* The shell is a container, named because `body` is one too (#540):
		   an unnamed query that failed to find this declaration would
		   resolve against the page and be a viewport query again, and no
		   test could tell. What picks the nav's form is the room the shell
		   has, never the window. */
		.shell {
			container: staff-shell / inline-size;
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
		}

		@media print {
			.side,
			.topbar,
			.which,
			.find-top,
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

		.group-heading {
			padding-block: var(--space-6) var(--space-1);
		}

		/* The panel. `--page-gutter` and `--page-top` are the two lengths
		   every Template starts its heading from, fixed here so the heading
		   sits in one place on every page. */
		main {
			container-type: inline-size;
			flex: 1 0 auto;
			min-inline-size: 0;
			--page-gutter: var(--panel-inset);
			--page-top: var(--panel-top);
			--panel-radius: 0;
			background-color: var(--color-surface-bright);
		}

		main:has(> :global([data-two-layer])) {
			display: grid;
			grid-template-rows: auto 1fr;
			background-color: transparent;
		}

		/* What is said above the page keeps its own height; the page takes the rest. */
		main > :global([data-two-layer]) {
			grid-row: 2;
		}

		main:focus-visible {
			outline-offset: calc(-1 * var(--focus-ring-width));
		}

		.topbar {
			display: flex;
			align-items: center;
			flex-wrap: wrap;
			gap: var(--space-1);
			min-block-size: var(--top-bar-height);
			padding-inline: var(--page-gutter);
			background-color: var(--color-surface-bright);
		}

		.topbar .end {
			display: flex;
			margin-inline-start: auto;
		}

		/* As tall as the name it holds, so a long one wraps inside it. */
		.which {
			padding-block-start: var(--space-1);
			/* The name starts on the line the page's heading starts on. */
			padding-inline: calc(var(--panel-inset) - var(--space-3)) var(--panel-inset);
			background-color: var(--color-surface-bright);
		}

		.find-top {
			position: relative;
			z-index: 1;
			padding-block-start: var(--space-3);
			padding-inline: var(--panel-inset);
			background-color: var(--color-surface-bright);
		}

		/* No heavier than `main` alone, so the wide shell, which draws neither
		   of these, sets its own. */
		:where(.which) + main {
			--page-top: var(--space-2);
		}

		:where(.find-top) + main {
			--page-top: var(--space-3);
		}

		/* The phone's bar. Sticky at the foot of the shell rather than fixed:
		   it takes its own room, so the end of a page is never under it, and
		   the page ground shows nowhere behind it. */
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
			padding-block-start: var(--space-2);
		}

		/* Unavoidable (ADR-0024): the left nav and the phone's bar are two
		   different trees, one always display:none, because no intrinsic
		   mechanism swaps one navigation for another. 48rem is a decided
		   floor, the nav's 15rem and a panel of 33rem, which holds the
		   narrowest Template at its own floor. */
		@container staff-shell (min-width: 48rem) {
			.frame {
				display: grid;
				grid-template-columns: var(--shell-nav-width) minmax(0, 1fr);
			}

			.side {
				position: sticky;
				/* What the search finds is drawn over the page. */
				z-index: 1;
				inset-block-start: 0;
				display: flex;
				flex-direction: column;
				align-self: start;
				block-size: 100dvh;
				padding: calc(var(--shell-ground) + var(--panel-inset)) var(--space-3) var(--space-2);
				background-color: var(--color-surface-dim);
			}

			/* The logo shares its line with the page's heading and the panel's
			   header, which start at the same height and center in the same row. */
			.brand {
				display: flex;
				align-items: center;
				box-sizing: content-box;
				min-block-size: var(--shell-first-row);
				padding: 0 var(--space-3) var(--space-2);
			}

			.side .foot {
				flex-direction: column;
				gap: var(--space-1);
			}

			.account {
				display: flex;
				min-inline-size: 0;
				padding-inline: var(--space-3);
			}

			.account > :global(*) {
				min-inline-size: 0;
				max-inline-size: 100%;
			}

			.folded .account {
				justify-content: center;
				padding-inline: 0;
			}

			/* The Practice's name stands in a block two lines tall, so the
			   places under it sit where they sit whether the nav is open
			   or folded; folded, the name gives way to a rule. */
			.group-heading {
				display: flex;
				flex-direction: column;
				justify-content: flex-end;
				min-block-size: calc(
					var(--space-6) + var(--space-1) + 2 * var(--text-body-size) * var(--text-body-leading)
				);
			}

			.folded .group-heading > :global(*) {
				display: none;
			}

			.folded .group-heading::after {
				content: '';
				block-size: var(--border-thin);
				margin-inline: var(--space-3);
				margin-block-end: var(--space-3);
				background-color: var(--color-outline-variant);
			}

			.folded .frame {
				grid-template-columns: var(--shell-nav-width-folded) minmax(0, 1fr);
			}

			/* The list scrolls when the window is short, and the account at
			   the foot stays in view. */
			.places {
				flex: 1 1 auto;
				min-block-size: 0;
				overflow-y: auto;
				scrollbar-width: thin;
			}

			/* A scrollbar takes its room from the nav's end padding, never
			   from the rows. */
			.folded .places {
				overflow-x: hidden;
				margin-inline-end: calc(-1 * var(--space-3));
			}

			.folded .places > nav {
				inline-size: calc(var(--shell-nav-width-folded) - 2 * var(--space-3));
			}

			.find-side {
				--find-results-size: calc(32 * var(--digit-width));
				padding-block-end: var(--space-3);
			}

			.topbar,
			.which,
			.find-top,
			.tabs {
				display: none;
			}

			main {
				margin: var(--shell-ground) var(--shell-ground) var(--shell-ground) 0;
				--page-top: var(--panel-inset);
				--first-row-block-size: var(--shell-first-row);
				border-radius: var(--radius-panel);
				--panel-radius: var(--radius-panel);
				--stage-block-size: calc(100dvh - 2 * var(--shell-ground));
			}

			main:has(> :global([data-two-layer])) {
				margin: 0;
				padding: var(--shell-ground) var(--shell-ground) var(--shell-ground) 0;
			}
		}
	}
</style>
