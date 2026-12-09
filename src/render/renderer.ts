import type { ChoiceOption, SpritePosition } from '../engine/ast';
import type { StoryRuntime } from '../engine/runtime';
import { AudioManager } from '../platform/audio';
import { AssetStore } from './assets';
import { DEFAULT_THEME, type Theme } from './theme';

export interface RendererPreferences {
  textSpeed: number;
  autoDelay: number;
  textScale: number;
  volume: number;
}

export const DEFAULT_PREFERENCES: RendererPreferences = {
  textSpeed: 48,
  autoDelay: 2200,
  textScale: 1,
  volume: 0.8,
};

export interface HistoryEntry {
  speaker: string | null;
  text: string;
}

export interface RendererModes {
  skipping: boolean;
  autoAdvance: boolean;
}

interface Fade {
  from: number;
  to: number;
  start: number;
  dur: number;
}

type AnimationKind = 'move' | 'shake' | 'pulse';

interface SpriteAnimation {
  kind: AnimationKind;
  from: number;
  to: number;
  start: number;
  dur: number;
}

interface SceneSprite {
  image: HTMLImageElement;
  position: SpritePosition;
  anchor: number;
  fade: Fade;
  animation: SpriteAnimation | null;
}

interface Background {
  image: HTMLImageElement;
  fade: Fade;
}

interface Dialogue {
  speaker: string | null;
  text: string;
}

const MAX_HISTORY = 300;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fadeAlpha(fade: Fade, now: number): number {
  if (fade.dur <= 0) return fade.to;
  const t = Math.min(1, Math.max(0, (now - fade.start) / fade.dur));
  return fade.from + (fade.to - fade.from) * t;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function anchorFor(position: SpritePosition): number {
  if (position === 'left') return 0.22;
  if (position === 'right') return 0.78;
  return 0.5;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (paragraph === '') {
      lines.push('');
      continue;
    }
    const words = paragraph.split(' ');
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

export class CanvasRenderer implements StoryRuntime {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly audioManager: AudioManager;
  private readonly resizeObserver: ResizeObserver;

  private width = 0;
  private height = 0;
  private dpr = 1;

  private bgScene: Background | null = null;
  private readonly sprites = new Map<string, SceneSprite>();

  private dialogue: Dialogue | null = null;
  private revealStart = 0;
  private revealDone = false;
  private sayResolve: (() => void) | null = null;

  private choiceActive = false;
  private choiceBox: HTMLDivElement | null = null;
  private choiceKeyHandler: ((event: KeyboardEvent) => void) | null = null;
  private choiceFinish: ((label: string) => void) | null = null;

  private finished = false;
  private paused = false;
  private skipping = false;
  private autoAdvance = false;
  private skipSince = 0;
  private autoSince = 0;

  private preferences: RendererPreferences = { ...DEFAULT_PREFERENCES };
  private readonly history: HistoryEntry[] = [];

  private currentVideo: HTMLVideoElement | null = null;
  private videoCleanup: (() => void) | null = null;

  private frameHandle = 0;

  onModeChange: ((modes: RendererModes) => void) | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly overlay: HTMLElement,
    private readonly assets: AssetStore,
    private readonly theme: Theme = DEFAULT_THEME,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is not available');
    this.ctx = ctx;
    this.audioManager = new AudioManager(
      (name) => this.assets.resolve(name),
      (message) => console.warn(`[LiteStory] ${message}`),
    );

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.resize();

    canvas.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.onAdvance();
    });
    window.addEventListener('keydown', (event) => this.onKeyDown(event));

    const unlockAudio = () => this.audioManager.resume();
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    this.frameHandle = requestAnimationFrame(this.frame);
  }

  setPreferences(patch: Partial<RendererPreferences>): void {
    const next = { ...this.preferences, ...patch };
    this.preferences = {
      textSpeed: clamp(next.textSpeed, 5, 200),
      autoDelay: clamp(next.autoDelay, 200, 12000),
      textScale: clamp(next.textScale, 0.7, 1.6),
      volume: clamp(next.volume, 0, 1),
    };
    this.audioManager.setVolume(this.preferences.volume);
    if (this.currentVideo) this.currentVideo.volume = this.preferences.volume;
  }

  getPreferences(): RendererPreferences {
    return { ...this.preferences };
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.skipSince = 0;
    this.autoSince = 0;
  }

  getModes(): RendererModes {
    return { skipping: this.skipping, autoAdvance: this.autoAdvance };
  }

  setSkipping(value: boolean): void {
    this.skipping = value;
    if (value) this.autoAdvance = false;
    this.skipSince = 0;
    this.autoSince = 0;
    this.emitModes();
  }

  setAuto(value: boolean): void {
    this.autoAdvance = value;
    if (value) this.skipping = false;
    this.skipSince = 0;
    this.autoSince = 0;
    this.emitModes();
  }

  toggleSkipping(): void {
    this.setSkipping(!this.skipping);
  }

  toggleAuto(): void {
    this.setAuto(!this.autoAdvance);
  }

  getHistory(): HistoryEntry[] {
    return this.history.map((entry) => ({ ...entry }));
  }

  getPreview(): string {
    const last = this.history[this.history.length - 1];
    return last ? last.text : '';
  }

  async say(speaker: string | null, text: string): Promise<void> {
    this.dialogue = { speaker, text };
    this.revealStart = performance.now();
    this.revealDone = text.length === 0;
    this.skipSince = 0;
    this.autoSince = 0;

    this.history.push({ speaker, text });
    if (this.history.length > MAX_HISTORY) this.history.shift();

    await new Promise<void>((resolve) => {
      this.sayResolve = resolve;
    });
  }

  async background(asset: string, fadeSeconds: number): Promise<void> {
    const image = await this.assets.image(asset);
    const from = this.bgScene
      ? fadeAlpha(this.bgScene.fade, performance.now())
      : 0;
    this.bgScene = {
      image,
      fade: { from, to: 1, start: performance.now(), dur: fadeSeconds * 1000 },
    };
    await delay(fadeSeconds * 1000);
  }

  async showSprite(
    id: string,
    asset: string,
    at: SpritePosition,
    fadeSeconds: number,
  ): Promise<void> {
    const image = await this.assets.image(asset);
    const existing = this.sprites.get(id);
    const from = existing ? fadeAlpha(existing.fade, performance.now()) : 0;
    this.sprites.set(id, {
      image,
      position: at,
      anchor: anchorFor(at),
      fade: { from, to: 1, start: performance.now(), dur: fadeSeconds * 1000 },
      animation: null,
    });
    await delay(fadeSeconds * 1000);
  }

  async hideSprite(id: string, fadeSeconds: number): Promise<void> {
    const sprite = this.sprites.get(id);
    if (!sprite) return;
    const from = fadeAlpha(sprite.fade, performance.now());
    sprite.fade = { from, to: 0, start: performance.now(), dur: fadeSeconds * 1000 };
    await delay(fadeSeconds * 1000);
    if ((this.sprites.get(id)?.fade.to ?? 1) === 0) this.sprites.delete(id);
  }

  async scene(asset: string | null, fadeSeconds: number): Promise<void> {
    const tasks: Promise<void>[] = [];
    if (asset) tasks.push(this.background(asset, fadeSeconds));
    else this.bgScene = null;

    for (const id of [...this.sprites.keys()]) {
      tasks.push(this.hideSprite(id, fadeSeconds));
    }
    await Promise.all(tasks);
  }

  async clearSprites(fadeSeconds: number): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const id of [...this.sprites.keys()]) {
      tasks.push(this.hideSprite(id, fadeSeconds));
    }
    await Promise.all(tasks);
  }

  async animateSprite(
    id: string,
    effect: 'move' | 'shake' | 'pulse',
    target: SpritePosition | null,
    durationSeconds: number,
  ): Promise<void> {
    const sprite = this.sprites.get(id);
    if (!sprite) return;

    const start = performance.now();
    const dur = Math.max(0, durationSeconds) * 1000;

    if (effect === 'move' && target) {
      sprite.position = target;
      sprite.animation = {
        kind: 'move',
        from: sprite.anchor,
        to: anchorFor(target),
        start,
        dur,
      };
    } else if (effect === 'shake' || effect === 'pulse') {
      sprite.animation = { kind: effect, from: 0, to: 0, start, dur };
    }

    await delay(dur);
  }

  async playVideo(
    asset: string,
    loop: boolean,
    skippable: boolean,
  ): Promise<void> {
    this.videoCleanup?.();
    const url = this.assets.resolve(asset);

    await new Promise<void>((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'ls-video';

      const video = document.createElement('video');
      video.className = 'ls-video__player';
      video.src = url;
      video.playsInline = true;
      video.loop = loop;
      video.autoplay = true;
      video.volume = this.preferences.volume;
      wrap.appendChild(video);

      if (skippable) {
        const hint = document.createElement('div');
        hint.className = 'ls-video__hint';
        hint.textContent = 'Нажмите, чтобы пропустить';
        wrap.appendChild(hint);
      }

      this.overlay.appendChild(wrap);
      this.currentVideo = video;

      let done = false;
      const cleanup = () => {
        if (done) return;
        done = true;
        video.pause();
        wrap.remove();
        if (this.currentVideo === video) this.currentVideo = null;
        this.videoCleanup = null;
        resolve();
      };
      this.videoCleanup = cleanup;

      video.addEventListener('ended', cleanup, { once: true });
      video.addEventListener(
        'error',
        () => {
          console.warn(`[LiteStory] video "${asset}" failed to load`);
          cleanup();
        },
        { once: true },
      );

      if (skippable) {
        wrap.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          event.stopPropagation();
          cleanup();
        });
      }

      const startPlayback = () => {
        void video.play().catch(() => {
          video.muted = true;
          void video.play().catch(() => cleanup());
        });
      };
      startPlayback();
    });
  }

  choose(options: ChoiceOption[]): Promise<string> {
    this.skipping = false;
    this.autoAdvance = false;
    this.emitModes();

    return new Promise<string>((resolve) => {
      this.choiceActive = true;

      const box = document.createElement('div');
      box.className = 'ls-choices';

      const finish = (label: string) => {
        this.choiceActive = false;
        this.choiceFinish = null;
        this.choiceBox?.remove();
        this.choiceBox = null;
        if (this.choiceKeyHandler) {
          window.removeEventListener('keydown', this.choiceKeyHandler);
          this.choiceKeyHandler = null;
        }
        resolve(label);
      };

      this.choiceFinish = finish;

      options.forEach((option, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ls-choice';
        button.textContent = `${index + 1}. ${option.text}`;
        button.addEventListener('pointerdown', (event) => event.stopPropagation());
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          finish(option.label);
        });
        box.appendChild(button);
      });

      this.overlay.appendChild(box);
      this.choiceBox = box;

      const onKey = (event: KeyboardEvent) => {
        const index = Number(event.key) - 1;
        if (Number.isInteger(index) && index >= 0 && index < options.length) {
          event.preventDefault();
          finish((options[index] as ChoiceOption).label);
        }
      };
      this.choiceKeyHandler = onKey;
      window.addEventListener('keydown', onKey);
    });
  }

  async wait(seconds: number): Promise<void> {
    if (seconds > 0) await delay(seconds * 1000);
  }

  audio(action: 'play' | 'stop', asset: string, loop: boolean): void {
    if (action === 'play') this.audioManager.play(asset, loop);
    else this.audioManager.stop(asset);
  }

  finish(): void {
    this.finished = true;
    this.skipping = false;
    this.autoAdvance = false;
    this.emitModes();
  }

  reset(): void {
    const resolve = this.sayResolve;
    this.sayResolve = null;
    resolve?.();

    this.choiceFinish?.('');
    this.choiceBox?.remove();
    this.choiceBox = null;
    this.choiceActive = false;
    if (this.choiceKeyHandler) {
      window.removeEventListener('keydown', this.choiceKeyHandler);
      this.choiceKeyHandler = null;
    }

    this.videoCleanup?.();

    this.bgScene = null;
    this.sprites.clear();
    this.dialogue = null;
    this.revealDone = false;
    this.finished = false;
    this.paused = false;
    this.skipping = false;
    this.autoAdvance = false;
    this.skipSince = 0;
    this.autoSince = 0;
    this.history.length = 0;
    this.audioManager.stopAll();
    this.emitModes();
  }

  private emitModes(): void {
    this.onModeChange?.(this.getModes());
  }

  private releaseSay(): void {
    const resolve = this.sayResolve;
    this.sayResolve = null;
    resolve?.();
  }

  private onAdvance(): void {
    if (this.finished || this.choiceActive || this.paused) return;
    if (!this.dialogue || !this.sayResolve) return;

    if (!this.revealDone) {
      this.revealDone = true;
      this.skipSince = 0;
      this.autoSince = 0;
      return;
    }
    this.releaseSay();
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.key === ' ' || event.key === 'Enter' || event.key === 'ArrowRight') {
      if (!this.choiceActive) {
        event.preventDefault();
        this.onAdvance();
      }
    }
  }

  private resize(): void {
    const parent = this.canvas.parentElement ?? this.canvas;
    const width = parent.clientWidth || window.innerWidth;
    const height = parent.clientHeight || window.innerHeight;
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2);

    this.width = width;
    this.height = height;
    this.dpr = dpr;

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private readonly frame = (now: number): void => {
    this.render(now);
    this.updateAdvance(now);
    this.frameHandle = requestAnimationFrame(this.frame);
  };

  private updateAdvance(now: number): void {
    const waiting =
      !this.paused &&
      !this.choiceActive &&
      !this.finished &&
      this.sayResolve !== null &&
      this.revealDone &&
      this.dialogue !== null;

    if (!waiting) {
      this.skipSince = 0;
      this.autoSince = 0;
      return;
    }

    if (this.skipping) {
      this.autoSince = 0;
      if (this.skipSince === 0) {
        this.skipSince = now;
        return;
      }
      if (now - this.skipSince >= 80) {
        this.skipSince = 0;
        this.releaseSay();
      }
      return;
    }

    this.skipSince = 0;
    if (!this.autoAdvance) {
      this.autoSince = 0;
      return;
    }
    if (this.autoSince === 0) {
      this.autoSince = now;
      return;
    }
    if (now - this.autoSince >= this.preferences.autoDelay) {
      this.autoSince = 0;
      this.releaseSay();
    }
  }

  private render(now: number): void {
    const { ctx, width, height, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    this.drawBackground(now);
    this.drawSprites(now);
    this.drawDialogue(now);

    if (this.finished) this.drawEnding();
  }

  private drawBackground(now: number): void {
    const { ctx, width, height } = this;
    if (!this.bgScene) {
      const gradient = ctx.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, this.theme.backgroundTop);
      gradient.addColorStop(1, this.theme.backgroundBottom);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      return;
    }

    const { image, fade } = this.bgScene;
    const alpha = fadeAlpha(fade, now);
    const scale = Math.max(width / image.width, height / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;

    ctx.globalAlpha = alpha;
    ctx.drawImage(
      image,
      (width - drawWidth) / 2,
      (height - drawHeight) / 2,
      drawWidth,
      drawHeight,
    );
    ctx.globalAlpha = 1;
  }

  private drawSprites(now: number): void {
    const { ctx, width, height } = this;
    for (const sprite of this.sprites.values()) {
      const alpha = fadeAlpha(sprite.fade, now);
      if (alpha <= 0.001) continue;

      let anchor = sprite.anchor;
      let offsetX = 0;
      let scaleFactor = 1;

      const animation = sprite.animation;
      if (animation) {
        const t =
          animation.dur <= 0
            ? 1
            : clamp((now - animation.start) / animation.dur, 0, 1);

        if (animation.kind === 'move') {
          anchor = animation.from + (animation.to - animation.from) * easeInOut(t);
          sprite.anchor = anchor;
          if (t >= 1) {
            sprite.anchor = animation.to;
            sprite.animation = null;
          }
        } else if (animation.kind === 'shake') {
          offsetX = Math.sin(t * Math.PI * 8) * 18 * (1 - t);
          if (t >= 1) sprite.animation = null;
        } else {
          scaleFactor = 1 + Math.sin(t * Math.PI * 4) * 0.06 * (1 - t);
          if (t >= 1) sprite.animation = null;
        }
      }

      const targetHeight = height * 0.74;
      const baseScale = targetHeight / sprite.image.height;
      const drawWidth = sprite.image.width * baseScale * scaleFactor;
      const drawHeight = sprite.image.height * baseScale * scaleFactor;
      const centerX = width * anchor + offsetX;

      ctx.globalAlpha = alpha;
      ctx.drawImage(
        sprite.image,
        centerX - drawWidth / 2,
        height - drawHeight,
        drawWidth,
        drawHeight,
      );
      ctx.globalAlpha = 1;
    }
  }

  private drawDialogue(now: number): void {
    const dialogue = this.dialogue;
    if (!dialogue) return;

    const { ctx, width, height, theme } = this;
    const pad = Math.max(16, width * 0.03);
    const boxWidth = width - pad * 2;
    const boxHeight = Math.min(height * 0.32, 250);
    const boxX = pad;
    const boxY = height - boxHeight - pad;

    const fontSize = clamp(height * 0.032, 16, 28) * this.preferences.textScale;
    const lineHeight = fontSize * 1.5;
    const innerPad = Math.max(16, width * 0.022);

    this.roundRect(boxX, boxY, boxWidth, boxHeight, 18);
    ctx.fillStyle = theme.panelColor;
    ctx.fill();
    ctx.strokeStyle = theme.panelStroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    let textTop = boxY + innerPad + fontSize;

    if (dialogue.speaker) {
      ctx.font = `600 ${fontSize * 0.86}px ${theme.fontFamily}`;
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = theme.speakerColor;
      ctx.fillText(dialogue.speaker, boxX + innerPad, boxY + innerPad + fontSize * 0.72);
      textTop = boxY + innerPad + fontSize * 2.15;
    }

    let visible = dialogue.text.length;
    if (this.skipping) {
      this.revealDone = true;
    } else if (!this.revealDone) {
      const elapsed = (now - this.revealStart) / 1000;
      visible = Math.min(
        dialogue.text.length,
        Math.floor(elapsed * this.preferences.textSpeed),
      );
      if (visible >= dialogue.text.length) this.revealDone = true;
    }

    const revealed = this.skipping
      ? dialogue.text
      : dialogue.text.slice(0, visible);
    ctx.font = `${fontSize}px ${theme.fontFamily}`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = theme.textColor;

    const maxTextWidth = boxWidth - innerPad * 2;
    const lines = wrapLines(ctx, revealed, maxTextWidth);
    const maxLines = Math.max(
      1,
      Math.floor((boxY + boxHeight - innerPad - textTop) / lineHeight) + 1,
    );

    ctx.save();
    ctx.beginPath();
    ctx.rect(boxX, boxY, boxWidth, boxHeight);
    ctx.clip();
    lines.slice(0, maxLines).forEach((line, index) => {
      ctx.fillText(line, boxX + innerPad, textTop + index * lineHeight);
    });
    ctx.restore();

    if (this.revealDone && dialogue.text.length > 0 && !this.choiceActive) {
      const bob = Math.sin(now / 420) * 3;
      const cx = boxX + boxWidth - innerPad;
      const cy = boxY + boxHeight - innerPad * 0.6 + bob;
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 8);
      ctx.lineTo(cx + 8, cy - 8);
      ctx.lineTo(cx, cy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  private drawEnding(): void {
    const { ctx, width, height, theme } = this;
    ctx.fillStyle = 'rgba(3, 4, 8, 0.72)';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = theme.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${clamp(height * 0.07, 32, 72)}px ${theme.fontFamily}`;
    ctx.fillText('Конец', width / 2, height * 0.44);

    ctx.fillStyle = theme.accent;
    ctx.font = `${clamp(height * 0.022, 12, 18)}px ${theme.fontFamily}`;
    ctx.fillText('Спасибо за игру', width / 2, height * 0.53);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  private roundRect(
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
  ): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }
}
