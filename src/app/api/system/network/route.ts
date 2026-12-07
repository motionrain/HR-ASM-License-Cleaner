import os from "os";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface AdapterEntry {
  name: string;
  address: string;
  url: string;
  isVirtual: boolean;
}

const VIRTUAL_ADAPTER_PATTERN =
  /vethernet|wsl|docker|hyper-v|virtualbox|vmware|loopback|tailscale|zerotier|hamachi|npcap|bluetooth|teredo|isatap/i;

function isPrivateIpv4(ip: string): boolean {
  if (ip.startsWith("192.168.")) return true;
  if (ip.startsWith("10.")) return true;
  if (ip.startsWith("172.")) {
    const second = Number(ip.split(".")[1] ?? "0");
    return second >= 16 && second <= 31;
  }
  return false;
}

function adapterPriority(entry: AdapterEntry): number {
  let score = 0;
  if (!entry.isVirtual) score += 100;
  if (isPrivateIpv4(entry.address)) score += 50;
  if (entry.address.startsWith("192.168.")) score += 20;
  if (entry.address.startsWith("10.")) score += 15;
  if (/ethernet|lan|wi-fi|wlan/i.test(entry.name)) score += 10;
  return score;
}

export async function GET() {
  const port = Number(process.env.PORT ?? "3145") || 3145;
  const lanMode = process.env.HR_LAN_MODE === "1";
  const hostname = os.hostname();

  const interfaces = os.networkInterfaces();
  const adapters: AdapterEntry[] = [];

  for (const [name, list] of Object.entries(interfaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family !== "IPv4" || info.internal) continue;
      if (info.address.startsWith("169.254.") || info.address.startsWith("127.")) continue;
      adapters.push({
        name,
        address: info.address,
        url: `http://${info.address}:${port}`,
        isVirtual: VIRTUAL_ADAPTER_PATTERN.test(name),
      });
    }
  }

  adapters.sort((a, b) => adapterPriority(b) - adapterPriority(a) || a.address.localeCompare(b.address));

  // Bevorzuge reale Adapter; falls alle als virtuell erkannt wurden, alle anzeigen
  const nonVirtual = adapters.filter((a) => !a.isVirtual);
  const preferred = nonVirtual.length > 0 ? nonVirtual : adapters;
  const lanUrls = Array.from(new Set(preferred.map((a) => a.url)));

  return NextResponse.json({
    lanMode,
    port,
    hostname,
    localUrl: `http://localhost:${port}`,
    hostnameUrl: `http://${hostname}:${port}`,
    lanUrls,
    adapters: preferred,
  });
}
