import { useEffect, useRef } from "preact/hooks";
import {
  ArcElement,
  BarController,
  BarElement,
  Chart as ChartJS,
  CategoryScale,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PieController,
  PointElement,
  Tooltip,
  type ChartConfiguration,
  type ChartDataset,
} from "chart.js";

ChartJS.register(
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PieController,
  PointElement,
  Tooltip,
);

type ReportChartType = "bar" | "line" | "pie";

const pieColors = [
  "#d24700",
  "#0f766e",
  "#2563eb",
  "#7c3aed",
  "#b45309",
  "#be123c",
  "#4d7c0f",
  "#0369a1",
  "#a21caf",
  "#475569",
];

type ReportChartDataset = {
  label: string;
  values: (number | null)[];
  color: string;
};

export function ReportChart({
  title,
  labels,
  datasets,
  type = "bar",
  indexAxis = "x",
}: {
  title: string;
  labels: string[];
  datasets: ReportChartDataset[];
  type?: ReportChartType;
  indexAxis?: "x" | "y";
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const descriptionId = `report-chart-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-description`;

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!context) {
      return undefined;
    }

    const chartDatasets: ChartDataset<ReportChartType, (number | null)[]>[] = datasets.map(
      ({ label, values, color }) => ({
        label,
        data: values,
        backgroundColor:
          type === "pie" ? labels.map((_, index) => pieColors[index % pieColors.length]) : color,
        borderColor: type === "pie" ? "#ffffff" : color,
        borderWidth: type === "line" ? 2 : 1,
      }),
    );
    const rootStyles = getComputedStyle(document.documentElement);
    const chartTextColor = rootStyles.getPropertyValue("--pantry-chart-text").trim();
    const chartGridColor = rootStyles.getPropertyValue("--pantry-chart-grid").trim();
    const configuration: ChartConfiguration<ReportChartType> = {
      type,
      data: { labels, datasets: chartDatasets },
      options: {
        color: chartTextColor,
        responsive: true,
        maintainAspectRatio: false,
        indexAxis,
        plugins: {
          legend: {
            display: type === "pie" || datasets.length > 1,
            position: "bottom",
            labels: { color: chartTextColor },
          },
          tooltip: { enabled: true },
        },
        ...(type !== "pie" && {
          scales: {
            x:
              indexAxis === "y"
                ? {
                    beginAtZero: true,
                    ticks: { color: chartTextColor },
                    grid: { color: chartGridColor },
                  }
                : {
                    grid: { display: false, color: chartGridColor },
                    ticks: { color: chartTextColor },
                  },
            y:
              indexAxis === "y"
                ? {
                    grid: { display: false, color: chartGridColor },
                    ticks: { color: chartTextColor },
                  }
                : {
                    beginAtZero: true,
                    ticks: { color: chartTextColor },
                    grid: { color: chartGridColor },
                  },
          },
        }),
      },
    };

    const chart = new ChartJS(context, configuration);
    const updateColorMode = () => {
      const styles = getComputedStyle(document.documentElement);
      const textColor = styles.getPropertyValue("--pantry-chart-text").trim();
      chart.options.color = textColor;
      const legendLabels = chart.options.plugins?.legend?.labels;
      if (legendLabels) {
        legendLabels.color = textColor;
      }
      for (const scale of Object.values(chart.options.scales ?? {})) {
        if (scale) {
          scale.ticks = {
            ...scale.ticks,
            color: textColor,
          };
          scale.grid = {
            ...scale.grid,
            color: styles.getPropertyValue("--pantry-chart-grid").trim(),
          };
        }
      }
      chart.update("none");
    };
    const observer = new MutationObserver(updateColorMode);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-color-mode"],
    });
    const colorScheme = window.matchMedia("(prefers-color-scheme: dark)");
    colorScheme.addEventListener("change", updateColorMode);
    return () => {
      observer.disconnect();
      colorScheme.removeEventListener("change", updateColorMode);
      chart.destroy();
    };
  }, [datasets, indexAxis, labels, type]);

  return (
    <figure class="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid">
      <figcaption class="mb-3 text-base font-semibold text-slate-900">{title}</figcaption>
      <div class="h-64 sm:h-72 print:h-64">
        <canvas
          aria-label={`${title} chart`}
          aria-describedby={descriptionId}
          class="max-h-full max-w-full"
          ref={canvasRef}
        >
          {title} chart. See the adjacent table for the data.
        </canvas>
      </div>
      <p class="sr-only" id={descriptionId}>
        Chart data is also available in the table for this report.
      </p>
    </figure>
  );
}
