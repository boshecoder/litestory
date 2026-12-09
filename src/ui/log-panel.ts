import type { HistoryEntry } from '../render/renderer';
import { create } from './dom';
import { Modal, type ModalCallbacks } from './modal';

export interface LogPanelOptions {
  getHistory: () => HistoryEntry[];
}

export class LogPanel extends Modal {
  constructor(
    container: HTMLElement,
    private readonly options: LogPanelOptions,
    callbacks: ModalCallbacks,
  ) {
    super(container, 'ls-modal--log', callbacks);
  }

  protected render(): void {
    this.element.replaceChildren();
    const card = this.buildCard('Журнал', 'Прочитанные реплики');

    const list = create('div', 'ls-log');
    const history = this.options.getHistory();

    if (history.length === 0) {
      list.appendChild(create('p', 'ls-log__empty', 'Пока пусто.'));
    } else {
      for (const entry of history) {
        const item = create('div', 'ls-log__entry');
        if (entry.speaker) {
          item.appendChild(create('span', 'ls-log__speaker', entry.speaker));
        }
        item.appendChild(create('p', 'ls-log__text', entry.text));
        list.appendChild(item);
      }
    }

    card.appendChild(list);
    this.element.appendChild(card);

    requestAnimationFrame(() => {
      list.scrollTop = list.scrollHeight;
    });
  }
}
