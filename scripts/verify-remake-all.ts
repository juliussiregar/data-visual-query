/**
 * Evaluasi gabungan Fase 0–3 (semua script verify remake).
 */
import { spawnSync } from "node:child_process";

const scripts = [
  "verify:remake-eval",
  "verify:remake-phase1",
  "verify:remake-phase1b",
  "verify:remake-phase1c",
  "verify:remake-phase2",
  "verify:remake-phase3",
];

let failed = 0;

console.log("=== Evaluasi Total Remake (Fase 0–3) ===\n");

for (const script of scripts) {
  console.log(`▶ npm run ${script}`);
  const result = spawnSync("npm", ["run", script], {
    stdio: "inherit",
    shell: false,
  });
  if (result.status !== 0) {
    failed += 1;
    console.error(`\n✗ Gagal: ${script}\n`);
  } else {
    console.log("");
  }
}

console.log("=== Ringkasan Total ===");
if (failed > 0) {
  console.log(`Gagal: ${failed}/${scripts.length} suite`);
  process.exit(1);
}
console.log(`✅ Semua ${scripts.length} suite lulus`);
console.log("\nBelum tercakup otomatis: RBAC (Fase 5), WhatsApp (Fase 6), galeri penuh (Fase 4).");
