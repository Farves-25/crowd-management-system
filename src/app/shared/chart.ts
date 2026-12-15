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
  PointElement,
  Tooltip,
} from 'chart.js';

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
);
Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
Chart.defaults.color = '#7a8894';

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
