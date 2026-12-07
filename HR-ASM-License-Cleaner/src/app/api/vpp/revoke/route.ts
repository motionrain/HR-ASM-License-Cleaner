import { NextResponse } from "next/server";
import { revokeAllVppLicenses } from "@/lib/vpp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const { token } = (await request.json()) as { token?: string };
    if (!token || !token.trim()) {
      return NextResponse.json({ error: "Bitte eine gültige .vpptoken-Datei laden." }, { status: 400 });
    }

    const report = await revokeAllVppLicenses(token);
    return NextResponse.json(report);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler beim Lizenzentzug.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
