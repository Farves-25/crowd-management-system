import { Chart, ChartDataset, ChartOptions } from 'chart.js';

const GRID = { color: '#e3e6e9', tickBorderDash: [4, 4], drawTicks: false };

export function lineDataset(
  label: string,
  color: string,
  data: (number | null)[],
): ChartDataset<'line'> {
  return {
    label,
    data,
    borderColor: color,
    backgroundColor: ({ chart }) => fadeOut(chart, color),
    fill: 'origin',
    tension: 0.3,
    borderWidth: 2,
    pointRadius: 0,
    pointHoverRadius: 4,
    pointHoverBackgroundColor: color,
  };
}

function fadeOut({ ctx, chartArea }: Chart, color: string) {
  if (!chartArea) return 'transparent';
  const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  gradient.addColorStop(0, `${color}33`);
  gradient.addColorStop(1, `${color}00`);
  return gradient;
}

export function lineOptions(liveIndex: number | null = null): ChartOptions<'line'> {
  return {
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 300 },
    layout: { padding: { top: 10 } },
    plugins: {
      tooltip: { backgroundColor: '#1f3b3b', padding: 10, boxPadding: 4 },
      liveMarker: { index: liveIndex },
    },
    scales: {
      x: {
        grid: GRID,
        border: { display: false, dash: [4, 4] },
        ticks: { maxRotation: 0, autoSkipPadding: 18, padding: 10 },
        title: { display: true, text: 'Time', padding: { top: 8 }, font: { size: 14 } },
      },
      y: {
        beginAtZero: true,
        grace: '10%',
        grid: GRID,
        border: { color: '#c9ccd0', dash: [4, 4] },
        ticks: { precision: 0, padding: 10 },
        title: { display: true, text: 'Count', font: { size: 14 } },
      },
    },
  };
}
