/**
 * Kirim pesan uji ke WhatsApp gateway.
 *   npm run alerts:test-wa
 *   ALERT_TEST_PHONE=082218882565 npm run alerts:test-wa
 */
import { loadEnvFile } from "./load-env.mjs";

loadEnvFile();

async function main() {
  const {
    sendWhatsAppText,
    getWhatsAppStatus,
    normalizeWhatsAppPhone,
  } = await import("../src/lib/whatsapp-client");
  const { formatThresholdWhatsAppTestMessage } = await import(
    "../src/lib/threshold-alert-notify"
  );

  const phone =
    process.env.ALERT_TEST_PHONE?.trim() ||
    process.env.ALERT_DEFAULT_WHATSAPP_PHONES?.split(/[,;\s]+/)[0]?.trim() ||
    "082218882565";

  console.log("normalized:", normalizeWhatsAppPhone(phone));
  const status = await getWhatsAppStatus();
  console.log("status:", status);
  if (!status.ready) {
    console.error("Gateway belum ready — scan QR di", process.env.WHATSAPP_API_BASE_URL);
    process.exitCode = 1;
    return;
  }

  const message = formatThresholdWhatsAppTestMessage({
    projectName: "Vision Analytics",
    phone,
  });
  const result = await sendWhatsAppText(phone, message);
  console.log("send:", result);
  if (!result.ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
