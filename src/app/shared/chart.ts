import {
  Component,
  ElementRef,
  OnDestroy,
  afterRenderEffect,
  input,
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
  LineController,
  LineElement,
  LinearScale,
  Plugin,
  PointElement,
  Tooltip,
} from 'chart.js';

declare module 'chart.js' {
  interface PluginOptionsByType<TType extends ChartType> {
    liveMarker?: { index: number | null };
  }
}

// dashed red line with a LIVE tag at the current time
const liveMarker: Plugin = {
  id: 'liveMarker',
  afterDatasetsDraw(chart, _args, opts: { index?: number | null }) {
    if (opts.index == null) return;
    const { ctx, chartArea: area } = chart;
    const x = chart.scales['x'].getPixelForValue(opts.index);
    if (x < area.left || x > area.right) return;

    const top = area.top - 6;
    const width = 20;
    const height = 36;

    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = '#c62828';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x, top + height);
    ctx.lineTo(x, area.bottom);
    ctx.stroke();

    ctx.beginPath();
    ctx.roundRect(x - width / 2, top, width, height, 3);
    ctx.fill();

    ctx.translate(x, top + height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#fff';
    ctx.font = "600 9px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LIVE', 0, 0.5);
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
  DoughnutController,
  ArcElement,
  liveMarker,
);
Chart.defaults.font.family = "'IBM Plex Sans', system-ui, sans-serif";
Chart.defaults.font.size = 13;
Chart.defaults.color = '#4b4f55';
Chart.defaults.maintainAspectRatio = false;

@Component({
  selector: 'app-chart',
  host: { class: 'relative block size-full' },
  template: `<canvas #canvas role="img" [attr.aria-label]="label()"></canvas>`,
})
export class ChartView implements OnDestroy {
  readonly type = input.required<ChartType>();
  readonly data = input.required<ChartData>();
  readonly options = input.required<ChartOptions>();
  readonly label = input.required<string>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private chart?: Chart;

  constructor() {
    afterRenderEffect(() => {
      const data = this.data();
      const options = this.options();
      if (this.chart) {
        this.chart.data = data;
        this.chart.options = options;
        this.chart.update();
      } else {
        this.chart = new Chart(this.canvas().nativeElement, { type: this.type(), data, options });
      }
    });
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }
}
