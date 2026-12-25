import { checkboxFieldId } from '#lib/components/molecules/CheckboxGroup.types.js';
import { radioFieldId } from '#lib/components/molecules/RadioGroup.types.js';
import type { Field as ClientField } from '#lib/clientFieldTemplate.js';
import type { Field as PlanField } from '#lib/planTemplate.js';

export type AskedField = ClientField | PlanField;

/**
 * Where an error about this question lands: its own control, or the first of
 * its options.
 */
export function clientFieldTargetId(idPrefix: string, field: AskedField): string {
	const own = `${idPrefix}-${field.id}`;
	const first = field.options?.[0];
	if (first === undefined) return own;
	if (field.type === 'multi_select') return checkboxFieldId(own, first);
	return field.type === 'single_select' ? radioFieldId(own, first) : own;
}
