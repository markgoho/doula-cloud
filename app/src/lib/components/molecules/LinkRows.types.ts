export interface LinkRow {
	label: string;
	value: string;
	/**
	 * Where the row goes. A row without one is a fact, not a link.
	 */
	href?: string;
	/**
	 * Runs as the row's link is followed, for rows in a panel that closes on the way.
	 */
	onClick?: () => void;
}
