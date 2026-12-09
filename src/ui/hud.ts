import type { RendererModes } from '../render/renderer';
import { create, createButton } from './dom';

export interface HudActions {
  onMenu: () => void;
  onSave: () => void;
  onLoad: () => void;
  onSkip: () => void;
  onAuto: () => void;
  onLog: () => void;
  onSettings: () => void;
  onFullscreen: () => void;
}

export class Hud {
  private readonly root: HTMLDivElement;
  private readonly skipButton: HTMLButtonElement;
  private readonly autoButton: HTMLButtonElement;

  constructor(container: HTMLElement, actions: HudActions) {
    this.root = create('div', 'ls-hud');
    this.root.setAttribute('role', 'toolbar');

    const add = (label: string, action: () => void): HTMLButtonElement => {
      const button = createButton(label, 'ls-hud__button', action);
      this.root.appendChild(button);
      return button;
    };

    add('Меню', actions.onMenu);
    add('Сохранить', actions.onSave);
    add('Загрузить', actions.onLoad);
    this.skipButton = add('Пропуск', actions.onSkip);
    this.autoButton = add('Авто', actions.onAuto);
    add('Журнал', actions.onLog);
    add('Настройки', actions.onSettings);
    add('Экран', actions.onFullscreen);

    container.appendChild(this.root);
  }

  setModes(modes: RendererModes): void {
    this.setPressed(this.skipButton, modes.skipping);
    this.setPressed(this.autoButton, modes.autoAdvance);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  private setPressed(button: HTMLButtonElement, pressed: boolean): void {
    button.classList.toggle('is-active', pressed);
    button.setAttribute('aria-pressed', String(pressed));
  }
}
