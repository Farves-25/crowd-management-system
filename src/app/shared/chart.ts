import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  effect,
  input,
  untracked,
  viewChild,
} from '@angular/core';
import {
  ArcElement,
  CategoryScale,
  Chart,
  ChartData,
  ChartOptions,
  ChartType,
  DoughnutController,
  Filler,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  Plugin,
  PointElement,
  Tooltip,
} from 'chart.js';

export interface LiveMarkerOptions {
  /** Fractional x index (category scale) where "now" sits; null hides the marker. */
  index: number | null;
  label: string;
}

declare module 'chart.js' {
  interface PluginOptionsByType<TType extends ChartType> {
    liveMarker?: Partial<LiveMarkerOptions>;
  }
}

/** Draws the red dashed "LIVE" line with a vertical tag, as in the design. */
const liveMarker: Plugin = {
  id: 'liveMarker',
  afterDatasetsDraw(chart, _args, opts: Partial<LiveMarkerOptions>) {
    if (opts?.index == null) return;
    const x = chart.scales['x'];
    const area = chart.chartArea;
    if (!x || !area) return;
    const px = x.getPixelForValue(opts.index);
    if (px < area.left || px > area.right) return;

    const ctx = chart.ctx;
    const red = '#c62828';
    const tagW = 20;
    const tagH = 36;
    const tagTop = area.top - 6;

    ctx.save();
    ctx.strokeStyle = red;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(px, tagTop + tagH);
    ctx.lineTo(px, area.bottom);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.roundRect(px - tagW / 2, tagTop, tagW, tagH, 3);
    ctx.fill();

    ctx.translate(px, tagTop + tagH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#fff';
    ctx.font = "600 9px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.label ?? 'LIVE', 0, 0.5);
    ctx.restore();
  },
};

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Filler,
  Tooltip,
  Legend,
  DoughnutController,
  ArcElement,
  liveMarker,
);
Chart.defaults.font.family = "'IBM Plex Sans', system-ui, sans-serif";
Chart.defaults.font.size = 13;
Chart.defaults.color = '#4b4f55';

/** Vertical gradient fill for line datasets (colour → transparent). */
export function verticalGradient(rgb: string, topAlpha = 0.28) {
  return (c: { chart: Chart }) => {
    const { ctx, chartArea } = c.chart;
    if (!chartArea) return `rgba(${rgb},${topAlpha / 2})`;
    const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
    g.addColorStop(0, `rgba(${rgb},${topAlpha})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    return g;
  };
}

/** Minimal Chart.js host: creates the chart once, then updates data/options in place. */
@Component({
  selector: 'app-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display:block;position:relative;width:100%;height:100%' },
  template: `<canvas #canvas role="img" [attr.aria-label]="label()"></canvas>`,
})
export class ChartView implements OnDestroy {
  readonly type = input.required<ChartType>();
  readonly data = input.required<ChartData>();
  readonly options = input<ChartOptions>({});
  readonly label = input('Chart');

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private chart: Chart | null = null;

  constructor() {
    afterNextRender(() => {
      this.chart = new Chart(this.canvas().nativeElement, {
        type: untracked(this.type),
        data: untracked(this.data),
        options: { responsive: true, maintainAspectRatio: false, ...untracked(this.options) },
      });
    });

    effect(() => {
      const data = this.data();
      const options = this.options();
      if (!this.chart) return;
      this.chart.data = data;
      this.chart.options = { responsive: true, maintainAspectRatio: false, ...options };
      this.chart.update();
    });
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
    this.chart = null;
  }
}
