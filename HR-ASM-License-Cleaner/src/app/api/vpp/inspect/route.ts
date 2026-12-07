import { NextResponse } from "next/server";
import { fetchVppSnapshot } from "@/lib/vpp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    const { token } = (await request.json()) as { token?: string };
    if (!token || !token.trim()) {
      return NextResponse.json({ error: "Bitte eine gültige .vpptoken-Datei laden." }, { status: 400 });
    }

    const snapshot = await fetchVppSnapshot(token);
    return NextResponse.json(snapshot);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler beim Abrufen der VPP-Daten.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
