import type { ChoiceOption, SpritePosition } from './ast';

export interface StoryRuntime {
  say(speaker: string | null, text: string): Promise<void>;
  background(asset: string, fade: number): Promise<void>;
  showSprite(
    id: string,
    asset: string,
    at: SpritePosition,
    fade: number,
  ): Promise<void>;
  hideSprite(id: string, fade: number): Promise<void>;
  scene(asset: string | null, fade: number): Promise<void>;
  clearSprites(fade: number): Promise<void>;
  animateSprite(
    id: string,
    effect: 'move' | 'shake' | 'pulse',
    target: SpritePosition | null,
    duration: number,
  ): Promise<void>;
  playVideo(asset: string, loop: boolean, skippable: boolean): Promise<void>;
  choose(options: ChoiceOption[]): Promise<string>;
  wait(seconds: number): Promise<void>;
  audio(action: 'play' | 'stop', asset: string, loop: boolean): void;
  finish(): void | Promise<void>;
}
