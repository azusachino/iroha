import { describe, expect, it } from "vitest";
import {
  buildDotRowOption,
  buildRingOption,
  buildTrendOption,
} from "./reveal-chart-options";
import {
  defaultSeriesFormat,
  formatSeriesValue,
  RING_MAX_CATEGORIES,
  resolveBreakdownForm,
} from "./reveal-charts";
import type { ChartInk } from "./reveal-charts";

const ink: ChartInk = {
  text: "#111",
  muted: "#666",
  border: "#ddd",
  grid: "#eee",
  accent: "#b4311f",
  fontSize: 13,
};

const series = (values: (number | null)[]) => ({
  name: "Books finished",
  values,
  axis: { unit: "books", minimumInterval: 1 },
});

describe("resolveBreakdownForm", () => {
  it("auto picks a ring for parts of a whole up to six categories", () => {
    expect(resolveBreakdownForm("auto", 1)).toBe("ring");
    expect(resolveBreakdownForm("auto", RING_MAX_CATEGORIES)).toBe("ring");
  });

  it("auto falls to the dot row past six categories", () => {
    expect(resolveBreakdownForm("auto", RING_MAX_CATEGORIES + 1)).toBe("dot");
    expect(resolveBreakdownForm("auto", 12)).toBe("dot");
    expect(resolveBreakdownForm("auto", 0)).toBe("dot");
  });

  it("an explicit form pins the geometry", () => {
    expect(resolveBreakdownForm("dot", 3)).toBe("dot");
    expect(resolveBreakdownForm("ring", 12)).toBe("ring");
  });
});

describe("buildTrendOption", () => {
  const base = {
    categories: ["2024", "2025", "2026"],
    series: series([1, null, 4]),
    activeIndex: null,
    ink,
    surface: "#fff",
  };

  it("draws a smooth accent line with a soft area fill on ruled axes", () => {
    const option = buildTrendOption({ ...base, animate: true }) as {
      series: Array<Record<string, any>>;
      yAxis: Record<string, any>;
    };
    const line = option.series[0];
    expect(line.type).toBe("line");
    expect(line.smooth).toBe(0.25);
    expect(line.areaStyle).toMatchObject({ color: ink.accent });
    expect(option.yAxis.splitLine).toMatchObject({
      lineStyle: { color: ink.grid },
    });
    expect(line.data[2]).toMatchObject({ value: 4 });
    expect(line.data[1]).toMatchObject({ value: null });
  });

  it("gates the draw-in on the reveal: animate false paints the final state", () => {
    for (const animate of [false, true]) {
      const option = buildTrendOption({ ...base, animate }) as Record<
        string,
        any
      >;
      expect(option.animation).toBe(animate);
      expect(option.animationDuration).toBe(animate ? 900 : 0);
    }
  });

  it("names the category before the value in the tooltip, like the dot row", () => {
    const option = buildTrendOption({ ...base, animate: true }) as {
      tooltip: {
        formatter: (
          list: Array<{ value: number | null; axisValue: string }>,
        ) => string;
      };
    };
    const tooltip = option.tooltip.formatter([{ value: 4, axisValue: "2026" }]);
    expect(tooltip.startsWith("2026"), tooltip).toBe(true);
    expect(tooltip).toContain("Books finished");
  });

  it("dims every category but the active one", () => {
    const option = buildTrendOption({ ...base, activeIndex: 1 }) as {
      series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
    };
    expect(option.series[0].data[0].itemStyle.opacity).toBe(0.45);
    expect(option.series[0].data[1].itemStyle.opacity).toBe(1);
  });
});

describe("buildRingOption", () => {
  it("draws a donut whose slices carry their own colours over paper rules", () => {
    const option = buildRingOption({
      categories: ["Anime", "Movie"],
      series: { name: "Anime titles", values: [2, 1] },
      sliceColors: ["#0369a1", "#047857"],
      animate: true,
      ink,
      surface: "#fff",
      paper: "#f4efe4",
    }) as { series: Array<Record<string, any>> };
    const pie = option.series[0];
    expect(pie.type).toBe("pie");
    expect(pie.radius).toEqual(["62%", "84%"]);
    expect(pie.label.show).toBe(false);
    expect(pie.data).toEqual([
      {
        name: "Anime",
        value: 2,
        itemStyle: { color: "#0369a1", borderColor: "#f4efe4", borderWidth: 1 },
      },
      {
        name: "Movie",
        value: 1,
        itemStyle: { color: "#047857", borderColor: "#f4efe4", borderWidth: 1 },
      },
    ]);
  });

  it("keeps zero categories as present but unlit slices", () => {
    const option = buildRingOption({
      categories: ["TV", "Movie"],
      series: { name: "Titles", values: [0, 3] },
      sliceColors: ["#0369a1", "#047857"],
      animate: false,
      ink,
      surface: "#fff",
      paper: "#fff",
    }) as { series: Array<{ data: Array<{ value: number }> }> };
    expect(option.series[0].data[0].value).toBe(0);
    expect(option.series[0].data[1].value).toBe(3);
  });
});

describe("buildDotRowOption", () => {
  const base = {
    categories: ["1–2", "2–3"],
    series: { name: "Anime titles", values: [1, 0], axis: { unit: "titles" } },
    pointColors: ["#b4311f", "#b4311f"],
    animate: true,
    ink,
    surface: "#fff",
  };

  it("rides a line series with the connecting line hidden", () => {
    const option = buildDotRowOption(base) as {
      series: Array<Record<string, any>>;
      yAxis: Record<string, any>;
      xAxis: Record<string, any>;
    };
    const dots = option.series[0];
    expect(dots.type).toBe("line");
    expect(dots.showSymbol).toBe(true);
    expect(dots.lineStyle).toMatchObject({ opacity: 0 });
    expect(dots.data[1]).toMatchObject({ value: 0 });
    // First category at the top, matching the data table's first row.
    expect(option.yAxis.inverse).toBe(true);
    expect(option.xAxis.type).toBe("value");
    // One interval of headroom: a full-count dot never sits on the edge.
    expect(option.xAxis.max).toBeGreaterThan(1);
  });

  it("gates the reveal the same way the trend does", () => {
    for (const animate of [false, true]) {
      const option = buildDotRowOption({ ...base, animate }) as Record<
        string,
        any
      >;
      expect(option.animation).toBe(animate);
      expect(option.animationDuration).toBe(animate ? 900 : 0);
    }
  });
});

describe("formatSeriesValue", () => {
  it("reads the series formatter, and null as no observation", () => {
    expect(
      formatSeriesValue(
        { name: "d", values: [42510], formatter: (v) => `${(v / 1000).toFixed(1)} km` },
        0,
      ),
    ).toBe("42.5 km");
    expect(formatSeriesValue({ name: "d", values: [null] }, 0)).toBe(
      "No observation",
    );
    expect(formatSeriesValue({ name: "d", values: [2.5] }, 0)).toBe("2.5");
    expect(defaultSeriesFormat(3)).toBe("3");
    expect(defaultSeriesFormat(2.25)).toBe("2.3");
  });
});
