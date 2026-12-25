export interface Tab {
	href: string;
	label: string;
	/**
	The part that is shown: `true` where its address is the page's, `'true'` where it only picks what is shown.
	*/
	current: boolean | 'true';
	onClick?: (event: MouseEvent) => void;
}

export interface Properties {
	/**
	What the parts are parts of, as the `nav`'s name.
	*/
	label: string;
	tabs: readonly Tab[];
}
