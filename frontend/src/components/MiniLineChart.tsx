import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Filler,
} from "chart.js";
import { Line } from "react-chartjs-2";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler);

interface SeriesConfig {
  label: string;
  data: number[];
  color: string;
}

interface MiniLineChartProps {
  labels: string[];
  series: SeriesConfig[];
  height?: number;
}

export default function MiniLineChart({ labels, series, height = 220 }: MiniLineChartProps) {
  const data = {
    labels,
    datasets: series.map((s) => ({
      label: s.label,
      data: s.data,
      borderColor: s.color,
      backgroundColor: `${s.color}1A`,
      pointRadius: 0,
      borderWidth: 1.5,
      fill: true,
      tension: 0.35,
    })),
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index" as const, intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: "#1b1c1c",
        borderColor: "#444748",
        borderWidth: 1,
        titleFont: { family: "JetBrains Mono", size: 10 },
        bodyFont: { family: "JetBrains Mono", size: 10 },
        padding: 8,
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: "#8e9192", font: { family: "JetBrains Mono", size: 9 }, maxTicksLimit: 6 },
        border: { color: "#343535" },
      },
      y: {
        grid: { color: "#1f2020" },
        ticks: { color: "#8e9192", font: { family: "JetBrains Mono", size: 9 } },
        border: { display: false },
      },
    },
  };

  return (
    <div style={{ height }}>
      <Line data={data} options={options} />
    </div>
  );
}
