import type { SaveSlotData } from './save-store';
import { create, createButton } from './dom';
import { Modal, type ModalCallbacks } from './modal';

export interface MenuActions {
  storyTitle: string;
  getSlots: () => (SaveSlotData | null)[];
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onOpenLog: () => void;
  onSave: (slot: number) => void;
  onLoad: (slot: number) => void;
}

function formatDate(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString('ru-RU', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return new Date(timestamp).toISOString();
  }
}

function truncate(text: string, max = 90): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

export class MenuPanel extends Modal {
  constructor(
    container: HTMLElement,
    private readonly actions: MenuActions,
    callbacks: ModalCallbacks,
  ) {
    super(container, 'ls-modal--menu', callbacks);
  }

  protected render(): void {
    this.element.replaceChildren();
    const card = this.buildCard('Меню', this.actions.storyTitle);

    const actions = create('div', 'ls-menu-actions');
    actions.appendChild(
      createButton('Продолжить', 'ls-button ls-button--primary', () =>
        this.actions.onResume(),
      ),
    );
    actions.appendChild(
      createButton('Настройки', 'ls-button', () => this.actions.onOpenSettings()),
    );
    actions.appendChild(
      createButton('Журнал', 'ls-button', () => this.actions.onOpenLog()),
    );
    actions.appendChild(
      createButton('Начать заново', 'ls-button ls-button--ghost', () =>
        this.actions.onRestart(),
      ),
    );
    card.appendChild(actions);

    const heading = create('h3', 'ls-section-title', 'Сохранения');
    card.appendChild(heading);

    const slots = create('div', 'ls-slots');
    const data = this.actions.getSlots();
    data.forEach((slotData, index) => {
      const slot = index + 1;
      const row = create('div', 'ls-slot');

      const info = create('div', 'ls-slot__info');
      info.appendChild(create('strong', 'ls-slot__title', `Слот ${slot}`));
      info.appendChild(
        create(
          'span',
          'ls-slot__meta',
          slotData
            ? `${formatDate(slotData.savedAt)} · ${slotData.label}`
            : 'Пусто',
        ),
      );
      if (slotData) {
        info.appendChild(
          create('p', 'ls-slot__preview', truncate(slotData.preview)),
        );
      }
      row.appendChild(info);

      const controls = create('div', 'ls-slot__controls');
      controls.appendChild(
        createButton('Сохранить', 'ls-button ls-button--small', () => {
          this.actions.onSave(slot);
          this.refresh();
        }),
      );
      const load = createButton('Загрузить', 'ls-button ls-button--small', () =>
        this.actions.onLoad(slot),
      );
      load.disabled = !slotData;
      controls.appendChild(load);
      row.appendChild(controls);

      slots.appendChild(row);
    });
    card.appendChild(slots);

    this.element.appendChild(card);
  }
}
