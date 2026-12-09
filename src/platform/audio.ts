export type AssetResolver = (name: string) => string;

export class AudioManager {
  private readonly tracks = new Map<string, HTMLAudioElement>();
  private readonly wanted = new Set<string>();
  private volume = 1;

  constructor(
    private readonly resolve: AssetResolver,
    private readonly warn: (message: string) => void = () => {},
  ) {}

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    for (const audio of this.tracks.values()) audio.volume = this.volume;
  }

  play(name: string, loop: boolean): void {
    try {
      let audio = this.tracks.get(name);
      if (!audio) {
        audio = new Audio();
        audio.preload = 'auto';
        audio.src = this.resolve(name);
        audio.volume = this.volume;
        this.tracks.set(name, audio);
      }
      audio.loop = loop;
      audio.volume = this.volume;
      audio.currentTime = 0;
      this.wanted.add(name);
      void audio.play().catch((error: unknown) => {
        this.warn(`audio "${name}" could not play yet: ${String(error)}`);
      });
    } catch (error) {
      this.warn(`audio "${name}" failed: ${String(error)}`);
    }
  }

  resume(): void {
    for (const [name, audio] of this.tracks) {
      if (!this.wanted.has(name) || !audio.paused) continue;
      void audio.play().catch(() => {});
    }
  }

  stop(name: string): void {
    this.wanted.delete(name);
    const audio = this.tracks.get(name);
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
  }

  stopAll(): void {
    this.wanted.clear();
    for (const audio of this.tracks.values()) {
      audio.pause();
      audio.currentTime = 0;
    }
  }
}
