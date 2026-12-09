import type { Settings, SettingsStore } from './settings-store';
import { create, createButton } from './dom';
import { Modal, type ModalCallbacks } from './modal';

export interface SettingsPanelOptions {
  store: SettingsStore;
  onChange: (settings: Settings) => void;
}

type NumericKey = keyof Settings;

interface SliderSpec {
  key: NumericKey;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}

const SLIDERS: SliderSpec[] = [
  {
    key: 'textSpeed',
    label: 'Скорость текста',
    min: 10,
    max: 120,
    step: 2,
    format: (value) => `${Math.round(value)} симв/с`,
  },
  {
    key: 'autoDelay',
    label: 'Задержка авто',
    min: 0.5,
    max: 8,
    step: 0.5,
    format: (value) => `${value.toFixed(1)} с`,
  },
  {
    key: 'textScale',
    label: 'Размер текста',
    min: 0.8,
    max: 1.4,
    step: 0.05,
    format: (value) => `${Math.round(value * 100)}%`,
  },
  {
    key: 'volume',
    label: 'Громкость',
    min: 0,
    max: 1,
    step: 0.05,
    format: (value) => `${Math.round(value * 100)}%`,
  },
];

export class SettingsPanel extends Modal {
  constructor(
    container: HTMLElement,
    private readonly options: SettingsPanelOptions,
    callbacks: ModalCallbacks,
  ) {
    super(container, 'ls-modal--settings', callbacks);
  }

  protected render(): void {
    this.element.replaceChildren();
    const card = this.buildCard('Настройки', 'Сохраняются на устройстве');

    const settings = this.options.store.get();
    const list = create('div', 'ls-settings');

    for (const spec of SLIDERS) {
      const field = create('label', 'ls-field');

      const head = create('div', 'ls-field__head');
      head.appendChild(create('span', 'ls-field__label', spec.label));
      const valueLabel = create('span', 'ls-field__value', spec.format(settings[spec.key]));
      head.appendChild(valueLabel);
      field.appendChild(head);

      const input = create('input', 'ls-range');
      input.type = 'range';
      input.min = String(spec.min);
      input.max = String(spec.max);
      input.step = String(spec.step);
      input.value = String(settings[spec.key]);
      input.addEventListener('input', () => {
        const value = Number(input.value);
        valueLabel.textContent = spec.format(value);
        const next = this.options.store.update({ [spec.key]: value });
        this.options.onChange(next);
      });
      field.appendChild(input);

      list.appendChild(field);
    }

    card.appendChild(list);

    const footer = create('div', 'ls-panel__footer');
    footer.appendChild(
      createButton('Сбросить', 'ls-button ls-button--ghost', () => {
        const next = this.options.store.reset();
        this.options.onChange(next);
        this.refresh();
      }),
    );
    footer.appendChild(
      createButton('Готово', 'ls-button ls-button--primary', () =>
        this.close(),
      ),
    );
    card.appendChild(footer);

    this.element.appendChild(card);
  }
}
