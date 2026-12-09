import type { Theme } from './theme';

export interface Manifest {
  title?: string;
  start?: string;
  script?: string;
  scripts?: string[];
  assets: Record<string, string>;
  ui?: Partial<Theme>;
  lua?: string[];
}

export class AssetStore {
  private readonly images = new Map<string, Promise<HTMLImageElement>>();

  constructor(
    private readonly baseUrl: string,
    private readonly manifest: Manifest,
  ) {}

  resolve(name: string): string {
    const relative = this.manifest.assets[name];
    if (!relative) throw new Error(`asset "${name}" is not declared in manifest`);
    return new URL(relative, this.baseUrl).href;
  }

  image(name: string): Promise<HTMLImageElement> {
    const cached = this.images.get(name);
    if (cached) return cached;

    const promise = new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`failed to load image asset "${name}"`));
      image.src = this.resolve(name);
    });
    this.images.set(name, promise);
    return promise;
  }
}
