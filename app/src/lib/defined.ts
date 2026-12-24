/**
 * `value` where the caller knows it is there and its type does not say so;
 * throws where it is not.
 */
export function defined<T>(value: T, what = 'value'): NonNullable<T> {
	if (value === undefined || value === null) {
		throw new Error(`expected ${what} to be defined`);
	}
	return value;
}
