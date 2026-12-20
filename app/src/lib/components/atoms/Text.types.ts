export interface Properties {
	text: string;
	step?: 'body' | 'body-sm' | 'label' | 'meta';
	tone?: 'default' | 'variant' | 'muted';
	/**
	 * Lets a caller join this paragraph to a control's `aria-describedby`
	 * (#257) -- e.g. explaining why a disabled button is disabled.
	 * Undefined by default: most callers render standalone prose no
	 * control needs to reference.
	 */
	id?: string;
}
