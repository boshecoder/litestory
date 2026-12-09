type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
};

export function markTouchDevice(root: HTMLElement = document.body): boolean {
  if (typeof window === 'undefined') return false;
  const touch =
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window;
  if (touch) root.classList.add('ls-touch');
  return touch;
}

export async function requestLandscape(): Promise<boolean> {
  try {
    const orientation = (screen as { orientation?: LockableOrientation })
      .orientation;
    if (!orientation?.lock) return false;
    await orientation.lock('landscape');
    return true;
  } catch {
    return false;
  }
}

export async function toggleFullscreen(): Promise<boolean> {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      await requestLandscape();
      return true;
    }
    await document.exitFullscreen();
    return false;
  } catch {
    return document.fullscreenElement !== null;
  }
}
