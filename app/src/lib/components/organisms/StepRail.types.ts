export interface JourneyStep {
	label: string;
	href: string;
	status: 'completed' | 'current' | 'todo';
	/*
	 * The questions inside this step. Shown when the step is expanded,
	 * which is the whole reason the rail is a rail and not a progress
	 * bar: #432 wanted the journey legible at a glance on the summary
	 * page, and a step title alone does not say what was answered
	 * under it.
	 */
	questions?: { label: string; href: string }[];
}

export interface Properties {
	/**
	 * Names the landmark, and captions the summary the reader opens.
	 */
	journey: string;
	steps: JourneyStep[];
	/**
	 * Which steps show their questions once the list is opened.
	 * `current` is a question page, where the reader is inside one step;
	 * `completed` is the summary page, where there is no current step and
	 * the whole answered journey is the point. A closed pair rather than
	 * a boolean, because these are two behaviors and not one thing
	 * switched off.
	 *
	 * There is no `open` prop: the list starts closed on every page
	 * (#2005). The summary page used to start it open, and with the rail
	 * in the column that put a list of five to nine steps, each saying
	 * "Completed", between Back and the title, above the answers that
	 * already show the whole journey.
	 */
	expand?: 'current' | 'completed';
}
