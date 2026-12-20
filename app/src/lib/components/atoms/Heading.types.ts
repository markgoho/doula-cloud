export interface Properties {
	level: 1 | 2 | 3 | 4 | 5 | 6;
	variant?: 'page' | 'section' | 'card';
	text: string;
	/**
	Lets a caller point an `aria-labelledby` at this heading -- RecordDetail's section landmarks (#507). spelling:ignore: aria-labelledby is an ARIA attribute name
	*/
	id?: string;
	/**
	 * A heading that replaces what was on screen takes focus the moment
	 * it appears (#816, #2018): replacing a form under a keyboard or
	 * screen reader user without moving her focus leaves her tabbing
	 * forward through a page she was never told had changed. The
	 * heading takes tabindex="-1" so it can hold focus without ever
	 * joining the tab order, which is the GOV.UK pattern for exactly
	 * this. A boolean rather than an attachment passthrough keeps the
	 * atom closed: taking focus on arrival is the one thing a heading
	 * is ever asked to do beyond being read.
	 */
	focusOnAppearing?: boolean;
}
