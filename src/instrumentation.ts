/**
 * Next.js instrumentation — start threshold alert interval on Node server.
 * @see https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;

  const { isAlertWorkerEnabled, getAlertWorkerIntervalMs, runThresholdAlertSweep } =
    await import("./lib/threshold-alert-worker");

  if (!isAlertWorkerEnabled()) {
    console.info("[alerts] worker disabled (ALERT_WORKER_ENABLED=false)");
    return;
  }

  const g = globalThis as unknown as {
    __sheetvisionAlertWorkerStarted?: boolean;
    __sheetvisionAlertWorkerTimer?: ReturnType<typeof setInterval>;
  };

  if (g.__sheetvisionAlertWorkerStarted) return;
  g.__sheetvisionAlertWorkerStarted = true;

  const intervalMs = getAlertWorkerIntervalMs();
  console.info(
    `[alerts] threshold worker started — interval ${Math.round(intervalMs / 60000)} min`
  );

  const tick = () => {
    void runThresholdAlertSweep()
      .then((stats) => {
        if (stats.notified > 0 || stats.failed > 0 || stats.errors.length > 0) {
          console.info("[alerts] sweep", {
            notified: stats.notified,
            failed: stats.failed,
            triggers: stats.triggersFound,
            cooldown: stats.skippedCooldown,
            errors: stats.errors.slice(0, 5),
          });
        }
      })
      .catch((err) => {
        console.error("[alerts] sweep error", err);
      });
  };

  // First run shortly after boot (beri waktu Prisma / WA ready)
  setTimeout(tick, 20_000);
  g.__sheetvisionAlertWorkerTimer = setInterval(tick, intervalMs);
}
