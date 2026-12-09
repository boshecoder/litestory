import type { SerializedState } from '../engine/state';

export interface SaveSlotData {
  version: 1;
  story: string;
  label: string;
  vars: SerializedState;
  savedAt: number;
  preview: string;
}

export class SaveStore {
  constructor(
    private readonly story: string,
    private readonly slotCount = 3,
    private readonly storage: Storage | null = safeStorage(),
  ) {}

  read(slot: number): SaveSlotData | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(this.key(slot));
      if (!raw) return null;
      const data = JSON.parse(raw) as SaveSlotData;
      if (data.version !== 1 || typeof data.label !== 'string') return null;
      return data;
    } catch {
      return null;
    }
  }

  write(slot: number, data: SaveSlotData): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.key(slot), JSON.stringify(data));
    } catch {
      // Ignore quota / private-mode failures; the caller shows the result.
    }
  }

  clear(slot: number): void {
    this.storage?.removeItem(this.key(slot));
  }

  list(): (SaveSlotData | null)[] {
    return Array.from({ length: this.slotCount }, (_, index) =>
      this.read(index + 1),
    );
  }

  private key(slot: number): string {
    return `litestory:save:${this.story}:${slot}`;
  }
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
