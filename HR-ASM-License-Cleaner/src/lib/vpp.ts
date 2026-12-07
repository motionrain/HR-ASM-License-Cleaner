// HR ASM License Cleaner – Apple VPP API v2 Client
// © Hans Richter 2026 – Alle Rechte vorbehalten (Kontakt: hgr3dsm@googlemail.com)

import { createHash } from "crypto";

const VPP_BASE_URL = "https://vpp.itunes.apple.com/mdm/v2";
const UNLIMITED_THRESHOLD = 2_000_000_000; // Apple liefert 2147483647 (INT32_MAX) für unbegrenzte Gratis-Apps

export interface DecodedTokenMeta {
  orgName: string | null;
  expDate: string | null;
}

export interface VppConnectionInfo {
  orgName: string | null;
  locationName: string | null;
  locationId: string | null;
  organizationId: string | null;
  organizationIdHash: string | null;
  countryCode: string | null;
  defaultPlatform: string | null;
  mdmName: string | null;
  mdmId: string | null;
  mdmMetadata: string | null;
  detectedMdmLabel: string | null;
  clientContextRaw: string | null;
  clientContextParsed: Record<string, string> | null;
  notificationUrl: string | null;
  notificationTypes: string[];
  hasActiveNotifications: boolean;
  tokenExpirationDate: string | null;
  daysUntilExpiration: number | null;
  tokenFingerprint: string;
  uId: string | null;
  rawClientConfig: Record<string, unknown> | null;
}

export interface VppAssetView {
  adamId: string;
  name: string;
  artworkUrl: string | null;
  productType: string;
  pricingParam: string;
  totalCount: number;
  assignedCount: number;
  availableCount: number;
  retiredCount: number;
  isUnlimited: boolean;
  isRevocable: boolean;
  deviceAssignable: boolean;
}

export interface VppSnapshot {
  fetchedAt: string;
  tokenMeta: DecodedTokenMeta;
  connection: VppConnectionInfo;
  limits: {
    maxRevokeSerialNumbers: number;
    maxRevokeClientUserIds: number;
  };
  summary: {
    assetCount: number;
    unlimitedAssetCount: number;
    finiteAssetCount: number;
    totalFiniteLicenses: number;
    assignedLicenses: number;
    revocableAssignedLicenses: number;
    irrevocableAssignedCount: number;
    availableFiniteLicenses: number;
    retiredLicenses: number;
    activeAssignments: number;
    uniqueSerialNumbers: number;
    uniqueClientUserIds: number;
  };
  assets: VppAssetView[];
  serialNumbers: string[];
  clientUserIds: string[];
}

export interface RevokeBatchResult {
  type: "serialNumbers" | "clientUserIds";
  count: number;
  eventId: string | null;
  status: string;
}

export interface AssetDiffRow {
  adamId: string;
  name: string;
  artworkUrl: string | null;
  isRevocable: boolean;
  isUnlimited: boolean;
  totalCount: number;
  assignedBefore: number;
  assignedAfter: number;
  freedLicenses: number;
}

export type VerificationStatus = "CLEAN" | "CLEAN_EXCEPT_IRREVOCABLE" | "PENDING_OR_REMAINING";

export interface RevokeReport {
  executedAt: string;
  verifiedAt: string;
  connection: VppConnectionInfo;
  batches: RevokeBatchResult[];
  allBatchesComplete: boolean;
  verificationStatus: VerificationStatus;
  revokedSerialNumbers: string[];
  revokedClientUserIds: string[];
  totalAssignedBefore: number;
  totalFreedLicenses: number;
  remainingAssignedLicenses: number;
  remainingRevocableLicenses: number;
  remainingIrrevocableLicenses: number;
  diffs: AssetDiffRow[];
  beforeAssignedMap: Record<string, number>;
  afterSnapshot: VppSnapshot;
}

interface RawClientConfigResponse {
  clientContext?: string | null;
  locationName?: string | null;
  locationId?: string | number | null;
  organizationId?: string | number | null;
  organizationIdHash?: string | null;
  countryISO2ACode?: string | null;
  countryCode?: string | null;
  defaultPlatform?: string | null;
  tokenExpirationDate?: string | null;
  uId?: string | null;
  notificationUrl?: string | null;
  notificationTypes?: string[] | null;
  mdmInfo?: {
    name?: string | null;
    id?: string | null;
    metadata?: string | null;
  } | null;
  [key: string]: unknown;
}

interface RawAsset {
  adamId?: string;
  adamIdStr?: string;
  productType?: string;
  productTypeName?: string;
  pricingParam?: string;
  totalCount?: number;
  assignedCount?: number;
  availableCount?: number;
  retiredCount?: number;
  revocable?: boolean;
  isRevocable?: boolean;
  isIrrevocable?: boolean;
  deviceAssignable?: boolean;
}

interface RawAssetsResponse {
  assets?: RawAsset[];
  nextPageIndex?: number | null;
  tokenExpirationDate?: string;
}

interface RawAssignmentsResponse {
  assignments?: Array<{ serialNumber?: string; clientUserId?: string }>;
  nextPageIndex?: number | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function decodeVppTokenMeta(rawToken: string): DecodedTokenMeta {
  try {
    const json = Buffer.from(rawToken.trim(), "base64").toString("utf-8");
    const parsed = JSON.parse(json) as { orgName?: string; expDate?: string };
    return {
      orgName: parsed.orgName ?? null,
      expDate: parsed.expDate ?? null,
    };
  } catch {
    return { orgName: null, expDate: null };
  }
}

function computeTokenFingerprint(rawToken: string): string {
  const hex = createHash("sha256").update(rawToken.trim()).digest("hex").toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

function parseClientContext(raw: string | null): Record<string, string> | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const flat: Record<string, string> = {};
      for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
        if (val === null || val === undefined) continue;
        flat[key] = typeof val === "object" ? JSON.stringify(val) : String(val);
      }
      return Object.keys(flat).length > 0 ? flat : null;
    }
  } catch {
    // Kein JSON, bleibt als Klartext in clientContextRaw
  }
  return null;
}

function detectMdmLabel(
  mdmName: string | null,
  clientContextRaw: string | null,
  notificationUrl: string | null
): string | null {
  const haystack = [mdmName ?? "", clientContextRaw ?? "", notificationUrl ?? ""]
    .join(" ")
    .toLowerCase();

  if (!haystack.trim()) return null;

  const signatures: Array<[RegExp, string]> = [
    [/relution/i, "Relution MDM"],
    [/meraki|cisco/i, "Cisco Meraki Systems Manager"],
    [/jamf|jss|zuludesk/i, "Jamf Pro / Jamf School"],
    [/intune|microsoft|endpoint\.microsoft/i, "Microsoft Intune"],
    [/iserv/i, "IServ MDM"],
    [/mosyle/i, "Mosyle MDM"],
    [/kandji/i, "Kandji MDM"],
    [/cortado/i, "Cortado MDM"],
    [/mobileiron|ivanti/i, "Ivanti / MobileIron"],
    [/airwatch|workspace\s*one|vmware/i, "Omnissa Workspace ONE"],
    [/baramundi/i, "baramundi Management Suite"],
    [/sophos/i, "Sophos Mobile"],
    [/simplemdm/i, "SimpleMDM"],
    [/hexnode/i, "Hexnode UEM"],
  ];

  for (const [pattern, label] of signatures) {
    if (pattern.test(haystack)) {
      return label;
    }
  }

  return mdmName ? mdmName : null;
}

function sanitizeClientConfig(raw: RawClientConfigResponse): Record<string, unknown> {
  const sensitivePattern = /token|secret|auth|password|key/i;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === "tokenExpirationDate") {
      clean[k] = v;
      continue;
    }
    if (sensitivePattern.test(k)) {
      clean[k] = v ? "[gesetzt / ausgeblendet]" : null;
      continue;
    }
    clean[k] = v;
  }
  return clean;
}

function computeDaysUntil(isoDate: string | null): number | null {
  if (!isoDate) return null;
  const ms = new Date(isoDate).getTime();
  if (Number.isNaN(ms)) return null;
  return Math.ceil((ms - Date.now()) / (1000 * 60 * 60 * 24));
}

export async function vppRequest<T>(
  token: string,
  method: "GET" | "POST",
  endpoint: string,
  params?: Record<string, string | number>,
  body?: unknown
): Promise<T> {
  const url = new URL(`${VPP_BASE_URL}${endpoint}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, String(value));
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token.trim()}`,
    Accept: "application/json",
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(url.toString(), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Apple VPP API Fehler (${res.status}) bei ${endpoint}: ${text || res.statusText}`);
  }

  return (text ? JSON.parse(text) : {}) as T;
}

async function lookupAppMetadata(
  adamIds: string[],
  countryCode: string
): Promise<Map<string, { name: string; artworkUrl: string | null }>> {
  const result = new Map<string, { name: string; artworkUrl: string | null }>();
  const uniqueIds = Array.from(new Set(adamIds.filter(Boolean)));
  const country = (countryCode || "DE").toLowerCase();

  for (let i = 0; i < uniqueIds.length; i += 50) {
    const chunk = uniqueIds.slice(i, i + 50);
    try {
      const res = await fetch(
        `https://itunes.apple.com/lookup?id=${encodeURIComponent(chunk.join(","))}&country=${encodeURIComponent(country)}`,
        { cache: "no-store" }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        results?: Array<{ trackId?: number; trackName?: string; artworkUrl60?: string; artworkUrl100?: string }>;
      };
      for (const item of data.results ?? []) {
        if (item.trackId) {
          result.set(String(item.trackId), {
            name: item.trackName ?? `App ${item.trackId}`,
            artworkUrl: item.artworkUrl60 ?? item.artworkUrl100 ?? null,
          });
        }
      }
    } catch {
      // Fallback bleibt die Adam-ID
    }
  }

  return result;
}

export async function fetchVppSnapshot(rawToken: string): Promise<VppSnapshot> {
  const token = rawToken.trim();
  if (!token) {
    throw new Error("Kein VPP-Token übergeben.");
  }

  const tokenMeta = decodeVppTokenMeta(token);
  const tokenFingerprint = computeTokenFingerprint(token);

  const serviceCfg: {
    limits?: { maxRevokeSerialNumbers?: number; maxRevokeClientUserIds?: number };
  } = await vppRequest<{
    limits?: { maxRevokeSerialNumbers?: number; maxRevokeClientUserIds?: number };
  }>(token, "GET", "/service/config");

  const maxRevokeSerialNumbers = Number(serviceCfg.limits?.maxRevokeSerialNumbers ?? 1000);
  const maxRevokeClientUserIds = Number(serviceCfg.limits?.maxRevokeClientUserIds ?? 1000);

  let locationName: string | null = null;
  let locationId: string | null = null;
  let organizationId: string | null = null;
  let organizationIdHash: string | null = null;
  let countryCode: string | null = "DE";
  let defaultPlatform: string | null = null;
  let mdmName: string | null = null;
  let mdmId: string | null = null;
  let mdmMetadata: string | null = null;
  let clientContextRaw: string | null = null;
  let notificationUrl: string | null = null;
  let notificationTypes: string[] = [];
  let tokenExpirationDate: string | null = tokenMeta.expDate;
  let uId: string | null = null;
  let rawClientConfig: Record<string, unknown> | null = null;

  try {
    const clientCfg: RawClientConfigResponse = await vppRequest<RawClientConfigResponse>(
      token,
      "GET",
      "/client/config"
    );

    locationName = clientCfg.locationName ?? null;
    locationId =
      clientCfg.locationId !== undefined && clientCfg.locationId !== null
        ? String(clientCfg.locationId)
        : null;
    organizationId =
      clientCfg.organizationId !== undefined && clientCfg.organizationId !== null
        ? String(clientCfg.organizationId)
        : null;
    organizationIdHash = clientCfg.organizationIdHash ?? null;
    countryCode = clientCfg.countryISO2ACode ?? clientCfg.countryCode ?? "DE";
    defaultPlatform = clientCfg.defaultPlatform ?? null;
    mdmName = clientCfg.mdmInfo?.name ?? null;
    mdmId = clientCfg.mdmInfo?.id ?? null;
    mdmMetadata = clientCfg.mdmInfo?.metadata ?? null;
    clientContextRaw = clientCfg.clientContext ?? null;
    notificationUrl = clientCfg.notificationUrl ?? null;
    notificationTypes = Array.isArray(clientCfg.notificationTypes)
      ? clientCfg.notificationTypes.map(String)
      : [];
    uId = clientCfg.uId ?? null;
    if (clientCfg.tokenExpirationDate) {
      tokenExpirationDate = clientCfg.tokenExpirationDate;
    }
    rawClientConfig = sanitizeClientConfig(clientCfg);
  } catch {
    // Optional, falls /client/config eingeschränkt ist
  }

  const rawAssets: RawAsset[] = [];
  let assetPage: number | null = 0;

  while (assetPage !== null) {
    const pageParams: Record<string, number> | undefined =
      assetPage > 0 ? { pageIndex: assetPage } : undefined;
    const resp: RawAssetsResponse = await vppRequest<RawAssetsResponse>(
      token,
      "GET",
      "/assets",
      pageParams
    );

    if (resp.tokenExpirationDate && !tokenExpirationDate) {
      tokenExpirationDate = resp.tokenExpirationDate;
    }
    if (resp.assets?.length) {
      rawAssets.push(...resp.assets);
    }

    assetPage =
      resp.nextPageIndex !== undefined && resp.nextPageIndex !== null
        ? Number(resp.nextPageIndex)
        : null;
    if (assetPage !== null) await sleep(200);
  }

  const serialSet = new Set<string>();
  const userSet = new Set<string>();
  let activeAssignments = 0;
  let assignPage: number | null = 0;

  while (assignPage !== null) {
    const pageParams: Record<string, number> | undefined =
      assignPage > 0 ? { pageIndex: assignPage } : undefined;
    const resp: RawAssignmentsResponse = await vppRequest<RawAssignmentsResponse>(
      token,
      "GET",
      "/assignments",
      pageParams
    );

    const list = resp.assignments ?? [];
    activeAssignments += list.length;
    for (const item of list) {
      if (item.serialNumber) serialSet.add(item.serialNumber);
      if (item.clientUserId) userSet.add(item.clientUserId);
    }

    assignPage =
      resp.nextPageIndex !== undefined && resp.nextPageIndex !== null
        ? Number(resp.nextPageIndex)
        : null;
    if (assignPage !== null) await sleep(200);
  }

  const adamIds = rawAssets.map((a) => String(a.adamId ?? a.adamIdStr ?? ""));
  const metadataMap = await lookupAppMetadata(adamIds, countryCode ?? "DE");

  const assets: VppAssetView[] = rawAssets
    .map((a) => {
      const adamId = String(a.adamId ?? a.adamIdStr ?? "");
      const meta = metadataMap.get(adamId);
      const totalCount = Number(a.totalCount ?? 0);
      const assignedCount = Number(a.assignedCount ?? 0);
      const availableCount = Number(a.availableCount ?? 0);
      const retiredCount = Number(a.retiredCount ?? 0);
      const isUnlimited =
        totalCount >= UNLIMITED_THRESHOLD || availableCount >= UNLIMITED_THRESHOLD;

      const isRevocable =
        typeof a.revocable === "boolean"
          ? a.revocable
          : typeof a.isRevocable === "boolean"
            ? a.isRevocable
            : typeof a.isIrrevocable === "boolean"
              ? !a.isIrrevocable
              : true;

      return {
        adamId,
        name: meta?.name ?? `App / Inhalt (${adamId})`,
        artworkUrl: meta?.artworkUrl ?? null,
        productType: a.productType ?? a.productTypeName ?? "App",
        pricingParam: a.pricingParam ?? "STDQ",
        totalCount,
        assignedCount,
        availableCount,
        retiredCount,
        isUnlimited,
        isRevocable,
        deviceAssignable: Boolean(a.deviceAssignable ?? true),
      };
    })
    .sort((a, b) => b.assignedCount - a.assignedCount || a.name.localeCompare(b.name));

  const summary = assets.reduce(
    (acc, a) => {
      if (a.isUnlimited) {
        acc.unlimitedAssetCount += 1;
      } else {
        acc.finiteAssetCount += 1;
        acc.totalFiniteLicenses += a.totalCount;
        acc.availableFiniteLicenses += a.availableCount;
      }
      acc.assignedLicenses += a.assignedCount;
      acc.retiredLicenses += a.retiredCount;
      if (a.isRevocable) {
        acc.revocableAssignedLicenses += a.assignedCount;
      } else {
        acc.irrevocableAssignedCount += a.assignedCount;
      }
      return acc;
    },
    {
      assetCount: assets.length,
      unlimitedAssetCount: 0,
      finiteAssetCount: 0,
      totalFiniteLicenses: 0,
      assignedLicenses: 0,
      revocableAssignedLicenses: 0,
      irrevocableAssignedCount: 0,
      availableFiniteLicenses: 0,
      retiredLicenses: 0,
      activeAssignments,
      uniqueSerialNumbers: serialSet.size,
      uniqueClientUserIds: userSet.size,
    }
  );

  const clientContextParsed = parseClientContext(clientContextRaw);
  const detectedMdmLabel = detectMdmLabel(mdmName, clientContextRaw, notificationUrl);
  const hasActiveNotifications = Boolean(notificationUrl) || notificationTypes.length > 0;

  const connection: VppConnectionInfo = {
    orgName: tokenMeta.orgName,
    locationName,
    locationId,
    organizationId,
    organizationIdHash,
    countryCode,
    defaultPlatform,
    mdmName,
    mdmId,
    mdmMetadata,
    detectedMdmLabel,
    clientContextRaw,
    clientContextParsed,
    notificationUrl,
    notificationTypes,
    hasActiveNotifications,
    tokenExpirationDate,
    daysUntilExpiration: computeDaysUntil(tokenExpirationDate),
    tokenFingerprint,
    uId,
    rawClientConfig,
  };

  return {
    fetchedAt: new Date().toISOString(),
    tokenMeta,
    connection,
    limits: {
      maxRevokeSerialNumbers,
      maxRevokeClientUserIds,
    },
    summary,
    assets,
    serialNumbers: Array.from(serialSet).sort(),
    clientUserIds: Array.from(userSet).sort(),
  };
}

async function pollEventStatus(token: string, eventId: string, timeoutMs = 90_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const resp: { eventStatus?: string } = await vppRequest<{ eventStatus?: string }>(
      token,
      "GET",
      "/status",
      { eventId }
    );
    const status = resp.eventStatus ?? "UNBEKANNT";
    if (status === "COMPLETE" || status === "FAILED") {
      return status;
    }
    await sleep(2000);
  }
  return "TIMEOUT (läuft evtl. bei Apple weiter)";
}

export function determineVerificationStatus(after: VppSnapshot): VerificationStatus {
  if (after.summary.assignedLicenses === 0 && after.summary.activeAssignments === 0) {
    return "CLEAN";
  }
  if (
    after.summary.revocableAssignedLicenses === 0 &&
    after.summary.irrevocableAssignedCount > 0
  ) {
    return "CLEAN_EXCEPT_IRREVOCABLE";
  }
  return "PENDING_OR_REMAINING";
}

export async function revokeAllVppLicenses(rawToken: string): Promise<RevokeReport> {
  const token = rawToken.trim();
  const before = await fetchVppSnapshot(token);
  const batches: RevokeBatchResult[] = [];

  const sendBatches = async (
    field: "serialNumbers" | "clientUserIds",
    values: string[],
    batchSize: number
  ) => {
    for (let i = 0; i < values.length; i += batchSize) {
      const chunk = values.slice(i, i + batchSize);
      const resp: { eventId?: string } = await vppRequest<{ eventId?: string }>(
        token,
        "POST",
        "/assets/revoke",
        undefined,
        {
          [field]: chunk,
        }
      );
      const eventId = resp.eventId ?? null;
      const status = eventId ? await pollEventStatus(token, eventId) : "OK";
      batches.push({ type: field, count: chunk.length, eventId, status });
      await sleep(400);
    }
  };

  if (before.serialNumbers.length > 0) {
    await sendBatches("serialNumbers", before.serialNumbers, before.limits.maxRevokeSerialNumbers);
  }
  if (before.clientUserIds.length > 0) {
    await sendBatches("clientUserIds", before.clientUserIds, before.limits.maxRevokeClientUserIds);
  }

  if (batches.length > 0) {
    await sleep(3000);
  }

  const after = await fetchVppSnapshot(token);
  const afterMap = new Map(after.assets.map((a) => [a.adamId, a]));

  const beforeAssignedMap: Record<string, number> = {};
  const diffs: AssetDiffRow[] = before.assets
    .filter((a) => a.assignedCount > 0)
    .map((beforeAsset) => {
      beforeAssignedMap[beforeAsset.adamId] = beforeAsset.assignedCount;
      const afterAsset = afterMap.get(beforeAsset.adamId);
      const assignedAfter = afterAsset?.assignedCount ?? 0;
      return {
        adamId: beforeAsset.adamId,
        name: beforeAsset.name,
        artworkUrl: beforeAsset.artworkUrl,
        isRevocable: beforeAsset.isRevocable,
        isUnlimited: beforeAsset.isUnlimited,
        totalCount: beforeAsset.totalCount,
        assignedBefore: beforeAsset.assignedCount,
        assignedAfter,
        freedLicenses: Math.max(0, beforeAsset.assignedCount - assignedAfter),
      };
    })
    .sort((a, b) => b.freedLicenses - a.freedLicenses || a.name.localeCompare(b.name));

  const totalFreedLicenses = diffs.reduce((sum, d) => sum + d.freedLicenses, 0);
  const allBatchesComplete =
    batches.length > 0 && batches.every((b) => b.status === "COMPLETE" || b.status === "OK");

  const nowIso = new Date().toISOString();

  return {
    executedAt: nowIso,
    verifiedAt: after.fetchedAt,
    connection: after.connection,
    batches,
    allBatchesComplete,
    verificationStatus: determineVerificationStatus(after),
    revokedSerialNumbers: before.serialNumbers,
    revokedClientUserIds: before.clientUserIds,
    totalAssignedBefore: before.summary.assignedLicenses,
    totalFreedLicenses,
    remainingAssignedLicenses: after.summary.assignedLicenses,
    remainingRevocableLicenses: after.summary.revocableAssignedLicenses,
    remainingIrrevocableLicenses: after.summary.irrevocableAssignedCount,
    diffs,
    beforeAssignedMap,
    afterSnapshot: after,
  };
}
