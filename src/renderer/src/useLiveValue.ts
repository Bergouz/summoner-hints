import { useEffect, useState } from 'react';

// Reads a value the main process owns: asks once, then follows every pushed update.
// Null until the first answer arrives.
export function useLiveValue<T>(
	get: () => Promise<T>,
	subscribe: (listener: (value: T) => void) => () => void
): T | null {
	const [value, setValue] = useState<T | null>(null);

	useEffect(() => {
		let pushed = false;
		const unsubscribe = subscribe((next) => {
			pushed = true;
			setValue(next);
		});

		// Covers changes that happened before this window subscribed.
		void get().then((initial) => {
			if (!pushed) {
				setValue(initial);
			}
		});

		return unsubscribe;
	}, [get, subscribe]);

	return value;
}
