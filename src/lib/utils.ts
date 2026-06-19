import { type ClassValue, clsx } from 'clsx';

export function cn(...inputs: ClassValue[]): string {
	return clsx(inputs);
}

export type WithElementRef<T, R extends EventTarget = HTMLElement> = T & {
	ref?: R | null;
};
