import { create, createButton } from './dom';

export interface ModalCallbacks {
  onShow: (root: HTMLElement) => void;
  onHide: (root: HTMLElement) => void;
}

export abstract class Modal {
  protected readonly element: HTMLDivElement;
  private opened = false;

  constructor(
    container: HTMLElement,
    className: string,
    private readonly callbacks: ModalCallbacks,
  ) {
    this.element = create('div', `ls-modal ${className}`);
    this.element.hidden = true;
    this.element.addEventListener('click', (event) => {
      if (event.target === this.element) this.close();
    });
    container.appendChild(this.element);
  }

  get isOpen(): boolean {
    return this.opened;
  }

  open(): void {
    if (this.opened) return;
    this.opened = true;
    this.element.hidden = false;
    this.render();
    this.callbacks.onShow(this.element);
  }

  close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.element.hidden = true;
    this.callbacks.onHide(this.element);
  }

  refresh(): void {
    if (this.opened) this.render();
  }

  protected abstract render(): void;

  protected buildCard(title: string, subtitle?: string): HTMLDivElement {
    const card = create('div', 'ls-panel');

    const header = create('div', 'ls-panel__header');
    const titles = create('div', 'ls-panel__titles');
    titles.appendChild(create('h2', 'ls-panel__title', title));
    if (subtitle) titles.appendChild(create('p', 'ls-panel__subtitle', subtitle));
    header.appendChild(titles);
    header.appendChild(
      createButton('Закрыть', 'ls-button ls-button--ghost', () => this.close()),
    );
    card.appendChild(header);

    return card;
  }
}
