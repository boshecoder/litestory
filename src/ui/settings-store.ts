export interface Settings {
  textSpeed: number;
  autoDelay: number;
  textScale: number;
  volume: number;
}

export const DEFAULT_SETTINGS: Settings = {
  textSpeed: 48,
  autoDelay: 2.2,
  textScale: 1,
  volume: 0.8,
};

const LIMITS: Record<keyof Settings, [number, number]> = {
  textSpeed: [5, 200],
  autoDelay: [0.3, 12],
  textScale: [0.7, 1.6],
  volume: [0, 1],
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitize(source: Partial<Settings>): Settings {
  const result = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const raw = source[key];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
    const [min, max] = LIMITS[key];
    result[key] = clamp(raw, min, max);
  }
  return result;
}

export class SettingsStore {
  private settings: Settings;

  constructor(
    private readonly storageKey = 'litestory:settings',
    private readonly storage: Storage | null = safeStorage(),
  ) {
    this.settings = this.load();
  }

  get(): Settings {
    return { ...this.settings };
  }

  update(patch: Partial<Settings>): Settings {
    this.settings = sanitize({ ...this.settings, ...patch });
    this.save();
    return this.get();
  }

  reset(): Settings {
    this.settings = { ...DEFAULT_SETTINGS };
    this.save();
    return this.get();
  }

  private load(): Settings {
    if (!this.storage) return { ...DEFAULT_SETTINGS };
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return sanitize(JSON.parse(raw) as Partial<Settings>);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  private save(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.settings));
    } catch {
      // Storage can be unavailable in private mode; settings stay in memory.
    }
  }
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
