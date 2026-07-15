import { NextRequest, NextResponse } from "next/server";
import {
  isAlertWorkerEnabled,
  runThresholdAlertSweep,
} from "@/lib/threshold-alert-worker";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function authorizeCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    // Dev-friendly: allow when no secret set and worker enabled
    return process.env.NODE_ENV !== "production";
  }
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const alt = request.headers.get("x-cron-secret")?.trim() ?? "";
  return bearer === secret || alt === secret;
}

/**
 * Threshold alert worker entrypoint.
 * Panggil tiap ~5 menit (crontab / ofelia / internal interval).
 *
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" \
 *     http://localhost:3066/api/cron/threshold-alerts
 */
export async function POST(request: NextRequest) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAlertWorkerEnabled()) {
    return NextResponse.json({
      skipped: true,
      reason: "ALERT_WORKER_ENABLED=false",
    });
  }

  try {
    const stats = await runThresholdAlertSweep();
    return NextResponse.json({ ok: true, stats });
  } catch (error) {
    console.error("[cron/threshold-alerts]", error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Sweep gagal",
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return POST(request);
}
