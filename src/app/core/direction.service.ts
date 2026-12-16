import { Injectable, computed, effect, signal } from '@angular/core';

const STORAGE_KEY = 'cms.dir';

@Injectable({ providedIn: 'root' })
export class DirectionService {
  readonly dir = signal<'ltr' | 'rtl'>(localStorage.getItem(STORAGE_KEY) === 'rtl' ? 'rtl' : 'ltr');
  readonly rtl = computed(() => this.dir() === 'rtl');

  constructor() {
    effect(() => {
      document.documentElement.dir = this.dir();
      localStorage.setItem(STORAGE_KEY, this.dir());
    });
  }
}
