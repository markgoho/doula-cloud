import type { FormError } from '#lib/formSubmission.svelte.js';
import { instantFromWall } from '#lib/zonedTime.js';

export const ENTER_DAY = 'Enter the day of the Visit';
export const ENTER_TIME = 'Enter the time of the Visit';

/**
 * What is missing from a Visit's day and time, in the order they are asked.
 */
export function whenErrors(day: string, time: string, ids: { day: string; time: string }): FormError[] {
	return [...(day ? [] : [{ message: ENTER_DAY, targetId: ids.day }]), ...(time ? [] : [{ message: ENTER_TIME, targetId: ids.time }])];
}

/**
 * What is wrong with a day and a time that may both be left out: one without
 * the other is, both empty is not.
 */
export function optionalWhenErrors(day: string, time: string, ids: { day: string; time: string }): FormError[] {
	return day || time ? whenErrors(day, time, ids) : [];
}

/**
 * The instant a day and a time name on the Practice's wall clock (ADR-0036).
 */
export function instantOn(day: string, time: string, timeZone: string): string {
	return instantFromWall(`${day}T${time}`, timeZone).toISOString();
}
