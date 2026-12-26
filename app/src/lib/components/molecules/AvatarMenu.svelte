<script lang="ts">
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import MenuButton from './MenuButton.svelte';
	import SignOutButton from './SignOutButton.svelte';
	import type { SignOutOutcome } from '#lib/signOutOutcome.js';

	/*
	 * The person, never the Practice (#431). Practice-scoped settings are a
	 * nav item; what lives here is who is signed in and the two things she
	 * can do about that.
	 *
	 * `accountHref` is optional because the Client portal has no per-person
	 * screen to link to. On the Staff side it is not optional in practice:
	 * /account is where a Doula corrects her own work state (#437), and this
	 * menu is the only chrome that can reach it now the temporary header of
	 * links is gone. The drawing showed identity and Sign out alone; adding
	 * the link is a deliberate departure recorded on the ticket, and it is
	 * the same principle -- a work state is a fact about her, not about any
	 * Practice she works at.
	 */
	interface Properties {
		firstName: string;
		lastName?: string;
		/**
		The signed-in person, by the id their picture is kept under.
		*/
		pictureOf?: string;
		email?: string;
		accountHref?: string;
		/**
		The person's own pages where there are several, before Account. Only Ops passes them.
		*/
		pages?: readonly { label: string; href: string }[];
		/**
		Adds "Help" after Account, in a new tab (#4676). Only the Staff shell passes it.
		*/
		helpHref?: string;
		/**
		Adds "Tell us what you think" between Account and Sign out (#3025,
		#3441). The Staff and Client portal shells pass it.
		*/
		onOpenFeedback?: () => void;
		signOut: () => Promise<SignOutOutcome>;
		/**
		Draws the person's name beside the avatar, as the foot of the Staff
		nav does. The accessible name is the same either way.
		*/
		named?: boolean;
		direction?: 'down' | 'up';
		align?: 'start' | 'end';
		/**
		Lays the person and the acts out as plain rows where they stand, with
		no popover: for a panel that is itself a drawer, where a popover has
		no room to open (#3567).
		*/
		inline?: boolean;
		/**
		False on a page that is no more than the person's own choice (#3586):
		the rows are then text alone, on the line the page's heading starts on.
		*/
		hasAvatar?: boolean;
	}

	let {
		firstName,
		lastName = '',
		pictureOf,
		email,
		pages = [],
		accountHref,
		helpHref,
		onOpenFeedback,
		signOut,
		named = false,
		direction = 'down',
		align = 'end',
		inline = false,
		hasAvatar = true
	}: Properties = $props();

	// The panel shuts first, which hands focus back to the avatar, so the
	// drawer that opens next remembers the avatar and returns focus to it.
	function handleFeedback(event: MouseEvent): void {
		(event.currentTarget as HTMLElement).closest<HTMLElement>('[popover]')?.hidePopover();
		onOpenFeedback?.();
	}

	// First then last, the order every screen prints a Staff member's name in (#1537).
	function fullName(): string {
		return lastName ? `${firstName} ${lastName}` : firstName;
	}

	// Where an address too wide for the panel may wrap: before the @, and
	// before each dot of the domain, never mid-label (#2226).
	function emailParts(address: string): string[] {
		return address.split(/(?=@[^@]*$)|(?<=@.*)(?=\.)/);
	}
</script>

{#snippet address(value: string)}
	{#each emailParts(value) as part, index (index)}{#if index > 0}<wbr />{/if}{part}{/each}
{/snippet}

{#snippet places()}
	{#each pages as { label, href } (href)}<Link {href} {label} variant="menu" />{/each}
	{#if accountHref}
		<Link href={accountHref} label="Account" variant="menu" />
	{/if}
	{#if helpHref}
		<Link href={helpHref} label="Help" variant="menu" />
	{/if}
{/snippet}

{#snippet face()}
	<Avatar {pictureOf} />
	{#if named}<span class="shown-name" aria-hidden="true">{fullName()}</span>{/if}
{/snippet}

<!--
	The name arrives from a request, so for one paint there is nobody to
	name. An empty placeholder of the same 44px keeps the bar's inline end
	still rather than having the avatar shove the row when the session
	lands -- the brief's smoothness requirement, applied to the one part of
	the chrome that is not known at first paint.
-->
{#if firstName === ''}
	<span class="placeholder" aria-hidden="true"></span>
{:else if inline}
	<div class="rows">
		<div class="who">
			{#if hasAvatar}<Avatar size="sm" {pictureOf} />{/if}
			<div class="who-text">
				<!-- A Client is named by an address where that is all there is. -->
				<span class="who-name">{@render address(fullName())}</span>
				{#if email}<span class="email">{@render address(email)}</span>{/if}
			</div>
		</div>
		{@render places()}
		{#if onOpenFeedback}
			<Button label="Tell us what you think" variant="menu" onClick={() => onOpenFeedback()} />
		{/if}
		<SignOutButton {signOut} variant="menu" />
	</div>
{:else}
	<MenuButton label="Your account, {fullName()}" iconOnly visual={face} {align} {direction}>
		<div class="identity">
			<p class="name">{fullName()}</p>
			{#if email}
				<p class="email">{@render address(email)}</p>
			{/if}
		</div>
		<!--
			Rows, not a link and a button card (#2141): each item is the
			panel's full width at one weight. Sign out sits apart from
			Account under a divider, because it ends the session where
			Account goes somewhere. In the panel's own color, not the
			drawing's red: signing out loses nothing, and red is the brief's
			signal for an error or a destructive act; GOV.UK's header draws
			Sign out as a plain link. With no Account (the Client portal) the
			identity's own rule is the divider.
		-->
		<div class="items">
			{@render places()}
			{#if onOpenFeedback}
				<Button label="Tell us what you think" variant="menu" onClick={handleFeedback} />
			{/if}
			<div class="sign-out" class:divided={Boolean(pages.length > 0 || accountHref || helpHref || onOpenFeedback)}>
				<SignOutButton {signOut} variant="menu" />
			</div>
		</div>
	</MenuButton>
{/if}

<style>
	@layer components {
		.placeholder {
			display: inline-block;
			inline-size: var(--hit-target-min);
			block-size: var(--hit-target-min);
		}

		.shown-name {
			min-inline-size: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.rows {
			display: flex;
			flex-direction: column;
			inline-size: 100%;
		}

		.who {
			display: flex;
			align-items: center;
			gap: var(--space-3);
			min-inline-size: 0;
			padding-inline: var(--space-4);
			padding-block-end: var(--space-1);
		}

		.who-text {
			display: flex;
			flex-direction: column;
			min-inline-size: 0;
		}

		.who-name {
			overflow-wrap: anywhere;
			font-weight: var(--font-weight-medium);
		}

		.identity {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			padding: var(--space-3) var(--space-4);
			border-block-end: var(--border-thin) solid var(--color-outline-variant);
		}

		.name {
			margin: 0;
			font-size: var(--text-body-sm-size);
			font-weight: var(--font-weight-semibold);
		}

		.email {
			margin: 0;
			overflow-wrap: anywhere;
			color: var(--color-on-surface-muted);
			font-size: var(--text-meta-size);
		}

		.items {
			display: flex;
			flex-direction: column;
			padding-block: var(--space-1) 0;
		}

		.sign-out {
			display: flex;
			flex-direction: column;
		}

		.divided {
			margin-block-start: var(--space-1);
			padding-block-start: var(--space-1);
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
		}
	}
</style>
