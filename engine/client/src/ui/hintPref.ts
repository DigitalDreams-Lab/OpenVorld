import { useSyncExternalStore } from 'react';

// The walking hint at the bottom of the map: the founder can hide it. The choice is kept in this browser.
const KEY = 'openvorld.hideHint';
const listeners = new Set<() => void>();
const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
let hidden = read();

export function setHintHidden(value: boolean) {
  hidden = value;
  try { localStorage.setItem(KEY, value ? '1' : '0'); } catch { /* private window: the choice lasts until reload */ }
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useHintHidden = () => useSyncExternalStore(subscribe, () => hidden);
