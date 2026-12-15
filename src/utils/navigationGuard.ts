// Global double-tap and duplicate-navigation guard for sluggish Android frames

const DEFAULT_NAV_COOLDOWN_MS = 750;
const DEFAULT_TAP_COOLDOWN_MS = 320;

let lastNavigationAt = 0;
let lastGlobalTapAt = 0;

/**
 * Prevents accidental rapid duplicate actions (e.g. double-tapping a sluggish row).
 */
export function canRunTap(cooldownMs: number = DEFAULT_TAP_COOLDOWN_MS, now: number = Date.now()): boolean {
  if (now >= lastGlobalTapAt && now - lastGlobalTapAt < cooldownMs) {
    return false;
  }
  lastGlobalTapAt = now;
  return true;
}

/**
 * Prevents Expo Router from pushing duplicate screens when a user taps twice during UI lag.
 */
export function canNavigate(cooldownMs: number = DEFAULT_NAV_COOLDOWN_MS, now: number = Date.now()): boolean {
  if (now >= lastNavigationAt && now - lastNavigationAt < cooldownMs) {
    return false;
  }
  lastNavigationAt = now;
  return true;
}

export function safeRouterPush(
  routerObj: { push: (target: any) => void },
  target: any,
  cooldownMs: number = DEFAULT_NAV_COOLDOWN_MS
): boolean {
  if (!canNavigate(cooldownMs)) {
    return false;
  }
  routerObj.push(target);
  return true;
}

export function safeRouterReplace(
  routerObj: { replace: (target: any) => void },
  target: any,
  cooldownMs: number = DEFAULT_NAV_COOLDOWN_MS
): boolean {
  if (!canNavigate(cooldownMs)) {
    return false;
  }
  routerObj.replace(target);
  return true;
}

export function resetTapGuardsForTests(): void {
  lastNavigationAt = 0;
  lastGlobalTapAt = 0;
}
