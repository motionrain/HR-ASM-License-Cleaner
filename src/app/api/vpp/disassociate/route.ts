import { NextResponse } from "next/server";
import { disassociateSingleAppLicenses } from "@/lib/vpp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      token?: string;
      adamId?: string;
      pricingParam?: string;
      serialNumbers?: string[];
      clientUserIds?: string[];
    };

    if (!body.token || !body.token.trim()) {
      return NextResponse.json({ error: "Bitte eine gültige .vpptoken-Datei laden." }, { status: 400 });
    }
    if (!body.adamId || !body.adamId.trim()) {
      return NextResponse.json({ error: "Keine App (Adam-ID) zum Entziehen angegeben." }, { status: 400 });
    }

    const report = await disassociateSingleAppLicenses(body.token, {
      adamId: body.adamId,
      pricingParam: body.pricingParam,
      serialNumbers: body.serialNumbers,
      clientUserIds: body.clientUserIds,
    });

    return NextResponse.json(report);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unbekannter Fehler beim Entziehen der App-Lizenzen.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
