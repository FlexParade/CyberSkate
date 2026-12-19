/** Tiny UI <-> game bridge for rider / gear selection (no React import, no THREE). */
import type { GearClass } from "./roster";
import type { LoadoutState } from "./loadout";

export type LoadoutRequest = { riderId?: string; gearClass?: GearClass };
type Handler = (req: LoadoutRequest) => void;
let handler: Handler | null = null;
let current: LoadoutState | null = null;
const listeners = new Set<(s: LoadoutState) => void>();

export const loadoutStore = {
  /** UI: ask the running game to switch rider and/or gear. */
  request(req: LoadoutRequest) {
    handler?.(req);
  },
  /** boot.ts: install the handler that performs requests. */
  bind(h: Handler | null) {
    handler = h;
  },
  publish(s: LoadoutState) {
    current = s;
    for (const fn of listeners) fn(s);
  },
  subscribe(fn: (s: LoadoutState) => void) {
    listeners.add(fn);
    if (current) fn(current);
    return () => {
      listeners.delete(fn);
    };
  },
  get state() {
    return current;
  },
};
