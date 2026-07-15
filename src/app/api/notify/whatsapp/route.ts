import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import {
  getWhatsAppStatus,
  parseWhatsAppPhones,
  sendWhatsAppToMany,
} from "@/lib/whatsapp-client";

export const dynamic = "force-dynamic";

/**
 * Proxy ke Simple WhatsApp API.
 * Spec: GET/POST via WHATSAPP_API_BASE_URL (default http://103.127.96.127:3001)
 * Send: POST /whatsapp/send-message { phoneNumber, message }
 */
export async function GET(request: NextRequest) {
  try {
    await requireSessionUser(request);
    const status = await getWhatsAppStatus();
    return NextResponse.json(status);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { ready: false, message: error instanceof Error ? error.message : "Status gagal" },
      { status: 502 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireSessionUser(request);
    const body = (await request.json()) as {
      phoneNumbers?: string[] | string;
      phoneNumber?: string;
      message?: string;
    };

    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) {
      return NextResponse.json({ error: "message wajib diisi" }, { status: 400 });
    }

    const phones = parseWhatsAppPhones(
      body.phoneNumbers ?? body.phoneNumber ?? []
    );
    if (phones.length === 0) {
      return NextResponse.json(
        { error: "Minimal satu phoneNumber / phoneNumbers valid (08… atau 62…)" },
        { status: 400 }
      );
    }

    const status = await getWhatsAppStatus();
    if (!status.ready) {
      return NextResponse.json(
        {
          error: "WhatsApp client belum ready — scan QR di gateway dulu",
          status,
        },
        { status: 503 }
      );
    }

    const results = await sendWhatsAppToMany(phones, message);
    const okCount = results.filter((r) => r.ok).length;
    return NextResponse.json({
      success: okCount > 0,
      sent: okCount,
      failed: results.length - okCount,
      results,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[POST /api/notify/whatsapp]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal kirim WhatsApp" },
      { status: 502 }
    );
  }
}
