/**
 * The id a group's own option carries (`id="{name}-{option.value}"`
 * below) -- exported so a caller building a `FormError`'s `targetId`
 * for this group's first option constructs the same string this
 * component does, as `radioFieldId` is for `RadioGroup`.
 */
export function checkboxFieldId(name: string, value: string): string {
	return `${name}-${value}`;
}
