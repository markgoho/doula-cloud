import type { FieldType } from '#lib/planTemplate.js';

export interface Properties {
	/**
	The stem of every control's id (`practiceQuestionIds`).
	*/
	name: string;
	type: FieldType | undefined;
	label: string;
	/**
	The answers box's text, one answer on each line.
	*/
	optionsText: string;
	/**
	Its place, from 1; absent for a question not yet saved.
	*/
	position?: number;
	/**
	How many places there are to choose from.
	*/
	positionCount?: number;
	/**
	A saved Client field keeps its kind of answer.
	*/
	isKindLocked?: boolean;
	/**
	The refusal against each control, by its id.
	*/
	errorFor?: (id: string) => string | undefined;
	onLabelInput: (label: string) => void;
	onTypeChange: (type: FieldType) => void;
	onOptionsInput: (text: string) => void;
	onPositionChange?: (position: number) => void;
}
