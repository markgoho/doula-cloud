import type { IconName } from './Icon/manifest.js';

export interface Properties {
	href: string;
	label: string;
	variant?:
		| 'primary'
		| 'secondary'
		| 'outline'
		| 'pill'
		| 'card'
		| 'rail'
		| 'chip'
		| 'part'
		| 'tab'
		| 'box'
		| 'start'
		| 'nav'
		| 'sheet'
		| 'skip'
		| 'step'
		| 'error'
		| 'brand'
		| 'menu';
	icon?: IconName;
	/*
	 * The link to where the reader is: `true` is the page (`aria-current="page"`);
	 * `'true'` is a choice in a set, such as the applied filter, and takes
	 * `aria-current="true"` (#2755).
	 */
	current?: boolean | 'true';
	/*
	 * A link that switches a narrowing on or off, rather than going
	 * anywhere: `true` is on. The `box` variant is announced as a
	 * checkbox that is checked and any other as a button that is pressed,
	 * and Space presses it as Enter follows a link. The `href` still
	 * names the address the switch leads to.
	 */
	pressed?: boolean;
	/*
	 * Text elsewhere on the page that qualifies this link, joined to it
	 * the way `TextInput` joins a hint to a control. `StepRail` (#464)
	 * needs it: a step's status is a sibling of its link, so without
	 * this a keyboard user tabbing the rail hears "Where Sarah lives"
	 * and never "Not started" -- which is the half that says whether
	 * there is anything to go back for.
	 */
	describedBy?: string;
	/*
	 * Overrides the accessible name `label` would otherwise give the
	 * link, without changing what is drawn. `PortalShell`'s own
	 * portal-root link needs it (#310): its visible text stays the
	 * Practice name, so the bar's measured content floor (#564) does
	 * not move, while its accessible name carries the fuller
	 * `engagementLabel` words a screen-reader user needs to tell this
	 * link's destination apart from the "Your care" nav item beside it.
	 */
	ariaLabel?: string;
	/*
	 * Runs as the link is followed, before the navigation. The link
	 * still navigates by its `href`; this is for a screen that must
	 * hand something to the next one outside the URL -- the Client
	 * search gives intake what was typed this way (#1829), since a
	 * Client's details do not belong in an address.
	 */
	onClick?: (event: MouseEvent) => void;
	/*
	 * Marks the one link a list row opens, for the row's own click
	 * handler to find (`DataTable`).
	 */
	isRowLink?: boolean;
}
