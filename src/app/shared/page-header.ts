import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { ContextService } from '../core/context.service';
import { I18nService } from '../core/i18n.service';
import { Icon } from './icon';

/** Page title + the date selector ("Today" button that opens a date picker). */
@Component({
  selector: 'app-page-header',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ title() }}</h1>
    <div class="date">
      <button
        type="button"
        class="date-btn"
        (click)="openPicker()"
        [attr.aria-label]="i18n.t('selectDate') + ': ' + label()"
      >
        <app-icon name="calendar" [size]="22" [stroke]="1.5" />
        <span>{{ label() }}</span>
      </button>
      @if (!ctx.isToday()) {
        <button
          type="button"
          class="reset"
          (click)="ctx.selectDate(null)"
          [attr.aria-label]="i18n.t('today')"
        >
          <app-icon name="x" [size]="16" />
        </button>
      }
      <input
        #picker
        type="date"
        tabindex="-1"
        aria-hidden="true"
        [value]="ctx.date()"
        [max]="ctx.today()"
        (change)="onPick($event)"
      />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 20px;
    }
    h1 {
      font-size: 20px;
      font-weight: 500;
    }
    .date {
      position: relative;
      display: flex;
      align-items: center;
    }
    .date-btn {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 200px;
      height: 40px;
      padding-inline: 14px 36px;
      border: 1px solid #c9ccd0;
      border-radius: 2px;
      background: #fff;
      font-size: 16px;
      color: var(--text);
      cursor: pointer;
    }
    .date-btn:hover {
      border-color: var(--brand);
    }
    .reset {
      position: absolute;
      inset-inline-end: 6px;
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--text-3);
      cursor: pointer;
    }
    .reset:hover {
      background: var(--surface-2);
      color: var(--text);
    }
    input {
      position: absolute;
      inset-inline-start: 0;
      bottom: 0;
      width: 100%;
      height: 0;
      padding: 0;
      border: 0;
      opacity: 0;
      pointer-events: none;
    }
    @media (max-width: 520px) {
      .date-btn {
        width: auto;
        min-width: 150px;
      }
    }
  `,
})
export class PageHeader {
  protected readonly ctx = inject(ContextService);
  protected readonly i18n = inject(I18nService);
  readonly title = input.required<string>();

  private readonly picker = viewChild.required<ElementRef<HTMLInputElement>>('picker');

  protected readonly label = computed(() => {
    if (this.ctx.isToday()) return this.i18n.t('today');
    const [y, m, d] = this.ctx.date().split('-').map(Number);
    return new Intl.DateTimeFormat(this.i18n.locale(), {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(Date.UTC(y, m - 1, d));
  });

  protected openPicker(): void {
    const el = this.picker().nativeElement;
    try {
      el.showPicker();
    } catch {
      el.focus();
      el.click();
    }
  }

  protected onPick(event: Event): void {
    this.ctx.selectDate((event.target as HTMLInputElement).value || null);
  }
}
