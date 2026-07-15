/**
 * CLI: jalankan satu kali sweep threshold → WhatsApp.
 *   npm run alerts:threshold
 */
import { loadEnvFile, buildDatabaseUrl } from "./load-env.mjs";

loadEnvFile();
process.env.DATABASE_URL = buildDatabaseUrl().url;

async function main() {
  const { runThresholdAlertSweep } = await import("../src/lib/threshold-alert-worker");
  const stats = await runThresholdAlertSweep();
  console.log(JSON.stringify(stats, null, 2));
  if (stats.failed > 0 && stats.notified === 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
