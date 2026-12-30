import type { ModuleKey, RecordItem } from "../types";

export type AdminRole = "superadmin" | "admincpd" | "adminpng";

export type AdminSession = {
  token: string;
  username: string;
  role: AdminRole;
};

export type BackendAdminAccount = {
  username: string;
  name: string;
  role: AdminRole;
  avatar: string;
  active: boolean;
  provisioned: boolean;
};

export type AdminAccountDraft = {
  originalUsername?: string;
  username: string;
  password?: string;
  name: string;
  role: AdminRole;
  avatar: string;
  active: boolean;
};

export type AdminLibraryItem = {
  id: string;
  rowNumber: number;
  version: string;
  name: string;
  division: "CPD" | "P&G";
  description: string;
  updated: string;
  url: string;
};

export type AdminBootstrapData = {
  division: "CPD" | "P&G";
  schedules?: RecordItem[];
  backgrounds?: RecordItem[];
  titles?: RecordItem[];
  hostsEco?: RecordItem[];
  hostsBas?: RecordItem[];
  equipment?: RecordItem[];
  error?: string;
};

export type LoginResult = AdminSession;

type ApiEnvelope<T> = {
  success: boolean;
  data?: T;
  error?: string;
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim() || "";
const SESSION_KEY = "force-shadow-session";
const READ_CACHE_PREFIX = "force-shadow-read-cache:";
const READ_CACHE_TTL_MS = 3_600_000;
const SCHEDULE_CACHE_TTL_MS = 86_400_000;
const OPERATIONAL_RECORD_KEY_PATTERN = /^records:[^:]+:(?:CPD|P&G):(?:schedules|backgrounds|titles|hosts|equipment):/;
const SCHEDULE_RECORD_KEY_PATTERN = /^records:[^:]+:(?:CPD|P&G):schedules:/;
const SCHEDULE_STORAGE_KEY_PATTERN = /^force-shadow-read-cache:records:[^:]+:(?:CPD|P&G):schedules:/;
const readCache = new Map<string, { createdAt: number; expiresAt: number; value: unknown }>();
const inFlightReads = new Map<string, Promise<unknown>>();
const inFlightBootstrap = new Map<string, Promise<AdminBootstrapData>>();

export const isBackendEnabled = API_BASE_URL.length > 0;

export function getAdminSession(): AdminSession | null {
  if (!isBackendEnabled) return null;
  const saved = sessionStorage.getItem(SESSION_KEY);
  if (!saved) return null;
  try {
    const session = JSON.parse(saved) as AdminSession;
    return session.token && session.username && isAdminRole(session.role)
      ? session
      : null;
  } catch {
    sessionStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export function clearAdminSession(preserveScheduleCache = false) {
  sessionStorage.removeItem(SESSION_KEY);
  clearReadCache(preserveScheduleCache);
}

export async function checkBackendConnection() {
  return request<ApiEnvelope<{ service: string; status: string }>>("", { method: "GET" });
}

export async function loginAdmin(username: string, password: string): Promise<LoginResult> {
  const envelope = await request<ApiEnvelope<{
    success: boolean;
    message?: string;
    token?: string;
    username?: string;
    role?: AdminRole;
  }>>("", {
    method: "POST",
    body: JSON.stringify({ action: "adminLogin", payload: { username, password } })
  });
  if (!envelope.success) throw new Error(envelope.error || "Đăng nhập Apps Script thất bại.");
  const result = envelope.data;
  if (!result) throw new Error("Apps Script trả phản hồi đăng nhập không hợp lệ.");
  if (!result.success) throw new Error(result.message || "Tên tài khoản hoặc mật khẩu không đúng.");
  if (!result.token || !result.username || !isAdminRole(result.role)) {
    throw new Error("Apps Script trả thông tin phiên không hợp lệ.");
  }
  const session = { token: result.token, username: result.username, role: result.role };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export async function loadAdminBootstrap(
  division: "CPD" | "P&G",
  section: ModuleKey | "dashboard" | "all" = "all",
  hostGroup = "ECO ID"
): Promise<AdminBootstrapData> {
  const session = requireSession();
  const key = `${session.username}:${division}:${section}:${hostGroup}`;
  const cachedBootstrap: AdminBootstrapData = { division };
  const isAll = section === "all";
  const needsSchedules = isAll || section === "dashboard" || section === "schedules";
  const needsBackgrounds = isAll || section === "backgrounds";
  const needsTitles = isAll || section === "titles";
  const needsEquipment = isAll || section === "equipment";
  const needsEcoHosts = isAll || needsTitles ||
    (division === "CPD" && section === "schedules") ||
    (section === "hosts" && hostGroup === "ECO ID");
  const needsBasHosts = isAll || needsTitles ||
    (section === "hosts" && hostGroup !== "ECO ID");
  const requiredCacheValues: Array<RecordItem[] | undefined> = [];
  const readCached = (module: ModuleKey, group = "") =>
    peekReadCache<RecordItem[]>(`records:${session.username}:${division}:${module}:${group}`);
  if (needsSchedules) {
    cachedBootstrap.schedules = readCached("schedules", "ECO ID");
    requiredCacheValues.push(cachedBootstrap.schedules);
  }
  if (needsBackgrounds) {
    cachedBootstrap.backgrounds = readCached("backgrounds");
    requiredCacheValues.push(cachedBootstrap.backgrounds);
  }
  if (needsTitles) {
    cachedBootstrap.titles = readCached("titles");
    requiredCacheValues.push(cachedBootstrap.titles);
  }
  if (needsEcoHosts) {
    cachedBootstrap.hostsEco = readCached("hosts", "ECO ID");
    requiredCacheValues.push(cachedBootstrap.hostsEco);
  }
  if (needsBasHosts) {
    cachedBootstrap.hostsBas = readCached("hosts", "CPD ID");
    requiredCacheValues.push(cachedBootstrap.hostsBas);
  }
  if (needsEquipment) {
    cachedBootstrap.equipment = readCached("equipment");
    requiredCacheValues.push(cachedBootstrap.equipment);
  }
  if (requiredCacheValues.every(value => value !== undefined)) {
    return cachedBootstrap;
  }
  const pending = inFlightBootstrap.get(key);
  if (pending) return pending;
  let request: Promise<AdminBootstrapData>;
  request = callBackend<AdminBootstrapData>("adminBootstrap", {
    token: session.token,
    division,
    section,
    hostGroup
  }).then(bootstrap => {
    if (bootstrap.schedules) cacheReadValue(`records:${session.username}:${division}:schedules:ECO ID`, bootstrap.schedules);
    if (bootstrap.backgrounds) cacheReadValue(`records:${session.username}:${division}:backgrounds:`, bootstrap.backgrounds);
    if (bootstrap.titles) cacheReadValue(`records:${session.username}:${division}:titles:`, bootstrap.titles);
    if (bootstrap.hostsEco) cacheReadValue(`records:${session.username}:${division}:hosts:ECO ID`, bootstrap.hostsEco);
    if (bootstrap.hostsBas) cacheReadValue(`records:${session.username}:${division}:hosts:CPD ID`, bootstrap.hostsBas);
    if (bootstrap.equipment) cacheReadValue(`records:${session.username}:${division}:equipment:`, bootstrap.equipment);
    return bootstrap;
  }).finally(() => {
    if (inFlightBootstrap.get(key) === request) inFlightBootstrap.delete(key);
  });
  inFlightBootstrap.set(key, request);
  return request;
}

export async function logoutAdmin() {
  const session = getAdminSession();
  clearAdminSession(true);
  if (!session) return;
  await callBackend("adminLogout", { token: session.token });
}

export async function listBackendRecords(
  module: ModuleKey,
  division: "CPD" | "P&G",
  hostGroup: string,
  forceRefresh = false
): Promise<RecordItem[]> {
  const session = requireSession();
  return readThroughCache(
    `records:${session.username}:${division}:${module}:${hostGroup}`,
    async () => {
      const result = await callBackend<Array<Omit<RecordItem, "id">>>("adminListRecords", {
        token: session.token,
        section: module,
        hostGroup,
        division
      });
      return result.map(record => ({
        ...record,
        id: `${record.sourceId || "record"}:${record.rowNumber}`
      }));
    },
    forceRefresh
  );
}

export async function listDashboardTracking(division: "CPD" | "P&G", forceRefresh = false): Promise<RecordItem[]> {
  const session = requireSession();
  return readThroughCache(
    `tracking:${session.username}:${division}`,
    async () => {
      const result = await callBackend<Array<Omit<RecordItem, "id">>>("adminListDashboardTracking", {
        token: session.token,
        division
      });
      return result.map(record => ({ ...record, id: String(record.rowNumber) }));
    },
    forceRefresh
  );
}

export async function listAdminAccounts(forceRefresh = false): Promise<BackendAdminAccount[]> {
  const session = requireSession();
  return readThroughCache(
    `accounts:${session.username}`,
    () => callBackend<BackendAdminAccount[]>("adminListUsers", { token: session.token }),
    forceRefresh
  );
}

export async function listAdminLibrary(forceRefresh = false): Promise<AdminLibraryItem[]> {
  const session = requireSession();
  return readThroughCache(
    `library:${session.username}`,
    () => callBackend<AdminLibraryItem[]>("adminListLibrary", { token: session.token }),
    forceRefresh
  );
}

export async function saveAdminLibraryItem(item: {
  id?: string;
  rowNumber?: number;
  version?: string;
  name: string;
  division: "CPD" | "P&G";
  description: string;
  url: string;
}): Promise<void> {
  const session = requireSession();
  await callBackend("adminSaveLibrary", { token: session.token, item });
}

export async function deleteAdminLibraryItem(item: { id: string; rowNumber: number; version: string }): Promise<void> {
  const session = requireSession();
  await callBackend("adminDeleteLibrary", { token: session.token, item });
}

export async function createAdminAccount(username: string, password: string): Promise<void> {
  const session = requireSession();
  await callBackend("adminCreateUser", { token: session.token, username, password });
}

export async function saveAdminAccountRecord(account: AdminAccountDraft): Promise<boolean> {
  const session = requireSession();
  const result = await callBackend<{ success: boolean; sessionInvalidated: boolean }>(
    "adminSaveUser",
    { token: session.token, account }
  );
  return result.sessionInvalidated;
}

export async function deleteAdminAccount(username: string): Promise<boolean> {
  const session = requireSession();
  const result = await callBackend<{ success: boolean; sessionInvalidated: boolean }>(
    "adminDeleteUser",
    { token: session.token, username }
  );
  return result.sessionInvalidated;
}

export async function updateOwnAdminProfile(profile: { password?: string; avatar: string }): Promise<boolean> {
  const session = requireSession();
  const result = await callBackend<{ success: boolean; passwordChanged: boolean }>(
    "adminUpdateOwnProfile",
    { token: session.token, profile }
  );
  return result.passwordChanged;
}

export async function setAdminAccountActive(username: string, active: boolean): Promise<void> {
  const session = requireSession();
  await callBackend("adminSetUserActive", { token: session.token, username, active });
}

export async function saveDashboardTracking(record: RecordItem, division: "CPD" | "P&G"): Promise<void> {
  const session = requireSession();
  await callBackend("adminSaveDashboardTracking", {
    token: session.token,
    division,
    record: { rowNumber: record.rowNumber, version: record.version, values: record.values }
  });
}

export async function saveBackendRecord(
  module: ModuleKey,
  values: Record<string, string>,
  existing: RecordItem | undefined,
  division: "CPD" | "P&G",
  hostGroup: string
) {
  const session = requireSession();
  await callBackend("adminSaveRecord", {
    token: session.token,
    section: module,
    hostGroup,
    division,
    record: {
      rowNumber: existing?.rowNumber,
      sourceId: existing?.sourceId,
      version: existing?.version,
      values
    }
  });
}

export async function saveBackendScheduleBatch(
  records: Array<{ record: RecordItem; values: Record<string, string> }>,
  division: "CPD" | "P&G"
) {
  const session = requireSession();
  const result = await callBackend<{
    results: Array<{ sourceId: string; rowNumber: number; success: boolean; error?: string }>;
  }>("adminSaveScheduleRecords", {
    token: session.token,
    division,
    records: records.map(({ record, values }) => ({
      rowNumber: record.rowNumber,
      sourceId: record.sourceId,
      version: record.version,
      values
    }))
  });
  if (!Array.isArray(result.results) || result.results.length !== records.length) {
    throw new Error("Apps Script trả kết quả upload batch không đầy đủ.");
  }
  return result.results;
}

export async function saveBackendDataBatch(
  mutations: Array<{
    key: string;
    module: ModuleKey;
    hostGroup: string;
    operation: "save" | "create" | "delete";
    record: RecordItem;
    values?: Record<string, string>;
  }>,
  division: "CPD" | "P&G"
) {
  const session = requireSession();
  const result = await callBackend<{
    results: Array<{ key: string; success: boolean; error?: string }>;
  }>("adminSaveDataBatch", {
    token: session.token,
    division,
    mutations: mutations.map(({ key, module, hostGroup, operation, record, values }) => ({
      key,
      section: module,
      hostGroup,
      operation,
      record: {
        rowNumber: operation === "create" ? undefined : record.rowNumber,
        sourceId: operation === "create" ? undefined : record.sourceId,
        version: operation === "create" ? undefined : record.version,
        values: values || {}
      }
    }))
  });
  if (!Array.isArray(result.results) || result.results.length !== mutations.length) {
    throw new Error("Apps Script trả kết quả upload batch không đầy đủ.");
  }
  if (result.results.some((outcome, index) =>
    !outcome ||
    outcome.key !== mutations[index].key ||
    typeof outcome.success !== "boolean"
  )) {
    throw new Error("Apps Script trả kết quả upload batch không khớp với thay đổi đã gửi.");
  }
  return result.results;
}

export async function deleteBackendRecord(
  module: ModuleKey,
  record: RecordItem,
  division: "CPD" | "P&G",
  hostGroup: string
) {
  const session = requireSession();
  await callBackend("adminDeleteRecord", {
    token: session.token,
    section: module,
    hostGroup,
    division,
    rowNumber: record.rowNumber,
    version: record.version
  });
}

async function callBackend<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  const envelope = await request<ApiEnvelope<T>>("", {
    method: "POST",
    body: JSON.stringify({ action, payload })
  });
  if (!envelope.success) throw new Error(envelope.error || "Apps Script request thất bại.");
  if (!("data" in envelope)) throw new Error("Apps Script trả phản hồi không đầy đủ.");
  if (/^admin(?:CreateUser|SaveUser|DeleteUser|SetUserActive|UpdateOwnProfile|SaveDashboardTracking|SaveRecord|SaveScheduleRecords|SaveDataBatch|DeleteRecord|SaveLibrary|DeleteLibrary)$/.test(action)) {
    clearReadCache();
  }
  return envelope.data as T;
}

export function peekReadCache<T>(key: string): T | undefined {
  const cached = readCache.get(key);
  const now = Date.now();
  if (cached && cached.expiresAt > now) return cached.value as T;
  if (cached) readCache.delete(key);
  try {
    const saved = sessionStorage.getItem(`${READ_CACHE_PREFIX}${key}`);
    if (!saved) return undefined;
    const parsed = JSON.parse(saved) as { createdAt?: number; expiresAt: number; value: unknown };
    const isOperationalRecord = OPERATIONAL_RECORD_KEY_PATTERN.test(key);
    const createdAt = typeof parsed.createdAt === "number"
      ? parsed.createdAt
      : parsed.expiresAt - (isOperationalRecord ? SCHEDULE_CACHE_TTL_MS : READ_CACHE_TTL_MS);
    const ttl = SCHEDULE_RECORD_KEY_PATTERN.test(key) ? SCHEDULE_CACHE_TTL_MS : READ_CACHE_TTL_MS;
    const expiresAt = Math.min(parsed.expiresAt, createdAt + ttl);
    if (expiresAt <= now) {
      sessionStorage.removeItem(`${READ_CACHE_PREFIX}${key}`);
      return undefined;
    }
    readCache.set(key, { createdAt, expiresAt, value: parsed.value });
    return parsed.value as T;
  } catch {
    return undefined;
  }
}

export function getReadCacheExpiresAt(key: string) {
  const cached = peekReadCache<unknown>(key);
  return cached === undefined ? undefined : readCache.get(key)?.expiresAt;
}

export function cacheReadValue<T>(key: string, value: T) {
  const isOperationalRecord = OPERATIONAL_RECORD_KEY_PATTERN.test(key);
  const createdAt = Date.now();
  const entry = {
    value,
    createdAt,
    expiresAt: createdAt + (SCHEDULE_RECORD_KEY_PATTERN.test(key) ? SCHEDULE_CACHE_TTL_MS : READ_CACHE_TTL_MS)
  };
  readCache.set(key, entry);
  if (!isOperationalRecord) return;
  try {
    sessionStorage.setItem(`${READ_CACHE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // The in-memory cache still makes navigation between modules immediate.
  }
}

function readThroughCache<T>(key: string, load: () => Promise<T>, forceRefresh: boolean): Promise<T> {
  const pending = inFlightReads.get(key);
  if (pending) return pending as Promise<T>;

  if (!forceRefresh) {
    const cached = peekReadCache<T>(key);
    if (cached !== undefined) return Promise.resolve(cached);
  }

  let request: Promise<T>;
  request = load()
    .then(value => {
      if (inFlightReads.get(key) === request) {
        cacheReadValue(key, value);
      }
      return value;
    })
    .finally(() => {
      if (inFlightReads.get(key) === request) inFlightReads.delete(key);
    });
  inFlightReads.set(key, request);
  return request;
}

function clearReadCache(preserveScheduleCache = false) {
  readCache.clear();
  inFlightReads.clear();
  inFlightBootstrap.clear();
  try {
    Object.keys(sessionStorage)
      .filter(key => key.startsWith(READ_CACHE_PREFIX))
      .filter(key => !preserveScheduleCache || !SCHEDULE_STORAGE_KEY_PATTERN.test(key))
      .forEach(key => sessionStorage.removeItem(key));
  } catch {
    // Session storage is optional for cache behavior.
  }
}

function requireSession() {
  const session = getAdminSession();
  if (!session) throw new Error("Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.");
  return session;
}

function isAdminRole(role: unknown): role is AdminRole {
  return role === "superadmin" || role === "admincpd" || role === "adminpng";
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers
    },
    cache: "no-store"
  });
  let result: ApiEnvelope<T>;
  try {
    result = await response.json() as ApiEnvelope<T>;
  } catch {
    throw new Error(`API trả phản hồi không đọc được (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new Error(result.error || `API request thất bại (HTTP ${response.status}).`);
  return result as T;
}
