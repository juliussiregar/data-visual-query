/**
 * Client for Simple WhatsApp API (whatsapp-web.js gateway).
 * Docs: http://103.127.96.127:3001/docs  (OpenAPI: /doc)
 */

const DEFAULT_BASE = "http://103.127.96.127:3001";

export function getWhatsAppApiBaseUrl(): string {
  return (process.env.WHATSAPP_API_BASE_URL ?? DEFAULT_BASE).replace(/\/$/, "");
}

/** Normalize to digits with country code 62… (08… → 628…). */
export function normalizeWhatsAppPhone(raw: string): string | null {
  let digits = raw.replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (!digits) return null;
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  if (!digits.startsWith("62") || digits.length < 10) return null;
  return digits;
}

export function parseWhatsAppPhones(raw: string | string[] | undefined): string[] {
  const parts = Array.isArray(raw)
    ? raw
    : (raw ?? "")
        .split(/[,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const normalized = normalizeWhatsAppPhone(part);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

export interface WhatsAppStatus {
  ready: boolean;
  state?: string;
  message?: string;
}

export async function getWhatsAppStatus(): Promise<WhatsAppStatus> {
  const base = getWhatsAppApiBaseUrl();
  const res = await fetch(`${base}/whatsapp/status`, {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    return { ready: false, message: `Status HTTP ${res.status}` };
  }
  const json = (await res.json()) as WhatsAppStatus;
  return {
    ready: Boolean(json.ready),
    state: json.state,
    message: json.message,
  };
}

export interface SendWhatsAppResult {
  phoneNumber: string;
  ok: boolean;
  error?: string;
}

export async function sendWhatsAppText(
  phoneNumber: string,
  message: string
): Promise<SendWhatsAppResult> {
  const normalized = normalizeWhatsAppPhone(phoneNumber);
  if (!normalized) {
    return { phoneNumber, ok: false, error: "Nomor tidak valid" };
  }
  if (!message.trim()) {
    return { phoneNumber: normalized, ok: false, error: "Pesan kosong" };
  }

  const base = getWhatsAppApiBaseUrl();
  try {
    const res = await fetch(`${base}/whatsapp/send-message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phoneNumber: normalized, message }),
      signal: AbortSignal.timeout(30_000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      message?: string;
      error?: string;
    };
    if (!res.ok || json.success === false) {
      return {
        phoneNumber: normalized,
        ok: false,
        error: json.error ?? json.message ?? `HTTP ${res.status}`,
      };
    }
    return { phoneNumber: normalized, ok: true };
  } catch (err) {
    return {
      phoneNumber: normalized,
      ok: false,
      error: err instanceof Error ? err.message : "Gagal kirim WhatsApp",
    };
  }
}

export async function sendWhatsAppToMany(
  phoneNumbers: string[],
  message: string
): Promise<SendWhatsAppResult[]> {
  const phones = parseWhatsAppPhones(phoneNumbers);
  const results: SendWhatsAppResult[] = [];
  for (const phone of phones) {
    results.push(await sendWhatsAppText(phone, message));
  }
  return results;
}
