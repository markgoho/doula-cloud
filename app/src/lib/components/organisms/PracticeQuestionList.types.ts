import type { FieldType } from '#lib/planTemplate.js';
export interface Properties {
	questions: readonly ListedQuestion[];
	/**
	The line an empty list shows.
	*/
	emptyMessage: string;
	/**
	Where a question opens; absent for a reader who may not change it.
	*/
	changeHref?: (question: ListedQuestion) => string;
	/**
	Shows the choices of a question that has them, for a reader deciding on a
	whole list at once (#4636).
	*/
	isOptionsShown?: boolean;
}

/** What a row of the list reads of a Plan Template field or a Client
 * Field Template field, so each consumer passes its own `Field` through. */
export interface ListedQuestion {
	id: string;
	type: FieldType;
	label: string;
	options?: readonly string[];
}
