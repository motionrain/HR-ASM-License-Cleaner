"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import type { RevokeReport, VerificationStatus, VppAssetView, VppSnapshot } from "@/lib/vpp";

type SortField = "name" | "total" | "assigned" | "available" | "status";
type SortDirection = "asc" | "desc";

interface NetworkInfo {
  lanMode: boolean;
  port: number;
  hostname: string;
  localUrl: string;
  hostnameUrl: string;
  lanUrls: string[];
  adapters: Array<{ name: string; address: string; url: string; isVirtual: boolean }>;
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback unten
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function formatDate(iso: string | null) {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatNumber(n: number) {
  return n.toLocaleString("de-DE");
}

function escapeCsvCell(val: string | number | boolean) {
  return `"${String(val).replace(/"/g, '""')}"`;
}

function triggerCsvDownload(filename: string, lines: string[]) {
  const csv = "\uFEFF" + lines.join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function fileTimestamp() {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
}

function computeClientVerificationStatus(snap: VppSnapshot): VerificationStatus {
  if (snap.summary.assignedLicenses === 0 && snap.summary.activeAssignments === 0) {
    return "CLEAN";
  }
  if (
    snap.summary.revocableAssignedLicenses === 0 &&
    snap.summary.irrevocableAssignedCount > 0
  ) {
    return "CLEAN_EXCEPT_IRREVOCABLE";
  }
  return "PENDING_OR_REMAINING";
}

export default function HrAsmLicenseCleanerPage() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [token, setToken] = useState<string>("");
  const [snapshot, setSnapshot] = useState<VppSnapshot | null>(null);
  const [report, setReport] = useState<RevokeReport | null>(null);

  const [loadingInspect, setLoadingInspect] = useState(false);
  const [loadingRevoke, setLoadingRevoke] = useState(false);
  const [disassociatingAdamId, setDisassociatingAdamId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filter & Sortierung
  const [search, setSearch] = useState("");
  const [onlyAssigned, setOnlyAssigned] = useState(false);
  const [sortField, setSortField] = useState<SortField>("assigned");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");

  // App-Detailansicht & gezielter Einzelentzug
  const [expandedAdamId, setExpandedAdamId] = useState<string | null>(null);
  const [deviceSearch, setDeviceSearch] = useState("");
  const [selectedSerials, setSelectedSerials] = useState<string[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [confirmSingleAction, setConfirmSingleAction] = useState<"selected" | "all" | null>(null);

  // Komplett-Reset Absicherung
  const [mdmConfirmed, setMdmConfirmed] = useState(false);
  const [confirmWord, setConfirmWord] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  // Büro-LAN Netzwerkstatus & Link-Kopieren
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [selectedLanUrl, setSelectedLanUrl] = useState<string>("");
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/system/network", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NetworkInfo | null) => {
        if (!active || !data) return;
        setNetworkInfo(data);
        if (data.lanUrls.length > 0) {
          setSelectedLanUrl(data.lanUrls[0]);
        } else {
          setSelectedLanUrl(data.hostnameUrl);
        }
      })
      .catch(() => {
        // Optional
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCopyShareUrl(url: string) {
    if (!url) return;
    const ok = await copyTextWithFallback(url);
    if (ok) {
      setCopiedUrl(url);
      window.setTimeout(() => {
        setCopiedUrl((prev) => (prev === url ? null : prev));
      }, 2200);
    }
  }

  async function inspectToken(rawToken: string, updateActiveReport = false) {
    setLoadingInspect(true);
    setError(null);
    try {
      const res = await fetch("/api/vpp/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: rawToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Fehler bei der Abfrage.");
      const nextSnap = data as VppSnapshot;
      setSnapshot(nextSnap);

      if (updateActiveReport && report) {
        const afterMap = new Map(nextSnap.assets.map((a) => [a.adamId, a]));
        const updatedDiffs = report.diffs.map((row) => {
          const afterAsset = afterMap.get(row.adamId);
          const assignedAfter = afterAsset?.assignedCount ?? 0;
          return {
            ...row,
            assignedAfter,
            freedLicenses: Math.max(0, row.assignedBefore - assignedAfter),
          };
        });
        const totalFreed = updatedDiffs.reduce((sum, d) => sum + d.freedLicenses, 0);

        const nextStatus: VerificationStatus =
          report.mode === "SINGLE_APP_DISASSOCIATE"
            ? updatedDiffs.every((d) => d.assignedAfter <= Math.max(0, d.assignedBefore - report.totalAssignedBefore))
              ? "CLEAN"
              : "PENDING_OR_REMAINING"
            : computeClientVerificationStatus(nextSnap);

        setReport({
          ...report,
          verifiedAt: nextSnap.fetchedAt,
          connection: nextSnap.connection,
          verificationStatus: nextStatus,
          totalFreedLicenses: totalFreed,
          remainingAssignedLicenses:
            report.mode === "SINGLE_APP_DISASSOCIATE"
              ? updatedDiffs[0]?.assignedAfter ?? 0
              : nextSnap.summary.assignedLicenses,
          remainingRevocableLicenses:
            report.mode === "SINGLE_APP_DISASSOCIATE"
              ? updatedDiffs[0]?.assignedAfter ?? 0
              : nextSnap.summary.revocableAssignedLicenses,
          remainingIrrevocableLicenses:
            report.mode === "SINGLE_APP_DISASSOCIATE"
              ? 0
              : nextSnap.summary.irrevocableAssignedCount,
          diffs: updatedDiffs,
          afterSnapshot: nextSnap,
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unbekannter Fehler");
    } finally {
      setLoadingInspect(false);
    }
  }

  async function handleFile(file: File) {
    const content = (await file.text()).trim();
    if (!content) {
      setError("Die gewählte Datei ist leer.");
      return;
    }
    setFileName(file.name);
    setToken(content);
    setReport(null);
    setExpandedAdamId(null);
    setSelectedSerials([]);
    setSelectedUserIds([]);
    setConfirmSingleAction(null);
    setMdmConfirmed(false);
    setConfirmWord("");
    await inspectToken(content, false);
  }

  function clearSession() {
    setFileName(null);
    setToken("");
    setSnapshot(null);
    setReport(null);
    setError(null);
    setSearch("");
    setExpandedAdamId(null);
    setDeviceSearch("");
    setSelectedSerials([]);
    setSelectedUserIds([]);
    setConfirmSingleAction(null);
    setMdmConfirmed(false);
    setConfirmWord("");
  }

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "name" ? "asc" : "desc");
    }
  }

  function toggleExpandAsset(asset: VppAssetView) {
    if (expandedAdamId === asset.adamId) {
      setExpandedAdamId(null);
      setSelectedSerials([]);
      setSelectedUserIds([]);
      setDeviceSearch("");
      setConfirmSingleAction(null);
    } else {
      setExpandedAdamId(asset.adamId);
      setSelectedSerials([]);
      setSelectedUserIds([]);
      setDeviceSearch("");
      setConfirmSingleAction(null);
    }
  }

  function toggleSerialSelection(sn: string) {
    setConfirmSingleAction(null);
    setSelectedSerials((prev) =>
      prev.includes(sn) ? prev.filter((item) => item !== sn) : [...prev, sn]
    );
  }

  function toggleUserSelection(uid: string) {
    setConfirmSingleAction(null);
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((item) => item !== uid) : [...prev, uid]
    );
  }

  async function handleRevokeAll() {
    if (!token || !mdmConfirmed || confirmWord.trim().toUpperCase() !== "RESET") return;
    setLoadingRevoke(true);
    setError(null);
    try {
      const res = await fetch("/api/vpp/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Fehler beim Lizenzentzug.");
      const revokeReport = data as RevokeReport;
      setReport(revokeReport);
      setSnapshot(revokeReport.afterSnapshot);
      setExpandedAdamId(null);
      setSelectedSerials([]);
      setSelectedUserIds([]);
      setConfirmWord("");
      setMdmConfirmed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unbekannter Fehler beim Reset");
    } finally {
      setLoadingRevoke(false);
    }
  }

  async function handleDisassociateSingleApp(asset: VppAssetView, scope: "selected" | "all") {
    if (!token || !asset.isRevocable) return;
    const serialsToDrop = scope === "all" ? asset.assignedSerialNumbers : selectedSerials;
    const usersToDrop = scope === "all" ? asset.assignedClientUserIds : selectedUserIds;

    if (serialsToDrop.length === 0 && usersToDrop.length === 0) return;

    setDisassociatingAdamId(asset.adamId);
    setError(null);
    setConfirmSingleAction(null);

    try {
      const res = await fetch("/api/vpp/disassociate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          adamId: asset.adamId,
          pricingParam: asset.pricingParam,
          serialNumbers: serialsToDrop,
          clientUserIds: usersToDrop,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Fehler beim Entziehen der App-Lizenzen.");
      const singleReport = data as RevokeReport;
      setReport(singleReport);
      setSnapshot(singleReport.afterSnapshot);
      setSelectedSerials([]);
      setSelectedUserIds([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unbekannter Fehler beim Einzelentzug");
    } finally {
      setDisassociatingAdamId(null);
    }
  }

  // CSV-Export 1: Komplette Zuweisungsliste (App <-> Seriennummer / User-ID)
  function downloadAssignmentsCsv() {
    if (!snapshot) return;
    const header = [
      "App / Inhalt",
      "Adam-ID",
      "Produkttyp",
      "PricingParam",
      "Widerrufbar",
      "Zuweisungstyp",
      "Seriennummer / Benutzer-ID",
      "Organisation",
      "Standort",
      "Stand",
    ];
    const rows: string[] = [];
    const org = snapshot.connection.orgName ?? "-";
    const loc = snapshot.connection.locationName ?? "-";
    const ts = formatDate(snapshot.fetchedAt);

    for (const asset of snapshot.assets) {
      for (const sn of asset.assignedSerialNumbers) {
        rows.push(
          [
            asset.name,
            asset.adamId,
            asset.productType,
            asset.pricingParam,
            asset.isRevocable ? "Ja" : "Nein",
            "Gerät (Seriennummer)",
            sn,
            org,
            loc,
            ts,
          ]
            .map(escapeCsvCell)
            .join(";")
        );
      }
      for (const uid of asset.assignedClientUserIds) {
        rows.push(
          [
            asset.name,
            asset.adamId,
            asset.productType,
            asset.pricingParam,
            asset.isRevocable ? "Ja" : "Nein",
            "Benutzer (ClientUserId)",
            uid,
            org,
            loc,
            ts,
          ]
            .map(escapeCsvCell)
            .join(";")
        );
      }
    }

    triggerCsvDownload(`HR-ASM-Zuweisungen-Geraete-${fileTimestamp()}.csv`, [
      header.map(escapeCsvCell).join(";"),
      ...rows,
    ]);
  }

  // CSV-Export 2: App-Bestandsübersicht (inkl. aller zugewiesenen Seriennummern)
  function downloadInventoryCsv() {
    if (!snapshot) return;
    const header = [
      "App / Inhalt",
      "Adam-ID",
      "Produkttyp",
      "Gesamt",
      "Verwendet",
      "Frei",
      "Widerrufbar",
      "Zugewiesene Seriennummern",
      "Zugewiesene Benutzer-IDs",
    ];
    const rows = sortedAndFilteredAssets.map((a) =>
      [
        a.name,
        a.adamId,
        a.productType,
        a.isUnlimited ? "Unbegrenzt" : a.totalCount,
        a.assignedCount,
        a.isUnlimited ? "Unbegrenzt" : a.availableCount,
        a.isRevocable ? "Ja" : "Nein",
        a.assignedSerialNumbers.join(", "),
        a.assignedClientUserIds.join(", "),
      ]
        .map(escapeCsvCell)
        .join(";")
    );

    triggerCsvDownload(`HR-ASM-Lizenzbestand-${fileTimestamp()}.csv`, [
      header.map(escapeCsvCell).join(";"),
      ...rows,
    ]);
  }

  // CSV-Export 3: Zuweisungen einer einzelnen App
  function downloadSingleAppCsv(asset: VppAssetView) {
    if (!snapshot) return;
    const header = ["App / Inhalt", "Adam-ID", "Zuweisungstyp", "Seriennummer / Benutzer-ID", "Standort", "Stand"];
    const loc = snapshot.connection.locationName ?? "-";
    const ts = formatDate(snapshot.fetchedAt);
    const rows = [
      ...asset.assignedSerialNumbers.map((sn) =>
        [asset.name, asset.adamId, "Gerät (Seriennummer)", sn, loc, ts].map(escapeCsvCell).join(";")
      ),
      ...asset.assignedClientUserIds.map((uid) =>
        [asset.name, asset.adamId, "Benutzer (ClientUserId)", uid, loc, ts].map(escapeCsvCell).join(";")
      ),
    ];
    const safeName = asset.name.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40);
    triggerCsvDownload(`HR-ASM-App-${safeName}-${asset.adamId}-${fileTimestamp()}.csv`, [
      header.map(escapeCsvCell).join(";"),
      ...rows,
    ]);
  }

  function downloadReportJson() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `HR-ASM-License-Cleaner-Nachweis-${fileTimestamp()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadReportCsv() {
    if (!report) return;
    const metaRows = [
      ["HR ASM License Cleaner - Entzugsnachweis", "© Hans Richter 2026"],
      ["Vorgang", report.mode === "SINGLE_APP_DISASSOCIATE" ? `Einzelentzug: ${report.targetAppName ?? report.targetAdamId}` : "Komplett-Reset (alle widerrufbaren Lizenzen)"],
      ["Organisation", report.connection.orgName ?? "-"],
      ["Standort", report.connection.locationName ?? "-"],
      ["Standort-ID", report.connection.locationId ?? "-"],
      ["Verbundenes MDM", report.connection.detectedMdmLabel ?? report.connection.mdmName ?? "Keines / unbekannt"],
      ["Token-Fingerprint", report.connection.tokenFingerprint],
      ["Ausgefuehrt am", formatDate(report.executedAt)],
      ["Verifiziert am", formatDate(report.verifiedAt)],
      ["Verifizierungsstatus", report.verificationStatus],
      ["Freigegebene Lizenzen", report.totalFreedLicenses],
      ["Rest belegt", report.remainingAssignedLicenses],
      [],
    ].map((cols) => cols.map(escapeCsvCell).join(";"));

    const header = ["Adam-ID", "App / Inhalt", "Widerrufbar", "Gesamt", "Vorher belegt", "Entfernt", "Rest belegt"];
    const rows = report.diffs.map((r) =>
      [
        r.adamId,
        r.name,
        r.isRevocable ? "Ja" : "Nein",
        r.isUnlimited ? "Unbegrenzt" : r.totalCount,
        r.assignedBefore,
        r.freedLicenses,
        r.assignedAfter,
      ]
        .map(escapeCsvCell)
        .join(";")
    );
    triggerCsvDownload(`HR-ASM-License-Cleaner-Nachweis-${fileTimestamp()}.csv`, [
      ...metaRows,
      header.map(escapeCsvCell).join(";"),
      ...rows,
    ]);
  }

  const sortedAndFilteredAssets = useMemo(() => {
    if (!snapshot) return [];
    const q = search.trim().toLowerCase();
    const filtered = snapshot.assets.filter((a) => {
      if (onlyAssigned && a.assignedCount === 0) return false;
      if (!q) return true;
      const matchesMeta = a.name.toLowerCase().includes(q) || a.adamId.includes(q);
      const matchesDevice =
        a.assignedSerialNumbers.some((sn) => sn.toLowerCase().includes(q)) ||
        a.assignedClientUserIds.some((uid) => uid.toLowerCase().includes(q));
      return matchesMeta || matchesDevice;
    });

    const factor = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "name") {
        cmp = a.name.localeCompare(b.name, "de", { sensitivity: "base" });
      } else if (sortField === "total") {
        const va = a.isUnlimited ? Number.MAX_SAFE_INTEGER : a.totalCount;
        const vb = b.isUnlimited ? Number.MAX_SAFE_INTEGER : b.totalCount;
        cmp = va - vb;
      } else if (sortField === "assigned") {
        cmp = a.assignedCount - b.assignedCount;
      } else if (sortField === "available") {
        const va = a.isUnlimited ? Number.MAX_SAFE_INTEGER : a.availableCount;
        const vb = b.isUnlimited ? Number.MAX_SAFE_INTEGER : b.availableCount;
        cmp = va - vb;
      } else if (sortField === "status") {
        cmp = Number(a.isRevocable) - Number(b.isRevocable);
      }

      if (cmp !== 0) return cmp * factor;
      return a.name.localeCompare(b.name, "de", { sensitivity: "base" });
    });
  }, [snapshot, search, onlyAssigned, sortField, sortDir]);

  const busy = loadingInspect || loadingRevoke || disassociatingAdamId !== null;

  const canReset =
    Boolean(snapshot) &&
    (snapshot?.summary.activeAssignments ?? 0) > 0 &&
    mdmConfirmed &&
    confirmWord.trim().toUpperCase() === "RESET" &&
    !busy;

  const conn = snapshot?.connection ?? null;
  const hasMdmBinding = Boolean(
    conn &&
      (conn.mdmName ||
        conn.mdmId ||
        conn.clientContextRaw ||
        conn.hasActiveNotifications)
  );

  return (
    <main className="p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Druckkopf (nur im PDF/Ausdruck sichtbar) */}
        <div className="hidden print-only border-b border-slate-300 pb-4 mb-4">
          <div className="flex items-center justify-between">
            <img src="/logo-light.svg" alt="HR ASM License Cleaner" className="h-14 w-auto" />
            <div className="text-right text-xs text-slate-600">
              <div className="font-bold text-slate-900 text-sm">VPP-Lizenz-Entzugsnachweis</div>
              <div>Erstellt: {formatDate(new Date().toISOString())}</div>
            </div>
          </div>
        </div>

        {/* Header mit Markenlogo (Bildschirm) */}
        <header className="no-print flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-4">
            <img
              src="/logo.svg"
              alt="HR ASM License Cleaner"
              className="h-14 md:h-16 w-auto select-none"
            />
          </div>
          {token && (
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => inspectToken(token, Boolean(report))}
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 disabled:opacity-50 text-sm font-medium text-sky-300 border border-sky-500/40 transition cursor-pointer"
              >
                {loadingInspect ? "Lade von Apple..." : "Stand neu abrufen"}
              </button>
              <button
                onClick={clearSession}
                disabled={busy}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-sm font-medium text-slate-300 border border-slate-700 transition cursor-pointer"
              >
                Token leeren
              </button>
            </div>
          )}
        </header>

        {/* Büro-LAN Link-Leiste */}
        {networkInfo && (
          <section
            className={`no-print rounded-xl border px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
              networkInfo.lanMode
                ? "border-emerald-500/35 bg-emerald-950/20"
                : "border-slate-800 bg-slate-900/50"
            }`}
          >
            {networkInfo.lanMode ? (
              <>
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Büro-LAN aktiv
                  </span>
                  <span className="text-slate-300">
                    Link zum Teilen im Büro:
                  </span>
                  {networkInfo.adapters.length > 1 ? (
                    <select
                      value={selectedLanUrl}
                      onChange={(e) => setSelectedLanUrl(e.target.value)}
                      className="px-2.5 py-1 rounded-md bg-slate-950 border border-slate-700 text-sky-300 font-mono text-xs focus:outline-none focus:border-sky-400"
                    >
                      {networkInfo.adapters.map((ad) => (
                        <option key={ad.url} value={ad.url}>
                          {ad.url} ({ad.name})
                        </option>
                      ))}
                      <option value={networkInfo.hostnameUrl}>
                        {networkInfo.hostnameUrl} (PC-Name)
                      </option>
                    </select>
                  ) : (
                    <code className="px-2.5 py-1 rounded-md bg-slate-950 border border-slate-800 text-sky-300 font-mono select-all">
                      {selectedLanUrl || networkInfo.hostnameUrl}
                    </code>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyShareUrl(selectedLanUrl || networkInfo.hostnameUrl)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    {copiedUrl === (selectedLanUrl || networkInfo.hostnameUrl)
                      ? "Link kopiert ✓"
                      : "Büro-Link kopieren"}
                  </button>
                  {selectedLanUrl && selectedLanUrl !== networkInfo.hostnameUrl && (
                    <button
                      type="button"
                      onClick={() => void handleCopyShareUrl(networkInfo.hostnameUrl)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 border border-slate-700 transition cursor-pointer"
                      title={`Hostname-Link kopieren: ${networkInfo.hostnameUrl}`}
                    >
                      {copiedUrl === networkInfo.hostnameUrl ? "PC-Link kopiert ✓" : "PC-Name-Link"}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 w-full text-xs text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-medium">
                    Nur lokal (127.0.0.1)
                  </span>
                  <span>
                    Nur auf diesem PC erreichbar. Zum Teilen im Büro starte{" "}
                    <code className="text-sky-300">start-buero-lan.bat</code> (Desktop-Icon{" "}
                    <strong className="text-slate-200">HR ASM License Cleaner (LAN)</strong>).
                  </span>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Token Upload / Drag & Drop */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void handleFile(dropped);
          }}
          className={`no-print rounded-xl border-2 border-dashed p-6 transition text-center ${
            isDragging
              ? "border-sky-400 bg-sky-950/30"
              : "border-slate-700 bg-slate-900/60 hover:border-slate-500"
          }`}
        >
          <input
            id="vpp-file-input"
            type="file"
            accept=".vpptoken,text/plain"
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) void handleFile(selected);
              e.target.value = "";
            }}
          />
          <label htmlFor="vpp-file-input" className="cursor-pointer block space-y-2">
            <div className="text-base font-semibold text-slate-100">
              {fileName
                ? `Geladener Token: ${fileName} (Klicken oder neue Datei ablegen zum Wechseln)`
                : ".vpptoken-Datei aus dem Apple School Manager hier ablegen oder auswählen"}
            </div>
            <p className="text-xs text-slate-400">
              Lokal &amp; rein lesend beim Laden: Der Token wird nicht gespeichert und nur direkt über Apples offizielle VPP-API v2 geprüft.
            </p>
          </label>
        </section>

        {/* Fehlermeldung */}
        {error && (
          <div className="no-print rounded-xl border border-red-500/40 bg-red-950/50 p-4 text-sm text-red-200">
            <strong className="block mb-1">Fehler bei der Verarbeitung</strong>
            {error}
          </div>
        )}

        {/* Ladeanzeige */}
        {loadingInspect && !snapshot && (
          <div className="no-print rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-300">
            Verbinde mit Apple VPP-API v2 und lese Token-Verbindung, MDM-Kontext, Lizenzen, Seriennummern sowie App-Namen aus...
          </div>
        )}

        {/* Hauptbereich wenn Token geladen */}
        {snapshot && conn && (
          <>
            {/* 1. TOKEN-VERBINDUNG & MDM-DETAILS */}
            <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 space-y-4 print-card">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800/80 pb-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base font-bold text-slate-100 print-strong">
                    Token-Verbindung &amp; Zuordnung
                  </h2>
                  {hasMdmBinding ? (
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/40 font-medium">
                      Mit MDM verknüpft{conn.detectedMdmLabel ? `: ${conn.detectedMdmLabel}` : ""}
                    </span>
                  ) : (
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 font-medium">
                      Kein aktives MDM gemeldet
                    </span>
                  )}
                </div>
                <span className="text-xs text-slate-400 print-muted">
                  Abgerufen: {formatDate(snapshot.fetchedAt)}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-1.5 print-card">
                  <div className="text-[11px] uppercase tracking-wider text-sky-400 font-semibold">
                    Apple School Manager
                  </div>
                  <div className="text-sm font-bold text-slate-100 print-strong">
                    {conn.orgName ?? "Unbekannte Organisation"}
                  </div>
                  <InfoRow label="Standort" value={conn.locationName} />
                  <InfoRow label="Standort-ID" value={conn.locationId} mono />
                  <InfoRow label="Store / Land" value={conn.countryCode} />
                  {conn.defaultPlatform && <InfoRow label="Plattform" value={conn.defaultPlatform} />}
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-1.5 print-card">
                  <div className="text-[11px] uppercase tracking-wider text-amber-400 font-semibold">
                    Verbundenes MDM
                  </div>
                  <div className="text-sm font-bold text-slate-100 print-strong">
                    {conn.detectedMdmLabel ?? conn.mdmName ?? "Kein MDM hinterlegt"}
                  </div>
                  {conn.mdmName && conn.mdmName !== conn.detectedMdmLabel && (
                    <InfoRow label="MDM-Name" value={conn.mdmName} />
                  )}
                  <InfoRow label="MDM-ID" value={conn.mdmId} mono />
                  {conn.mdmMetadata && <InfoRow label="MDM-Info" value={conn.mdmMetadata} />}
                  {conn.clientContextParsed ? (
                    <div className="pt-1 border-t border-slate-800/80 space-y-1">
                      {Object.entries(conn.clientContextParsed).map(([k, v]) => (
                        <InfoRow key={k} label={k} value={v} mono />
                      ))}
                    </div>
                  ) : (
                    <InfoRow label="Client-Kontext" value={conn.clientContextRaw} mono />
                  )}
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-1.5 print-card">
                  <div className="text-[11px] uppercase tracking-wider text-purple-400 font-semibold">
                    MDM-Sync &amp; Webhooks
                  </div>
                  <div className="text-sm font-bold text-slate-100 print-strong">
                    {conn.hasActiveNotifications ? "Benachrichtigungen aktiv" : "Keine Webhooks aktiv"}
                  </div>
                  <InfoRow label="Webhook-URL" value={conn.notificationUrl} mono />
                  <InfoRow
                    label="Event-Typen"
                    value={conn.notificationTypes.length > 0 ? conn.notificationTypes.join(", ") : null}
                  />
                  {conn.organizationIdHash && (
                    <InfoRow label="Org-Hash" value={conn.organizationIdHash} mono />
                  )}
                  {conn.organizationId && (
                    <InfoRow label="Org-ID" value={conn.organizationId} mono />
                  )}
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-1.5 print-card">
                  <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
                    Token-Status
                  </div>
                  <div className="text-sm font-bold">
                    {conn.daysUntilExpiration === null ? (
                      <span className="text-slate-200 print-strong">Gültig</span>
                    ) : conn.daysUntilExpiration <= 0 ? (
                      <span className="text-red-400">Abgelaufen!</span>
                    ) : conn.daysUntilExpiration <= 30 ? (
                      <span className="text-amber-400">Läuft in {conn.daysUntilExpiration} Tagen ab</span>
                    ) : (
                      <span className="text-emerald-400 print-accent-green">
                        Noch {conn.daysUntilExpiration} Tage gültig
                      </span>
                    )}
                  </div>
                  <InfoRow label="Gültig bis" value={formatDate(conn.tokenExpirationDate)} />
                  <InfoRow label="Fingerprint" value={conn.tokenFingerprint} mono />
                  {conn.uId && <InfoRow label="Account-uId" value={conn.uId} mono />}
                  {fileName && <InfoRow label="Datei" value={fileName} />}
                </div>
              </div>

              {conn.rawClientConfig && (
                <details className="no-print text-xs text-slate-400">
                  <summary className="cursor-pointer hover:text-slate-200 font-medium">
                    Technische Rohdaten aus Apple /mdm/v2/client/config anzeigen (sensible Tokens ausgeblendet)
                  </summary>
                  <pre className="mt-2 p-3 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300 overflow-x-auto">
                    {JSON.stringify(conn.rawClientConfig, null, 2)}
                  </pre>
                </details>
              )}
            </section>

            {/* 2. LIZENZ-KENNZAHLEN (KPIs) */}
            <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 space-y-3 print-card">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-100 print-strong">
                  Lizenzbestand im Token
                </h2>
                {snapshot.summary.unlimitedAssetCount > 0 && (
                  <span className="text-xs text-sky-300 print-muted">
                    Enthält {snapshot.summary.unlimitedAssetCount} unbegrenzte Gratis-App(s) (∞) – separat gezählt
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <KpiCard
                  label="Apps / Inhalte"
                  value={formatNumber(snapshot.summary.assetCount)}
                  sub={
                    snapshot.summary.unlimitedAssetCount > 0
                      ? `${snapshot.summary.finiteAssetCount} begrenzt • ${snapshot.summary.unlimitedAssetCount} ∞`
                      : "Im Token enthalten"
                  }
                />
                <KpiCard
                  label="Lizenzen gesamt"
                  value={formatNumber(snapshot.summary.totalFiniteLicenses)}
                  sub={
                    snapshot.summary.unlimitedAssetCount > 0
                      ? `+ ${snapshot.summary.unlimitedAssetCount}× Unbegrenzt (∞)`
                      : "Begrenzte Lizenzen"
                  }
                />
                <KpiCard
                  label="Aktuell verwendet"
                  value={formatNumber(snapshot.summary.assignedLicenses)}
                  highlight={snapshot.summary.assignedLicenses > 0 ? "amber" : "emerald"}
                  sub={
                    snapshot.summary.assignedLicenses === 0
                      ? "0 Zuweisungen – Sauber"
                      : `${snapshot.summary.revocableAssignedLicenses} widerrufbar • ${snapshot.summary.irrevocableAssignedCount} fix`
                  }
                />
                <KpiCard
                  label="Frei verfügbar"
                  value={formatNumber(snapshot.summary.availableFiniteLicenses)}
                  sub={
                    snapshot.summary.unlimitedAssetCount > 0
                      ? "+ unbegrenzte Apps"
                      : "Sofort zuweisbar"
                  }
                />
                <KpiCard
                  label="Geräte / User-IDs"
                  value={`${formatNumber(snapshot.summary.uniqueSerialNumbers)} / ${formatNumber(snapshot.summary.uniqueClientUserIds)}`}
                  sub={`${formatNumber(snapshot.summary.activeAssignments)} Zuweisungen aktiv`}
                />
              </div>
            </section>

            {/* 3. OFFIZIELLE BESTÄTIGUNGS-KARTE & ENTZUGSPROTOKOLL (nach Komplett-Reset ODER Einzelentzug) */}
            {report && (
              <section
                className={`rounded-xl border p-5 space-y-4 print-card ${
                  report.verificationStatus === "PENDING_OR_REMAINING"
                    ? "border-amber-500/50 bg-amber-950/20"
                    : "border-emerald-500/50 bg-emerald-950/20"
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-lg font-bold ${
                        report.verificationStatus === "PENDING_OR_REMAINING"
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                          : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      }`}
                    >
                      {report.verificationStatus === "PENDING_OR_REMAINING" ? "!" : "✓"}
                    </div>
                    <div>
                      <h2
                        className={`text-lg font-bold ${
                          report.verificationStatus === "PENDING_OR_REMAINING"
                            ? "text-amber-300"
                            : "text-emerald-300 print-accent-green"
                        }`}
                      >
                        {report.mode === "SINGLE_APP_DISASSOCIATE"
                          ? report.verificationStatus === "CLEAN"
                            ? `Bestätigt: Einzellizenzen für „${report.targetAppName ?? report.targetAdamId}“ erfolgreich entzogen`
                            : `Einzelentzug für „${report.targetAppName ?? report.targetAdamId}“ übermittelt – Zähler wird geprüft`
                          : report.verificationStatus === "CLEAN"
                            ? "Bestätigt: Alle Lizenzen wurden vollständig entzogen (0 aktiv)"
                            : report.verificationStatus === "CLEAN_EXCEPT_IRREVOCABLE"
                              ? "Bestätigt: Alle widerrufbaren Lizenzen wurden vollständig entzogen"
                              : "Entzug an Apple übermittelt – Restbestand wird noch geprüft"}
                      </h2>
                      <p className="text-xs text-slate-300 print-muted mt-1">
                        Ausgeführt: <strong>{formatDate(report.executedAt)}</strong> • Letzte Apple-Prüfung:{" "}
                        <strong>{formatDate(report.verifiedAt)}</strong> •{" "}
                        <strong>{formatNumber(report.totalFreedLicenses)}</strong> Lizenzen freigegeben •{" "}
                        <strong>{report.revokedSerialNumbers.length}</strong> Seriennummern &amp;{" "}
                        <strong>{report.revokedClientUserIds.length}</strong> User-IDs bearbeitet
                      </p>
                      {report.mode === "FULL_REVOKE" &&
                        report.verificationStatus === "CLEAN_EXCEPT_IRREVOCABLE" && (
                          <p className="text-xs text-emerald-200/90 print-muted mt-1">
                            Die verbleibenden {report.remainingIrrevocableLicenses} Zuweisung(en) sind laut Apple dauerhaft nicht widerrufbar (z. B. gekaufte eBooks). Alle widerrufbaren App-Lizenzen stehen auf 0.
                          </p>
                        )}
                      {report.verificationStatus === "PENDING_OR_REMAINING" && (
                        <p className="text-xs text-amber-200 print-muted mt-1">
                          Apple aktualisiert die Zähler bei größeren Mengen gelegentlich 1–2 Minuten verzögert — oder ein verbundenes MDM hat die Lizenz direkt neu zugewiesen. Klicke rechts auf „Erneut verifizieren“.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="no-print flex flex-wrap gap-2 shrink-0">
                    {report.verificationStatus === "PENDING_OR_REMAINING" && (
                      <button
                        onClick={() => inspectToken(token, true)}
                        disabled={loadingInspect}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 transition cursor-pointer"
                      >
                        {loadingInspect ? "Prüfe..." : "Erneut verifizieren"}
                      </button>
                    )}
                    <button
                      onClick={() => window.print()}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white transition cursor-pointer"
                    >
                      Nachweis drucken / PDF
                    </button>
                    <button
                      onClick={downloadReportCsv}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition cursor-pointer"
                    >
                      CSV (Excel)
                    </button>
                    <button
                      onClick={downloadReportJson}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition cursor-pointer"
                    >
                      JSON
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {report.batches.map((b, idx) => (
                    <span
                      key={`${b.eventId ?? idx}`}
                      className={`text-xs px-2.5 py-1 rounded-md border font-mono ${
                        b.status === "COMPLETE" || b.status === "OK"
                          ? "border-emerald-500/40 bg-emerald-950/60 text-emerald-200 print-card"
                          : "border-amber-500/40 bg-amber-950/60 text-amber-200 print-card"
                      }`}
                    >
                      {b.type === "serialNumbers" ? "Seriennummern" : "User-IDs"}: {b.count} → {b.status}
                      {b.eventId ? ` (Event ${b.eventId.slice(0, 8)}…)` : ""}
                    </span>
                  ))}
                </div>

                {report.diffs.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/60 print-card">
                    <table className="w-full text-sm text-left print-table">
                      <thead className="text-xs uppercase text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3">App / Inhalt</th>
                          <th className="py-2.5 px-3 text-right">Vorher belegt</th>
                          <th className="py-2.5 px-3 text-right">Entfernt</th>
                          <th className="py-2.5 px-3 text-right">Rest belegt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {report.diffs.map((row) => (
                          <tr key={row.adamId}>
                            <td className="py-2 px-3 flex items-center gap-2.5">
                              {row.artworkUrl && (
                                <img
                                  src={row.artworkUrl}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-6 h-6 rounded"
                                />
                              )}
                              <div>
                                <div className="font-medium text-slate-100 print-strong">{row.name}</div>
                                <div className="text-xs text-slate-500 print-muted">Adam-ID: {row.adamId}</div>
                              </div>
                            </td>
                            <td className="py-2 px-3 text-right text-slate-300">
                              {formatNumber(row.assignedBefore)}
                            </td>
                            <td className="py-2 px-3 text-right font-semibold text-emerald-400 print-accent-green">
                              -{formatNumber(row.freedLicenses)}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-300">
                              {formatNumber(row.assignedAfter)}
                              {row.assignedAfter > 0 && !row.isRevocable && (
                                <span className="ml-1.5 text-[11px] text-amber-400">(nicht widerrufbar)</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {report.revokedSerialNumbers.length > 0 && (
                  <details className="text-xs text-slate-300 print-muted">
                    <summary className="cursor-pointer font-medium text-slate-200 print-strong hover:text-white">
                      Alle {report.revokedSerialNumbers.length} entkoppelten Seriennummern anzeigen
                    </summary>
                    <div className="mt-2 p-3 rounded-lg bg-slate-950 border border-slate-800 font-mono max-h-48 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-1.5 print-card">
                      {report.revokedSerialNumbers.map((sn) => (
                        <span key={sn}>{sn}</span>
                      ))}
                    </div>
                  </details>
                )}

                {report.revokedClientUserIds.length > 0 && (
                  <details className="text-xs text-slate-300 print-muted">
                    <summary className="cursor-pointer font-medium text-slate-200 print-strong hover:text-white">
                      Alle {report.revokedClientUserIds.length} entkoppelten Benutzer-IDs anzeigen
                    </summary>
                    <div className="mt-2 p-3 rounded-lg bg-slate-950 border border-slate-800 font-mono max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-3 gap-1.5 print-card">
                      {report.revokedClientUserIds.map((uid) => (
                        <span key={uid}>{uid}</span>
                      ))}
                    </div>
                  </details>
                )}
              </section>
            )}

            {/* 4. KOMPLETT-RESET (nur am Bildschirm) */}
            <section className="no-print rounded-xl border border-red-500/30 bg-red-950/15 p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-red-300">
                  Alle widerrufbaren Lizenzen bereinigen (Komplett-Reset)
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Sendet <code className="text-red-200">POST /mdm/v2/assets/revoke</code> für alle{" "}
                  <strong>{snapshot.summary.uniqueSerialNumbers}</strong> Seriennummern und{" "}
                  <strong>{snapshot.summary.uniqueClientUserIds}</strong> User-IDs.
                  {hasMdmBinding
                    ? ` Achtung: Dieser Token ist aktuell noch mit ${conn.detectedMdmLabel ?? conn.mdmName ?? "einem MDM"} verbunden — entferne dort vorher aktive App-Richtlinien/Auto-Deployments, sonst weist das MDM beim nächsten Sync erneut zu.`
                    : " Für den gezielten Entzug einzelner Apps klicke einfach unten auf die gewünschte App in der Tabelle."}
                </p>
              </div>

              {snapshot.summary.activeAssignments === 0 ? (
                <div className="flex items-center gap-2 text-sm text-emerald-400 font-semibold">
                  <span>✓</span>
                  <span>Dieser Token hat aktuell 0 aktive Zuweisungen und ist komplett sauber.</span>
                </div>
              ) : (
                <div className="space-y-3">
                  <label className="flex items-start gap-2.5 text-sm text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mdmConfirmed}
                      onChange={(e) => setMdmConfirmed(e.target.checked)}
                      className="mt-1 accent-red-500"
                    />
                    <span>
                      Aktive App-Richtlinien / Auto-Deployments im MDM{" "}
                      {conn.detectedMdmLabel ? `(${conn.detectedMdmLabel})` : ""} wurden entfernt oder der Token ist entkoppelt.
                    </span>
                  </label>

                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={confirmWord}
                      onChange={(e) => setConfirmWord(e.target.value)}
                      placeholder='Zur Bestätigung "RESET" eintippen'
                      className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm focus:outline-none focus:border-red-400 sm:w-72"
                    />
                    <button
                      onClick={handleRevokeAll}
                      disabled={!canReset}
                      className="px-5 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-sm font-semibold text-white transition cursor-pointer"
                    >
                      {loadingRevoke
                        ? "Entziehe Lizenzen bei Apple & warte auf Bestätigung..."
                        : `Alle ${formatNumber(snapshot.summary.revocableAssignedLicenses)} widerrufbaren Lizenzen bereinigen`}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* 5. AKTUELLE APP- & LIZENZ-ÜBERSICHT (Sortierbar, Klickbar für Geräte-Details & Einzelentzug, CSV-Export) */}
            <section className="no-print rounded-xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold">
                    Alle Apps &amp; Lizenzen im Token ({sortedAndFilteredAssets.length} von {snapshot.assets.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Spaltenköpfe zum Sortieren anklicken • Auf eine App klicken, um zugewiesene Seriennummern anzuzeigen oder einzelne App-Lizenzen zu entziehen
                  </p>
                </div>

                {/* CSV-Exporte der aktuellen Belegung */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={downloadAssignmentsCsv}
                    disabled={snapshot.summary.activeAssignments === 0}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 disabled:opacity-40 text-xs font-semibold text-emerald-300 border border-emerald-500/40 transition cursor-pointer"
                  >
                    CSV: Zuweisungen (App ↔ Seriennummer)
                  </button>
                  <button
                    onClick={downloadInventoryCsv}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition cursor-pointer"
                  >
                    CSV: Lizenzbestand
                  </button>
                </div>
              </div>

              {/* Filterleiste */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyAssigned}
                    onChange={(e) => setOnlyAssigned(e.target.checked)}
                    className="accent-sky-500"
                  />
                  Nur verwendete Apps zeigen
                </label>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="App, Adam-ID oder Seriennummer suchen..."
                  className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs focus:outline-none focus:border-sky-400 sm:w-80"
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs uppercase text-slate-400 border-b border-slate-800 select-none">
                    <tr>
                      <SortableTh
                        label="App / Inhalt"
                        field="name"
                        activeField={sortField}
                        dir={sortDir}
                        onSort={toggleSort}
                        align="left"
                      />
                      <SortableTh
                        label="Gesamt"
                        field="total"
                        activeField={sortField}
                        dir={sortDir}
                        onSort={toggleSort}
                        align="right"
                      />
                      <SortableTh
                        label="Verwendet"
                        field="assigned"
                        activeField={sortField}
                        dir={sortDir}
                        onSort={toggleSort}
                        align="right"
                      />
                      <SortableTh
                        label="Frei"
                        field="available"
                        activeField={sortField}
                        dir={sortDir}
                        onSort={toggleSort}
                        align="right"
                      />
                      <SortableTh
                        label="Status"
                        field="status"
                        activeField={sortField}
                        dir={sortDir}
                        onSort={toggleSort}
                        align="right"
                      />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {sortedAndFilteredAssets.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400 text-xs">
                          Keine passenden Einträge gefunden.
                        </td>
                      </tr>
                    ) : (
                      sortedAndFilteredAssets.map((asset) => {
                        const isExpanded = expandedAdamId === asset.adamId;
                        const isDisassociating = disassociatingAdamId === asset.adamId;
                        const totalAssignedEntries =
                          asset.assignedSerialNumbers.length + asset.assignedClientUserIds.length;

                        const dq = deviceSearch.trim().toLowerCase();
                        const visibleSerials = dq
                          ? asset.assignedSerialNumbers.filter((sn) => sn.toLowerCase().includes(dq))
                          : asset.assignedSerialNumbers;
                        const visibleUsers = dq
                          ? asset.assignedClientUserIds.filter((uid) => uid.toLowerCase().includes(dq))
                          : asset.assignedClientUserIds;

                        const selectedCount = selectedSerials.length + selectedUserIds.length;

                        return (
                          <Fragment key={asset.adamId}>
                            <tr
                              onClick={() => toggleExpandAsset(asset)}
                              className={`cursor-pointer transition ${
                                isExpanded ? "bg-sky-950/35" : "hover:bg-slate-800/45"
                              }`}
                            >
                              <td className="py-2.5 px-3">
                                <div className="flex items-center gap-3">
                                  <span
                                    className={`text-xs w-4 text-center transition-transform ${
                                      isExpanded ? "text-sky-400 rotate-90" : "text-slate-500"
                                    }`}
                                  >
                                    ▸
                                  </span>
                                  {asset.artworkUrl ? (
                                    <img
                                      src={asset.artworkUrl}
                                      alt=""
                                      referrerPolicy="no-referrer"
                                      className="w-8 h-8 rounded-lg shrink-0"
                                    />
                                  ) : (
                                    <div className="w-8 h-8 rounded-lg bg-slate-800 shrink-0" />
                                  )}
                                  <div>
                                    <div className="font-medium text-slate-100">{asset.name}</div>
                                    <div className="text-xs text-slate-500">
                                      ID: {asset.adamId} • {asset.productType}
                                      {asset.isUnlimited ? " • Unbegrenzt" : ""}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-300">
                                {asset.isUnlimited ? (
                                  <span className="text-sky-300 font-medium">∞ Unbegrenzt</span>
                                ) : (
                                  formatNumber(asset.totalCount)
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-semibold">
                                <span
                                  className={
                                    asset.assignedCount > 0 ? "text-amber-400" : "text-slate-500"
                                  }
                                >
                                  {formatNumber(asset.assignedCount)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right text-emerald-400">
                                {asset.isUnlimited ? "∞" : formatNumber(asset.availableCount)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-xs">
                                {asset.isRevocable ? (
                                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                                    Widerrufbar
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-500/30">
                                    Nicht widerrufbar
                                  </span>
                                )}
                              </td>
                            </tr>

                            {/* Aufgeklappter Geräte- & Einzelentzugs-Bereich */}
                            {isExpanded && (
                              <tr className="bg-slate-950/85">
                                <td colSpan={5} className="p-4 border-t border-sky-500/20">
                                  <div className="space-y-4">
                                    {/* Kopfzeile Detailansicht */}
                                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                                      <div>
                                        <div className="text-sm font-semibold text-sky-300">
                                          Zugewiesene Geräte &amp; Benutzer für „{asset.name}“
                                        </div>
                                        <div className="text-xs text-slate-400 mt-0.5">
                                          {asset.assignedSerialNumbers.length} Seriennummer(n) •{" "}
                                          {asset.assignedClientUserIds.length} Benutzer-ID(s) • Pricing:{" "}
                                          <code className="text-slate-300">{asset.pricingParam}</code>
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2">
                                        {totalAssignedEntries > 0 && (
                                          <>
                                            <button
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                downloadSingleAppCsv(asset);
                                              }}
                                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 transition cursor-pointer"
                                            >
                                              Geräte als CSV
                                            </button>
                                            <button
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setConfirmSingleAction(null);
                                                setSelectedSerials(asset.assignedSerialNumbers);
                                                setSelectedUserIds(asset.assignedClientUserIds);
                                              }}
                                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 border border-slate-700 transition cursor-pointer"
                                            >
                                              Alle auswählen
                                            </button>
                                            {selectedCount > 0 && (
                                              <button
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setConfirmSingleAction(null);
                                                  setSelectedSerials([]);
                                                  setSelectedUserIds([]);
                                                }}
                                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-400 border border-slate-700 transition cursor-pointer"
                                              >
                                                Auswahl leeren
                                              </button>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    </div>

                                    {totalAssignedEntries === 0 ? (
                                      <div className="text-xs text-slate-400 py-2">
                                        Diese App ist aktuell keinem Gerät und keinem Benutzer zugewiesen.
                                      </div>
                                    ) : (
                                      <>
                                        {/* Seriennummern-Suche innerhalb der App bei vielen Geräten */}
                                        {totalAssignedEntries > 8 && (
                                          <input
                                            type="text"
                                            value={deviceSearch}
                                            onClick={(e) => e.stopPropagation()}
                                            onChange={(e) => setDeviceSearch(e.target.value)}
                                            placeholder="Seriennummer oder Benutzer-ID in dieser App filtern..."
                                            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs focus:outline-none focus:border-sky-400 w-full sm:w-80"
                                          />
                                        )}

                                        {/* Seriennummern-Liste */}
                                        {visibleSerials.length > 0 && (
                                          <div className="space-y-1.5">
                                            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                                              Geräte-Seriennummern ({visibleSerials.length})
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
                                              {visibleSerials.map((sn) => {
                                                const checked = selectedSerials.includes(sn);
                                                return (
                                                  <label
                                                    key={sn}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono cursor-pointer transition ${
                                                      checked
                                                        ? "border-red-500/60 bg-red-950/40 text-red-100"
                                                        : "border-slate-800 bg-slate-900/90 text-slate-200 hover:border-slate-600"
                                                    }`}
                                                  >
                                                    <input
                                                      type="checkbox"
                                                      checked={checked}
                                                      disabled={!asset.isRevocable || busy}
                                                      onChange={() => toggleSerialSelection(sn)}
                                                      className="accent-red-500"
                                                    />
                                                    <span className="truncate" title={sn}>
                                                      {sn}
                                                    </span>
                                                  </label>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        )}

                                        {/* Benutzer-IDs Liste (falls vorhanden) */}
                                        {visibleUsers.length > 0 && (
                                          <div className="space-y-1.5">
                                            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                                              Benutzer-IDs ({visibleUsers.length})
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                                              {visibleUsers.map((uid) => {
                                                const checked = selectedUserIds.includes(uid);
                                                return (
                                                  <label
                                                    key={uid}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono cursor-pointer transition ${
                                                      checked
                                                        ? "border-red-500/60 bg-red-950/40 text-red-100"
                                                        : "border-slate-800 bg-slate-900/90 text-slate-200 hover:border-slate-600"
                                                    }`}
                                                  >
                                                    <input
                                                      type="checkbox"
                                                      checked={checked}
                                                      disabled={!asset.isRevocable || busy}
                                                      onChange={() => toggleUserSelection(uid)}
                                                      className="accent-red-500"
                                                    />
                                                    <span className="truncate" title={uid}>
                                                      {uid}
                                                    </span>
                                                  </label>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        )}

                                        {/* Einzelentzugs-Aktionsleiste (POST /mdm/v2/assets/disassociate) */}
                                        <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                          {!asset.isRevocable ? (
                                            <span className="text-xs text-amber-300">
                                              Diese Lizenz ist laut Apple nicht widerrufbar und kann nicht einzeln entzogen werden.
                                            </span>
                                          ) : confirmSingleAction ? (
                                            <div className="flex flex-wrap items-center gap-2.5 w-full justify-between bg-red-950/40 border border-red-500/40 rounded-lg px-3.5 py-2.5">
                                              <span className="text-xs text-red-200">
                                                Wirklich{" "}
                                                <strong>
                                                  {confirmSingleAction === "all"
                                                    ? `alle ${totalAssignedEntries} Lizenzen`
                                                    : `${selectedCount} ausgewählte Lizenz(en)`}
                                                </strong>{" "}
                                                nur für <strong>„{asset.name}“</strong> über{" "}
                                                <code>/assets/disassociate</code> entziehen? (Andere Apps auf den Geräten bleiben unberührt.)
                                              </span>
                                              <div className="flex items-center gap-2 shrink-0">
                                                <button
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    void handleDisassociateSingleApp(asset, confirmSingleAction);
                                                  }}
                                                  disabled={busy}
                                                  className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white transition cursor-pointer"
                                                >
                                                  Ja, jetzt entziehen
                                                </button>
                                                <button
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    setConfirmSingleAction(null);
                                                  }}
                                                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 transition cursor-pointer"
                                                >
                                                  Abbrechen
                                                </button>
                                              </div>
                                            </div>
                                          ) : (
                                            <>
                                              <span className="text-xs text-slate-400">
                                                Gezielter Einzelentzug über{" "}
                                                <code className="text-sky-300">POST /mdm/v2/assets/disassociate</code> — andere Apps auf diesen Geräten bleiben unberührt.
                                              </span>
                                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                {selectedCount > 0 && (
                                                  <button
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      setConfirmSingleAction("selected");
                                                    }}
                                                    disabled={busy}
                                                    className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-semibold text-white transition cursor-pointer"
                                                  >
                                                    {isDisassociating
                                                      ? "Entziehe..."
                                                      : `Ausgewählte (${selectedCount}) entziehen`}
                                                  </button>
                                                )}
                                                <button
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    setConfirmSingleAction("all");
                                                  }}
                                                  disabled={busy}
                                                  className="px-3.5 py-1.5 rounded-lg bg-red-600/90 hover:bg-red-500 disabled:opacity-50 text-xs font-semibold text-white transition cursor-pointer"
                                                >
                                                  {isDisassociating
                                                    ? "Entziehe bei Apple..."
                                                    : `Alle ${totalAssignedEntries} Lizenzen dieser App entziehen`}
                                                </button>
                                              </div>
                                            </>
                                          )}
                                        </div>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function SortableTh({
  label,
  field,
  activeField,
  dir,
  onSort,
  align,
}: {
  label: string;
  field: SortField;
  activeField: SortField;
  dir: SortDirection;
  onSort: (field: SortField) => void;
  align: "left" | "right";
}) {
  const isActive = activeField === field;
  const arrow = isActive ? (dir === "asc" ? "▲" : "▼") : "⇅";

  return (
    <th className={`py-2.5 px-3 ${align === "right" ? "text-right" : "text-left"}`}>
      <button
        type="button"
        onClick={() => onSort(field)}
        className={`inline-flex items-center gap-1.5 uppercase tracking-wider font-semibold cursor-pointer transition ${
          align === "right" ? "justify-end" : "justify-start"
        } ${isActive ? "text-sky-400" : "text-slate-400 hover:text-slate-200"}`}
      >
        <span>{label}</span>
        <span className={`text-[10px] ${isActive ? "text-sky-400" : "text-slate-600"}`}>{arrow}</span>
      </button>
    </th>
  );
}

function InfoRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string | null | undefined;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-2 text-xs">
      <span className="text-slate-400 print-muted shrink-0">{label}:</span>
      <span
        className={`text-right text-slate-200 print-strong break-all ${
          mono ? "font-mono text-[11px]" : ""
        }`}
      >
        {value && value.trim() ? value : "–"}
      </span>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  highlight,
}: {
  label: string;
  value: number | string;
  sub?: string;
  highlight?: "amber" | "emerald";
}) {
  const color =
    highlight === "amber"
      ? "text-amber-400"
      : highlight === "emerald"
        ? "text-emerald-400 print-accent-green"
        : "text-slate-100 print-strong";

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 print-card">
      <div className="text-xs text-slate-400 print-muted">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${color}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500 print-muted mt-1">{sub}</div>}
    </div>
  );
}
