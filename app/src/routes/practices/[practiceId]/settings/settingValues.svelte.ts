import { getContext, setContext } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { SettingKey, SettingValue } from '#lib/settingsSummary.js';

/**
 * What the overview last read for each setting. It outlives the overview
 * while a setting is open, so coming back draws the old values at once and
 * each new one as it lands.
 */
type SettingValues = SvelteMap<SettingKey, SettingValue | 'unavailable'>;

const VALUES = Symbol('setting-values');

export function provideSettingValues(): void {
	setContext<SettingValues>(VALUES, new SvelteMap());
}

export function settingValues(): SettingValues {
	return getContext<SettingValues>(VALUES);
}
