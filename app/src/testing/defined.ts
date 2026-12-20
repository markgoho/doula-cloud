export function defined<T>(value: T, what = 'value'): NonNullable<T> {
	if (value === undefined || value === null) {
		throw new Error(`expected ${what} to be defined`);
	}
	return value;
}
