import type { Snippet } from 'svelte';
import type { IconName } from './Icon/manifest.js';

export interface Properties {
	label: string;
	/*
	 * `link`: inline prose that reads as a link rather than a control
	 * with its own chrome, which sits inside a sentence rather than
	 * beside one. `size` has no effect on it: a
	 * link-in-a-sentence takes exactly the room its own words need,
	 * never the sm/md/lg padding scale the other variants share.
	 *
	 * `menu`: a row in a menu button's panel, the avatar menu's Sign out
	 * (#2141). The full width of the panel and the same weight as the
	 * `Link` rows beside it, which is why it takes no size scale either.
	 */
	variant?: 'primary' | 'secondary' | 'text' | 'destructive' | 'quiet-destructive' | 'bare' | 'link' | 'menu';
	size?: 'sm' | 'md' | 'lg';
	type?: 'button' | 'submit' | 'reset';
	disabled?: boolean;
	/*
	 * Unavailable, but still focusable (#1920): `aria-disabled` in place
	 * of `disabled`, and a press does nothing. For a button that can be
	 * pressed into its own unavailable state while it has focus -- a
	 * field editor's *Move down* that has just moved its row to the end
	 * of the list. A `disabled` button there drops focus to the page,
	 * and the person is told nothing. Here focus stays, and a screen
	 * reader reads the button as unavailable.
	 */
	ariaDisabled?: boolean;
	/*
	 * The button's own action is in flight. It takes the `ariaDisabled`
	 * form above, not `disabled` (#2119): a `disabled` button drops focus
	 * to the page, so a keyboard user who pressed "Load more" or a
	 * submit, and whose action then failed, started the next Tab at the
	 * top of the page. Here focus stays, a screen reader reads the button
	 * as busy and unavailable, and a press does nothing -- a submit's
	 * press is canceled too, so the form is not sent twice.
	 */
	loading?: boolean;
	icon?: IconName;
	/*
	 * Where the icon sits relative to the label. `end` exists for a
	 * disclosure caret, which has to follow the thing it discloses --
	 * a caret before the Practice name would read as a bullet (#452).
	 */
	iconPosition?: 'start' | 'end';
	iconOnly?: boolean;
	/*
	 * Arbitrary content in place of the icon, for a trigger whose face
	 * is a component rather than a glyph -- the shell's avatar button
	 * (#452). `label` is still rendered as real DOM text, hidden by
	 * `iconOnly` when the visual carries the meaning, so the accessible
	 * name comes from the document rather than from aria-label.
	 */
	visual?: Snippet;
	/*
	 * The id of a `popover` element this button toggles. Native popover
	 * invocation, so the top layer, light dismiss, Escape and returning
	 * focus to this button are the browser's job rather than ours.
	 */
	popoverTarget?: string;
	expanded?: boolean;
	/*
	 * The id of the element this button discloses, when that element
	 * is not the `popoverTarget` above -- a control that names a caller's
	 * own `Drawer` (#1521) does it this way, since a `Drawer` opens
	 * through a bound `open` prop rather than through native popover
	 * invocation.
	 */
	ariaControls?: string;
	/*
	 * Same mechanism as `Link`'s own `describedBy` (#515): a repeated
	 * per-row Button -- DataTable's rowActions, the Client Fields' archived
	 * list's "Collect again" -- reads the same bare word on
	 * every row to a screen-reader user tabbing through or scanning a
	 * rotor's controls list. The caller joins this to a visually-hidden
	 * sibling naming the row, the same way CheckAnswers's Change links
	 * do; the atom stays closed over children so the fix is one prop
	 * rather than a second way to pass content in.
	 */
	describedBy?: string;
	/*
	 * A name that says which row the button acts on, for a repeated
	 * per-row Button whose visible word is the same on every row.
	 * It begins with the visible `label`, as `Link`'s `ariaLabel` does.
	 */
	ariaLabel?: string;
	/*
	 * For a caller that moves focus here, such as an error summary's link.
	 */
	id?: string;
	/*
	 * The opener of an in-place form takes focus back after Cancel
	 * (#2103), the way `Heading`'s own `focusOnAppearing` takes it when a
	 * form appears. Cancel removes the form, and the Cancel button with
	 * it, so focus would fall to the page; GOV.UK returns the reader to
	 * where the change was asked from. Most openers are drawn again only
	 * once their form has gone, so this focuses the button the moment it
	 * renders; a row's Change that stays on screen takes focus the moment
	 * this turns true. The caller sets it from Cancel and clears it when
	 * the form opens again, so a save, whose status takes focus, never
	 * moves focus here.
	 */
	focusOnAppearing?: boolean;
	/*
	 * The id of the `form` a `submit` Button sends when it is drawn away
	 * from that form's own element, as in a ruled strip whose fields open
	 * below it.
	 */
	form?: string;
	onClick?: (event: MouseEvent) => void;
}
