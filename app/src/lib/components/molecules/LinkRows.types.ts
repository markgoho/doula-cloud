export interface LinkRow {
	label: string;
	value: string;
	/**
	 * Where the row goes. A row without one is a fact, not a link.
	 */
	href?: string;
}
