<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import Button from '#lib/components/atoms/Button.svelte';
	import { closeOnLinkPress } from '#lib/closeOnLinkPress.js';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';

	/*
	 * A control that reveals a small panel beside itself: the shell's
	 * Practice switcher and its avatar menu (#452).
	 *
	 * Native `popover` does the work. The browser puts the panel in the top
	 * layer, dismisses it on a click outside or on Escape, and returns focus
	 * to the trigger -- three behaviors that are otherwise a document
	 * listener, a key handler and a stored element reference each. The
	 * script here mirrors the open state onto `aria-expanded`, which not
	 * every engine yet derives from `popovertarget` on its own, pins the
	 * fallback position, and shuts the panel when a link in it is pressed
	 * (#2335), which a client-side navigation would not.
	 *
	 * Deliberately not `role="menu"`. That role is a promise of arrow-key
	 * navigation between items, and these panels hold ordinary links and
	 * buttons that Tab already reaches. `aria-haspopup` is left off for the
	 * same reason.
	 */
	interface Properties {
		/*
		 * The trigger's accessible name, always real DOM text.
		 */
		label: string;
		icon?: IconName;
		iconPosition?: 'start' | 'end';
		/*
		 * Hide the trigger's label visually; the visual or icon carries it.
		 */
		iconOnly?: boolean;
		visual?: Snippet;
		/*
		 * Which edge of the trigger the panel lines up with.
		 */
		align?: 'start' | 'end';
		/*
		 * Which way the panel opens. A menu at the foot of the Staff nav
		 * has no room below it, so it opens above.
		 */
		direction?: 'down' | 'up';
		/*
		 * A button pressed in the panel shuts it, as a link does, for a menu
		 * of acts that each do their work where the page is.
		 */
		closesOnButtonPress?: boolean;
		children: Snippet;
	}

	let {
		label,
		icon,
		iconPosition = 'end',
		iconOnly = false,
		visual,
		align = 'end',
		direction = 'down',
		closesOnButtonPress = false,
		children
	}: Properties = $props();

	// Per instance, so a component rendered twice in one document -- the
	// avatar menu is in the desktop bar and again inside the narrow sheet --
	// does not collide with itself over one id.
	const instanceId = $props.id();
	const panelId = `menu-panel-${instanceId}`;

	// See BrandLockup: an interpolated class attribute compiles to a nullish
	// check the gate can never satisfy for a prop that has a default.
	const panelClasses = $derived(`panel align-${align} ${direction}`);

	/*
	 * The box the panel opens under (#1573). It is the wrapper rather than
	 * the button because a top bar stretches the wrapper to its own height,
	 * so the wrapper's bottom edge is the bar's -- and a bar grows when a
	 * long Practice name wraps. Named per instance, for the same reason as
	 * the panel id above.
	 */
	const anchorName = `--menu-${instanceId}`;
	let menu = $state<HTMLDivElement>();

	let isOpen = $state(false);

	/*
	 * Where the fallback below pins the panel, read as it opens: the bar's
	 * height is no longer a constant a stylesheet can name. Set whether or
	 * not the engine has anchor positioning -- where it has, the rule that
	 * reads this is overridden and the number is simply unused.
	 */
	let fallbackTop = $state<string>();

	function handleBeforeToggle(event: ToggleEvent) {
		if (menu && event.newState === 'open') {
			fallbackTop = `${menu.getBoundingClientRect().bottom}px`;
		}
	}

	function handleToggle(event: ToggleEvent) {
		isOpen = event.newState === 'open';
	}

	/*
	 * #2335: a link in the panel that moves to another page shuts the
	 * panel as it is pressed, before the router runs (`closeOnLinkPress`
	 * says why then). Hiding hands focus back to the trigger, and the
	 * router then resets it for the new page. A button in the panel (Sign
	 * out) is left to its own handler.
	 */
	const hideOnLinkPress = closeOnLinkPress<HTMLDivElement>((panel) => panel.hidePopover());

	const hideOnButtonPress: Attachment<HTMLDivElement> = (panel) => {
		if (!closesOnButtonPress) return;
		function handleClick(event: MouseEvent) {
			if (event.target instanceof Element && event.target.closest('button')) panel.hidePopover();
		}
		panel.addEventListener('click', handleClick);
		return () => panel.removeEventListener('click', handleClick);
	};
</script>

<div class="menu" bind:this={menu} style:anchor-name={anchorName}>
	<Button
		{label}
		{icon}
		{iconPosition}
		{iconOnly}
		{visual}
		variant="bare"
		popoverTarget={panelId}
		expanded={isOpen}
	/>
	<div
		id={panelId}
		popover="auto"
		class={panelClasses}
		style:position-anchor={anchorName}
		style:--menu-fallback-top={fallbackTop}
		onbeforetoggle={handleBeforeToggle}
		ontoggle={handleToggle}
		{@attach hideOnLinkPress}
		{@attach hideOnButtonPress}
	>
		{@render children()}
	</div>
</div>

<style>
	@layer components {
		/* Stretched to whatever row holds it, with the button centered
		   inside, so in a top bar this box's bottom edge is the bar's own
		   and the panel opens below the bar however tall it grew (#1573). */
		.menu {
			display: inline-flex;
			align-self: stretch;
			align-items: center;
		}

		.panel {
			inline-size: max-content;
			min-inline-size: var(--menu-panel-min);
			max-inline-size: min(var(--menu-panel-max), calc(100dvw - var(--page-gutter) * 2));
			margin: 0;
			padding: var(--space-2);
			overflow: hidden;
			border: 0;
			border-radius: var(--radius-card);
			background-color: var(--color-surface-bright);
			box-shadow: 0 var(--space-1) var(--space-4) color-mix(in oklch, var(--color-on-surface) 14%, transparent);
			color: var(--color-on-surface);
			font-family: var(--font-family-base);

			/* Without anchor positioning a popover is centered in the viewport,
			   which for a top-bar menu reads as a modal that never opened.
			   Pin it under the bar at the inline end instead: not tethered to
			   the trigger, but in the place a person is already looking.
			   Under the bar's real bottom edge, read as the panel opens, since
			   a wrapped Practice name makes the bar taller than
			   `--top-bar-height` (#1573). */
			position: fixed;
			inset: auto;
			inset-block-start: var(--menu-fallback-top, var(--top-bar-height));
			inset-inline-end: var(--page-gutter);
		}

		/* Rows are 44px and softly rounded inside the panel's own padding. */
		.panel :global(:is(a, button)) {
			min-block-size: var(--hit-target-min);
			border-radius: var(--radius-field);
		}

		.panel.up {
			inset-block: auto var(--space-2);
			inset-inline: var(--space-2) auto;
		}

		@supports (position-area: block-end span-inline-start) {
			.panel {
				/* Anchored to the wrapper named above rather than to the button
				   that invoked it: the wrapper spans the bar's height. */
				position: absolute;
				inset: auto;
				margin-block-start: var(--space-1);
				/* Flip toward the viewport rather than off it -- a switcher
				   near the inline end has no room to span inline-end. When
				   neither side has room, as for the narrow bar's switcher at
				   320px, where it sits near the inline start (#2151), center
				   it under the trigger inside the gutters, rather than let
				   the browser shove it against the window's edge. */
				position-try-fallbacks: flip-inline, --menu-panel-within-gutters;
			}

			.panel.up {
				margin-block: 0 var(--space-1);
			}

			/* Each side spans from the trigger's edge to the page gutter, not
			   to the window's edge, so a side "has room" only if the panel
			   keeps the gutter the rest of the page keeps (#2151). The panel
			   is held against the trigger's edge explicitly: with one inset
			   set, the default alignment would push it to the gutter instead.
			   flip-inline swaps the insets and the alignment along with the
			   area. */
			.align-start {
				position-area: block-end span-inline-end;
				inset-inline-end: var(--page-gutter);
				justify-self: start;
			}

			.align-end {
				position-area: block-end span-inline-start;
				inset-inline-start: var(--page-gutter);
				justify-self: end;
			}

			.up.align-start {
				position-area: block-start span-inline-end;
			}

			.up.align-end {
				position-area: block-start span-inline-start;
			}
		}

		/* Below the trigger, across the whole width between the two
		   gutters. */
		@position-try --menu-panel-within-gutters {
			position-area: block-end span-all;
			inset-inline: var(--page-gutter);
			justify-self: anchor-center;
		}
	}
</style>
