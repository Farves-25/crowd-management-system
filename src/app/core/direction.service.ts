import { Injectable, computed, effect, signal } from '@angular/core';

export type Direction = 'ltr' | 'rtl';

const STORAGE_KEY = 'cms.dir';

@Injectable({ providedIn: 'root' })
export class DirectionService {
  readonly dir = signal<Direction>(this.readStored());
  readonly rtl = computed(() => this.dir() === 'rtl');

  constructor() {
    effect(() => {
      const dir = this.dir();
      document.documentElement.dir = dir;
      try {
        localStorage.setItem(STORAGE_KEY, dir);
      } catch {
        /* storage unavailable */
      }
    });
  }

  set(dir: Direction): void {
    this.dir.set(dir);
  }

  private readStored(): Direction {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'rtl' ? 'rtl' : 'ltr';
    } catch {
      return 'ltr';
    }
  }
}
