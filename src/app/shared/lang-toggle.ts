import { Component, inject } from '@angular/core';
import { DirectionService } from '../core/direction.service';

@Component({
  selector: 'app-lang-toggle',
  host: {
    class: 'flex gap-1 rounded-full border border-[#e3e5e8] bg-white p-1 text-ink-2',
    role: 'group',
    'aria-label': 'Language',
  },
  template: `
    <button
      type="button"
      lang="en"
      class="size-[34px] cursor-pointer rounded-full text-[15px]"
      [class]="direction.rtl() ? '' : 'bg-[#47b2b0] text-white'"
      [attr.aria-pressed]="!direction.rtl()"
      (click)="direction.dir.set('ltr')"
    >
      En
    </button>
    <button
      type="button"
      lang="ar"
      class="size-[34px] cursor-pointer rounded-full text-[15px]"
      [class]="direction.rtl() ? 'bg-[#47b2b0] text-white' : ''"
      [attr.aria-pressed]="direction.rtl()"
      (click)="direction.dir.set('rtl')"
    >
      ع
    </button>
  `,
})
export class LangToggle {
  protected readonly direction = inject(DirectionService);
}
