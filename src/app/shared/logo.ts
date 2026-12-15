import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Brand mark + wordmark, drawn in SVG so it stays crisp at any size. */
@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'logo', role: 'img', 'aria-label': 'kloudspot' },
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.18em;
      color: #fff;
      font-weight: 700;
      letter-spacing: -0.035em;
      line-height: 1;
      font-family: 'Inter', 'IBM Plex Sans', system-ui, sans-serif;
      direction: ltr;
    }
    svg {
      height: 1.55em;
      width: auto;
      flex: none;
    }
  `,
  template: `
    <svg viewBox="0 0 32 37" aria-hidden="true">
      <path
        fill="currentColor"
        d="M16.5 1.5a14.5 14.5 0 1 1-4.3 28.4c-1.6 1.4-2.9 3.5-3.6 6.1-.9-3-2.3-5.3-4.2-7A14.5 14.5 0 0 1 16.5 1.5Z"
      />
      <circle cx="12.6" cy="19.6" r="2.3" [attr.fill]="ink()" />
      <path
        d="M12.6 13.4a6.2 6.2 0 0 1 6.2 6.2"
        fill="none"
        [attr.stroke]="ink()"
        stroke-width="2.4"
        stroke-linecap="round"
      />
      <path
        d="M12.6 8.3a11.3 11.3 0 0 1 11.3 11.3"
        fill="none"
        [attr.stroke]="ink()"
        stroke-width="2.4"
        stroke-linecap="round"
      />
    </svg>
    <span>kloudspot</span>
  `,
})
export class Logo {
  /** Colour of the signal arcs inside the mark (matches the surface behind it). */
  readonly ink = input('#1f3b3b');
}
