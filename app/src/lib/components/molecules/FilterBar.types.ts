import type { Snippet } from 'svelte';
import type { OnChangeApply } from '#lib/changeApply.js';

export interface Properties {
	/**
	 * The list's own URL: where the form goes with no script running.
	 */
	action: string;
	/**
	 * The route's client-side navigation. It owns `preventDefault()`.
	 */
	onSubmit?: (event: SubmitEvent) => void;
	/**
	 * Given, the bar applies when a checkbox, a radio or a select changes:
	 * after a 250ms settle that each new change restarts, and for a select
	 * the keyboard stepped, once Enter is pressed or focus leaves it. Typed
	 * fields never trigger it. `replace` is false for the first change after
	 * a control gains focus and true for the changes that follow, so a route
	 * adds one history entry and then replaces it; `changed` names the form
	 * fields that changed since the last send. Return `false` when nothing was
	 * sent, so the next change still adds its entry.
	 */
	onChangeApply?: OnChangeApply;
	/**
	 * What the bar does, in a few words ("Narrow the schedule").
	 */
	legend: string;
	/**
	 * The result, in words ("Showing 2 scheduled visits.").
	 */
	status: string;
	/**
	 * True when the list under the bar holds nothing: its empty state
	 * says so on screen, and the status line is then for a screen
	 * reader only.
	 */
	empty?: boolean;
	/**
	 * Where "Clear filters" goes: the list with nothing applied. Given
	 * only while a filter is on. The link follows the tags, so Apply sits
	 * in the same place whether or not it is there; beside exactly one tag
	 * it is not drawn (`appliedCount`).
	 */
	clearHref?: string;
	/**
	 * The filters that are on, by name, for the summary a narrow column
	 * draws: "Filters: Only my Clients" for one, "Filters: 2 on" for
	 * more. The summary stays closed until the person opens it, so a
	 * phone's first screen holds the list.
	 */
	activeLabels?: string[];
	/**
	 * The id of the result line, so a table can be described by it
	 * (`DataTable`'s `describedBy`) and the skip link can land on it.
	 * Generated when not given.
	 */
	statusId?: string;
	/**
	 * With `foldsFieldsOnly`: the longest wording the result line can say, which the
	 * bar draws unseen under it. The line then reserves what that wording takes at the
	 * bar's width (one line where it fits on one, two at most), so the list does not
	 * move between results. Without it the line reserves two lines.
	 */
	statusRuler?: string;
	/**
	 * The filters that are on, as GOV.UK's "selected filters": one `<li>` for
	 * each, a removable tag, drawn after Apply on its row, in the room the row
	 * leaves beside it. Given only while a filter is on.
	 */
	applied?: Snippet;
	/**
	 * How many tags `applied` draws. Beside exactly one, its × does what
	 * "Clear filters" would, so the link is drawn only beside two or more, or
	 * while a filter is on that draws no tag (`clearHref` with none).
	 */
	appliedCount?: number;
	/**
	 * A filter is on that draws no tag, such as the order: beside one tag the
	 * tag's × would leave it on, so "Clear filters" is drawn.
	 */
	hasUntaggedFilter?: boolean;
	/**
	 * Switches that sit in a row of their own above the fields, so a
	 * switch drawn or hidden never moves a field or Apply. A group of them
	 * is a `<fieldset>` (or a `RadioGroup isInline` with its `legend`) whose
	 * legend is drawn on the row, before its boxes.
	 */
	switches?: Snippet;
	/**
	 * Keep the switches and Apply in view at every width and fold only
	 * the fields behind the summary, for a bar whose switches are the
	 * filters most often wanted. The summary then names the fields that
	 * are on (`activeLabels`: only those).
	 */
	foldsFieldsOnly?: boolean;
	/**
	 * With `foldsFieldsOnly`: the switches fold too, in a narrow column, as the
	 * first thing inside the fold, then `children`, then `folded`, then Order.
	 * Apply, the tags and the result line stay in view. From 43rem the fold is
	 * not drawn and the switches take a full row above the fields. Its consumer
	 * is the On call roster.
	 */
	foldsSwitches?: boolean;
	/**
	 * Opens the fold while true, so a refusal worded beside a folded field is
	 * never out of sight. The person may close it again.
	 */
	isForcedOpen?: boolean;
	/**
	 * Leave the check of a field's own `min`, `max` and `required` to the
	 * route, which words a refusal beside the fields, so the browser's tooltip
	 * does not come first. Its consumer is the On call roster, whose From and
	 * To carry a native `min` and `max` (the picker disables the days the
	 * roster does not serve) and whose own words answer a bad range.
	 */
	novalidate?: boolean;
	/**
	 * Whether a newer result is on its way. Apply shows its loading state,
	 * so a press is answered at once and cannot be sent twice.
	 */
	isBusy?: boolean;
	/**
	 * With `foldsFieldsOnly`: the fields that fold behind the summary in a
	 * narrow column, such as a rarely wanted select. `children` then stays
	 * in view at every width, for the field a reader reaches for most (a
	 * name to find a record by).
	 */
	folded?: Snippet;
	/**
	 * The order a reader can choose for the rows (#2869): a labeled `Order`
	 * select, submitted with Apply as the form field `order`, and the last
	 * field before Apply where the bar is wide. Where the bar is narrow it
	 * folds with `folded` behind the summary (with `foldsFieldsOnly`: "More
	 * filters and order", or "Order" when nothing else folds), and a bar that
	 * folds whole draws it inside the fold as it does every field. Its cell
	 * is held at the drawn width of its longest option, so a pick never moves
	 * Apply, and it is never counted in `activeLabels`. `value`
	 * is the order the select shows, the route's draft, which it seeds from the
	 * address and puts back in step after a move; the empty value is the list's own
	 * order and is left out of the address. `onChange` reports a pick
	 * before Apply, for a route that builds its address from its own state.
	 */
	order?: {
		options: readonly { value: string; label: string }[];
		/**
		Every wording the order takes in the route's other views, so its cell holds one width across them (#2958).
		*/
		alsoSizedBy?: readonly { value: string; label: string }[];
		value: string;
		onChange?: (value: string) => void;
	};
	/**
	 * The summary's words for what folds, when the route knows better than
	 * the bar: "Order" where `folded` is given but draws nothing for this reader.
	 */
	foldLabel?: string;
	/**
	 * The fields, each a `LabeledField` with a named control. A bar of
	 * switches alone has none.
	 */
	children?: Snippet;
}
