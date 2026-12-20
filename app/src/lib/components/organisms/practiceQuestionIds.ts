/** The ids of the page's controls, so an error summary's link reaches
 * the one it names. */
export function practiceQuestionIds(name: string) {
	return {
		label: `${name}-label`,
		type: `${name}-type`,
		options: `${name}-options`,
		position: `${name}-position`
	};
}
