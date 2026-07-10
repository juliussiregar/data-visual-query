/**
 * Evaluasi Fase 3 — widget lanjutan + grid density.
 */
import { loadEnvFile, buildDatabaseUrl } from "./load-env.mjs";

loadEnvFile();
process.env.DATABASE_URL = buildDatabaseUrl().url;

import { analyzeSheetData } from "../src/lib/analyzer";
import { createWidgetFromShape } from "../src/lib/widget-catalog";
import { createDefaultLayout } from "../src/lib/layout";
import { gridGapClass, normalizeGridDensity } from "../src/lib/grid-density";
import {
  buildGaugeFromWidget,
  buildComparisonChartFromWidget,
  evaluateThresholdFromWidget,
} from "../src/lib/widget-advanced";
import { validateWidgetConfig } from "../src/lib/widget-data";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

function sheet(rows: Record<string, string>[]) {
  return analyzeSheetData(rows, "https://sheet.test/phase3");
}

async function main() {
  console.log("=== Evaluasi Fase 3 ===\n");

  const data = sheet([
    { region: "Jakarta", periode: "Q1", revenue: "100", cost: "40" },
    { region: "Jakarta", periode: "Q2", revenue: "120", cost: "50" },
    { region: "Bandung", periode: "Q1", revenue: "80", cost: "30" },
    { region: "Bandung", periode: "Q2", revenue: "90", cost: "35" },
  ]);

  const layout = createDefaultLayout(["https://sheet.test/phase3"]);
  assert(layout.gridDensity === "normal", "default grid density");
  assert(gridGapClass("compact") === "gap-2", "compact gap");
  assert(gridGapClass("relaxed") === "gap-5", "relaxed gap");
  console.log("  ✓ Grid density helpers");

  const gaugeW = createWidgetFromShape("gauge", data, 0);
  gaugeW.gaugeConfig = { mode: "percent_target", target: 100 };
  gaugeW.dataQuery = { ...gaugeW.dataQuery!, measureKey: "revenue", aggregation: "sum" };
  const gauge = buildGaugeFromWidget(data, gaugeW);
  assert(gauge?.mode === "percent_target", "gauge percent target");
  assert(validateWidgetConfig(gaugeW, data) === null, "gauge valid");
  console.log("  ✓ Gauge widget");

  const compW = createWidgetFromShape("comparison", data, 1);
  compW.comparisonConfig = {
    mode: "side_by_side",
    categoryKey: "region",
    measureKeys: ["revenue", "cost"],
  };
  const compChart = buildComparisonChartFromWidget(data, compW);
  assert((compChart?.series?.length ?? 0) === 2, "comparison 2 series");
  assert((compChart?.multiSeriesData?.length ?? 0) >= 2, "comparison categories");
  console.log("  ✓ Chart komparasi multi-metrik");

  const thrW = createWidgetFromShape("threshold", data, 2);
  thrW.thresholdConfig = {
    enabled: true,
    measureKey: "revenue",
    operator: "gt",
    value: "50",
    showCurrentValue: true,
  };
  const thr = evaluateThresholdFromWidget(data, thrW);
  assert(thr?.triggered === true, "threshold triggered");
  thrW.thresholdConfig = { ...thrW.thresholdConfig!, value: "99999" };
  const thrOk = evaluateThresholdFromWidget(data, thrW);
  assert(thrOk?.triggered === false, "threshold ok state");
  console.log("  ✓ Threshold widget");

  layout.gridDensity = "relaxed";
  assert(normalizeGridDensity(layout.gridDensity) === "relaxed", "layout stores density");
  console.log("  ✓ Layout gridDensity field");

  console.log("\n=== Fase 3: SEMUA LOLOS ===\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
