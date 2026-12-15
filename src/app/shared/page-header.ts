import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { ContextService } from '../core/context.service';
import { Icon } from './icon';

@Component({
  selector: 'app-page-header',
  imports: [Icon, MatDatepickerModule],
  providers: [provideNativeDateAdapter()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mb-5 flex items-center justify-between gap-4' },
  template: `
    <h1 class="text-xl font-medium">{{ title() }}</h1>
    <div class="relative flex items-center">
      <input
        class="pointer-events-none absolute inset-x-0 bottom-0 h-0 opacity-0"
        tabindex="-1"
        aria-hidden="true"
        [matDatepicker]="dp"
        [value]="selected()"
        [max]="maxDate()"
        (dateChange)="onPick($event.value)"
      />
      <button
        type="button"
        class="flex h-10 w-[200px] cursor-pointer items-center gap-1.5 rounded-xs border bg-white ps-3.5 text-base pe-9 transition-[border-color,box-shadow] hover:border-brand max-[520px]:w-auto max-[520px]:min-w-[150px]"
        [class]="dp.opened ? 'border-brand ring-3 ring-brand-ring' : 'border-field'"
        (click)="dp.open()"
        [attr.aria-label]="'Select date: ' + label()"
        aria-haspopup="dialog"
      >
        <app-icon name="calendar" [size]="22" [stroke]="1.5" />
        <span>{{ label() }}</span>
      </button>
      @if (!ctx.isToday()) {
        <button
          type="button"
          class="absolute end-1.5 grid size-7 cursor-pointer place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
          (click)="ctx.selectDate(null)"
          aria-label="Back to today"
        >
          <app-icon name="x" [size]="16" />
        </button>
      }
      <mat-datepicker #dp xPosition="end" />
    </div>
  `,
})
export class PageHeader {
  protected readonly ctx = inject(ContextService);
  readonly title = input.required<string>();

  protected readonly selected = computed(() => toDate(this.ctx.date()));
  protected readonly maxDate = computed(() => toDate(this.ctx.today()));

  protected readonly label = computed(() => {
    if (this.ctx.isToday()) return 'Today';
    return new Intl.DateTimeFormat('en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(this.selected());
  });

  protected onPick(value: Date | null): void {
    if (!value) return;
    const iso = `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
    this.ctx.selectDate(iso === this.ctx.today() ? null : iso);
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

function toDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
