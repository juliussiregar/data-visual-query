/**
 * Smoke test threshold alert + WhatsApp client (tanpa kirim WA kecuali VERIFY_WA_SEND=1).
 *
 *   npx tsx scripts/verify-threshold-alerts.ts
 *   VERIFY_WA_SEND=1 ALERT_TEST_PHONE=082… npx tsx scripts/verify-threshold-alerts.ts
 */
import { loadEnvFile } from "./load-env.mjs";

loadEnvFile();

import { analyzeSheetData } from "../src/lib/analyzer";
import { collectTriggeredThresholdWidgets, formatThresholdWhatsAppMessage } from "../src/lib/threshold-alerts";
import {
  fingerprintForThresholdBreach,
  formatThresholdWhatsAppTestMessage,
  resolveThresholdWhatsAppPhones,
  shouldSkipNotify,
} from "../src/lib/threshold-alert-notify";
import {
  getWhatsAppStatus,
  normalizeWhatsAppPhone,
  parseWhatsAppPhones,
} from "../src/lib/whatsapp-client";
import { evaluateThresholdFromWidget } from "../src/lib/widget-advanced";
import type { DashboardLayout, WidgetConfig } from "../src/lib/types";

let passed = 0;
let failed = 0;

function assert(label: string, ok: boolean, detail?: string) {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

function mainSyncTests() {
  console.log("\n=== Phone normalization ===");
  assert("08 → 62", normalizeWhatsAppPhone("082218882565") === "6282218882565");
  assert("62 passthrough", normalizeWhatsAppPhone("6282218882565") === "6282218882565");
  assert("invalid rejected", normalizeWhatsAppPhone("123") === null);

  console.log("\n=== resolveThresholdWhatsAppPhones ===");
  const prevDefault = process.env.ALERT_DEFAULT_WHATSAPP_PHONES;
  process.env.ALERT_DEFAULT_WHATSAPP_PHONES = "08111111111";
  assert(
    "widget phones win",
    resolveThresholdWhatsAppPhones({ whatsappPhones: "08222222222" })[0] === "628222222222"
  );
  assert(
    "env fallback",
    resolveThresholdWhatsAppPhones({ whatsappPhones: "" })[0] === "628111111111"
  );
  process.env.ALERT_DEFAULT_WHATSAPP_PHONES = prevDefault;

  console.log("\n=== Threshold collect + format ===");
  const rows = [
    { region: "Jakarta", tugas: "90", ulangan: "80" },
    { region: "Bandung", tugas: "85", ulangan: "50" },
  ];
  const data = analyzeSheetData(rows, "https://sheet.test/alerts");
  const widget: WidgetConfig = {
    id: "w-threshold-test",
    type: "chart",
    visualShape: "threshold",
    visible: true,
    order: 1,
    title: "AVG tugas alert",
    valueKey: "tugas",
    aggregation: "avg",
    thresholdConfig: {
      enabled: true,
      operator: "gt",
      value: "70",
      measureKey: "tugas",
      notifyWhatsApp: true,
      whatsappPhones: "082218882565",
    },
    dataQuery: { conditions: [], aggregation: "avg", measureKey: "tugas" },
  };
  const layout: DashboardLayout = {
    version: 1,
    sheetUrls: [],
    mergeMode: false,
    widgets: [widget],
    updatedAt: new Date().toISOString(),
  };

  const vm = evaluateThresholdFromWidget(data, widget);
  assert("threshold evaluates", Boolean(vm));
  assert("threshold triggered", vm?.triggered === true);

  const triggered = collectTriggeredThresholdWidgets(layout, data);
  assert("collect triggered", triggered.length === 1);

  const msg = formatThresholdWhatsAppMessage(triggered[0]!, {
    projectName: "Vision Analytics",
    overviewName: "Default",
  });
  assert("WA message has header", msg.includes("SheetVision Alert"));
  assert("WA message has project", msg.includes("Vision Analytics"));

  const fp1 = fingerprintForThresholdBreach(triggered[0]!);
  const fp2 = fingerprintForThresholdBreach(triggered[0]!);
  assert("fingerprint stable", fp1 === fp2 && fp1.length === 32);

  const testMsg = formatThresholdWhatsAppTestMessage({ projectName: "Test", phone: "082…" });
  assert("test message format", testMsg.includes("(test)"));

  console.log("\n=== Notify skip policy ===");
  const now = new Date();
  assert(
    "on_change: same value → skip",
    shouldSkipNotify({
      mode: "on_change",
      cooldownMs: 60_000,
      fingerprint: "abc",
      lastFingerprint: "abc",
      lastNotifiedAt: now,
    })
  );
  assert(
    "on_change: value changed → allow after interval",
    !shouldSkipNotify({
      mode: "on_change",
      cooldownMs: 300_000,
      fingerprint: "new",
      lastFingerprint: "old",
      lastNotifiedAt: new Date(Date.now() - 400_000),
    })
  );
  assert(
    "on_change: value changed but still in interval → skip",
    shouldSkipNotify({
      mode: "on_change",
      cooldownMs: 300_000,
      fingerprint: "new",
      lastFingerprint: "old",
      lastNotifiedAt: new Date(Date.now() - 60_000),
    })
  );
  assert(
    "repeat: within cooldown → skip",
    shouldSkipNotify({
      mode: "repeat",
      cooldownMs: 300_000,
      fingerprint: "abc",
      lastFingerprint: "abc",
      lastNotifiedAt: new Date(Date.now() - 60_000),
    })
  );
  assert(
    "repeat: after cooldown → allow even same value",
    !shouldSkipNotify({
      mode: "repeat",
      cooldownMs: 300_000,
      fingerprint: "abc",
      lastFingerprint: "abc",
      lastNotifiedAt: new Date(Date.now() - 400_000),
    })
  );
}

async function mainAsyncTests() {
  console.log("\n=== WhatsApp gateway status ===");
  try {
    const status = await getWhatsAppStatus();
    assert("status fetch", typeof status.ready === "boolean", status.message);
    console.log(`    ready=${status.ready} state=${status.state ?? "-"}`);

    if (process.env.VERIFY_WA_SEND === "1") {
      const phone =
        process.env.ALERT_TEST_PHONE?.trim() ||
        parseWhatsAppPhones(process.env.ALERT_DEFAULT_WHATSAPP_PHONES)[0];
      if (!phone) {
        assert("VERIFY_WA_SEND phone", false, "set ALERT_TEST_PHONE or ALERT_DEFAULT_WHATSAPP_PHONES");
      } else if (!status.ready) {
        assert("VERIFY_WA_SEND skip", false, "gateway not ready");
      } else {
        const { sendWhatsAppText } = await import("../src/lib/whatsapp-client");
        const result = await sendWhatsAppText(
          phone,
          formatThresholdWhatsAppTestMessage({ projectName: "verify script", phone })
        );
        assert("VERIFY_WA_SEND", result.ok, result.error);
      }
    } else {
      console.log("  (skip live send — set VERIFY_WA_SEND=1 untuk kirim pesan uji)");
    }
  } catch (err) {
    assert("gateway reachable", false, err instanceof Error ? err.message : String(err));
  }
}

async function main() {
  console.log("=== verify-threshold-alerts ===");
  mainSyncTests();
  await mainAsyncTests();

  console.log(`\n=== Ringkasan: ${passed} lulus, ${failed} gagal ===`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
