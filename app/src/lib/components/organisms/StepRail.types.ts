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
