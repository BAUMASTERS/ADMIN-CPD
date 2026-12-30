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
const SCHEDULE_PREFETCH_DAYS_BEFORE = 1;
const SCHEDULE_PREFETCH_DAYS_AFTER = 10;

export const isBackendEnabled = API_BASE_URL.length > 0;

function getScheduleDateWindow(scheduleDate: string) {
  const match = scheduleDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error("Ngày lịch không hợp lệ.");
  const center = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (center.toISOString().slice(0, 10) !== scheduleDate) throw new Error("Ngày lịch không hợp lệ.");
  const shift = (days: number) => {
    const date = new Date(center);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  return {
    start: shift(-SCHEDULE_PREFETCH_DAYS_BEFORE),
    end: shift(SCHEDULE_PREFETCH_DAYS_AFTER)
  };
}

function cacheScheduleWindowRecords(
  records: RecordItem[],
  username: string,
  division: "CPD" | "P&G",
  selectedDate: string
) {
  const window = getScheduleDateWindow(selectedDate);
  const dailyRecords = new Map<string, RecordItem[]>();
  const start = new Date(`${window.start}T00:00:00.000Z`);
  const end = new Date(`${window.end}T00:00:00.000Z`);
  for (const date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    dailyRecords.set(date.toISOString().slice(0, 10), []);
  }
  records.forEach(record => {
    const date = record.values.date?.match(/^\d{4}-\d{2}-\d{2}$/)?.[0];
    const day = date ? dailyRecords.get(date) : undefined;
    if (day) day.push(record);
  });
  dailyRecords.forEach((dayRecords, date) => {
    cacheReadValue(`records:${username}:${division}:schedules:ECO ID:${date}`, dayRecords);
  });
  return dailyRecords.get(selectedDate) || [];
}

function sanitizeRecordList(value: unknown, source: string) {
  if (!Array.isArray(value)) throw new Error(`${source} did not return a record list.`);
  const records: RecordItem[] = [];
  let issues = 0;
  value.forEach(entry => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      issues++;
      return;
    }
    const candidate = entry as Record<string, unknown>;
    const rowNumber = Number(candidate.rowNumber);
    if (!Number.isInteger(rowNumber) || rowNumber < 1 ||
      !candidate.values || typeof candidate.values !== "object" || Array.isArray(candidate.values)) {
      issues++;
      return;
    }
    const values: Record<string, string> = {};
    Object.entries(candidate.values as Record<string, unknown>).forEach(([key, fieldValue]) => {
      if (typeof fieldValue === "string") values[key] = fieldValue;
      else if (typeof fieldValue === "number" || typeof fieldValue === "boolean") values[key] = String(fieldValue);
      else if (fieldValue === null || fieldValue === undefined) values[key] = "";
      else issues++;
    });
    const sourceId = typeof candidate.sourceId === "string" ? candidate.sourceId : undefined;
    records.push({
      id: typeof candidate.id === "string" && candidate.id
        ? candidate.id
        : `${sourceId || "record"}:${rowNumber}`,
      rowNumber,
      version: typeof candidate.version === "string" ? candidate.version : "",
      ...(sourceId ? { sourceId } : {}),
      values
    });
  });
  return { records, issues };
}

function normalizeRecordList(value: unknown, source: string) {
  const sanitized = sanitizeRecordList(value, source);
  if (sanitized.issues) {
    console.warn(`[data-integrity] ${source}: ignored or cleared ${sanitized.issues} invalid field(s)/record(s); valid records remain available.`);
  }
  return sanitized.records;
}

function sanitizeBootstrapData(value: unknown): AdminBootstrapData {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Apps Script returned an invalid bootstrap response.");
  }
  const raw = value as Record<string, unknown>;
  if (raw.division !== "CPD" && raw.division !== "P&G") {
    throw new Error("Apps Script returned an invalid division in bootstrap data.");
  }
  const bootstrap: AdminBootstrapData = { division: raw.division };
  const groups = ["schedules", "backgrounds", "titles", "hostsEco", "hostsBas", "equipment"] as const;
  let issues = 0;
  groups.forEach(group => {
    if (!(group in raw)) return;
    try {
      const sanitized = sanitizeRecordList(raw[group], `bootstrap.${group}`);
      bootstrap[group] = sanitized.records;
      issues += sanitized.issues;
    } catch (error) {
      bootstrap[group] = [];
      issues++;
      console.error(`[data-integrity] bootstrap.${group} could not be read; other data groups are kept.`, error);
    }
  });
  const messages = [typeof raw.error === "string" ? raw.error : ""];
  if (issues) messages.push(`Một số dữ liệu không hợp lệ đã được bỏ qua (${issues} lỗi); các bản ghi hợp lệ vẫn được hiển thị.`);
  if (issues) console.warn(`[data-integrity] bootstrap skipped or cleared ${issues} invalid value(s).`);
  const message = messages.filter(Boolean).join(" ");
  if (message) bootstrap.error = message;
  return bootstrap;
}

function normalizeLibraryList(value: unknown): AdminLibraryItem[] {
  if (!Array.isArray(value)) throw new Error("Apps Script did not return a library list.");
  let issues = 0;
  const items = value.flatMap(entry => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      issues++;
      return [];
    }
    const item = entry as Record<string, unknown>;
    const rowNumber = Number(item.rowNumber);
    if (!Number.isInteger(rowNumber) || rowNumber < 1 ||
      (item.division !== "CPD" && item.division !== "P&G") ||
      typeof item.name !== "string" || !item.name.trim()) {
      issues++;
      return [];
    }
    const text = (field: unknown) => typeof field === "string" ? field : "";
    const division: AdminLibraryItem["division"] = item.division;
    return [{
      id: text(item.id) || `LIB-${rowNumber}`,
      rowNumber,
      version: text(item.version),
      name: item.name,
      division,
      description: text(item.description),
      updated: text(item.updated),
      url: text(item.url)
    }];
  });
  if (issues) console.warn(`[data-integrity] library: skipped ${issues} invalid item(s); valid items remain available.`);
  return items;
}

function normalizeAccountList(value: unknown): BackendAdminAccount[] {
  if (!Array.isArray(value)) throw new Error("Apps Script did not return an account list.");
  let issues = 0;
  const accounts = value.flatMap(entry => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      issues++;
      return [];
    }
    const account = entry as Record<string, unknown>;
    if (typeof account.username !== "string" || !account.username.trim() ||
      typeof account.name !== "string" || !isAdminRole(account.role) ||
      typeof account.active !== "boolean" || typeof account.provisioned !== "boolean") {
      issues++;
      return [];
    }
    return [{
      username: account.username,
      name: account.name,
      role: account.role,
      avatar: typeof account.avatar === "string" ? account.avatar : "",
      active: account.active,
      provisioned: account.provisioned
    }];
  });
  if (issues) console.warn(`[data-integrity] accounts: skipped ${issues} invalid account(s); valid accounts remain available.`);
  return accounts;
}

export function getAdminSession(): AdminSession | null {
  if (!isBackendEnabled) return null;
  try {
    const saved = sessionStorage.getItem(SESSION_KEY);
    if (!saved) return null;
    const session = JSON.parse(saved) as AdminSession;
    return session.token && session.username && isAdminRole(session.role)
      ? session
      : null;
  } catch {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      console.warn("Unable to clear an unreadable admin session from session storage.");
    }
    return null;
  }
}

export function clearAdminSession(preserveScheduleCache = false) {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    console.warn("Unable to clear the admin session from session storage.");
  }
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
  hostGroup = "ECO ID",
  scheduleDate?: string,
  forceRefresh = false
): Promise<AdminBootstrapData> {
  const session = requireSession();
  const key = JSON.stringify([session.username, division, section, hostGroup, scheduleDate || ""]);
  const schedulePrefix = `records:${session.username}:${division}:schedules:ECO ID`;
  const scheduleCacheKey = `${schedulePrefix}${scheduleDate ? `:${scheduleDate}` : ""}`;
  const scheduleWindow = scheduleDate ? getScheduleDateWindow(scheduleDate) : undefined;
  const ecoHostsCacheKey = `records:${session.username}:${division}:hosts:ECO ID`;
  const cachedBootstrap: AdminBootstrapData = { division };
  const isAll = section === "all";
  const needsSchedules = isAll || section === "dashboard" || section === "schedules";
  const needsBackgrounds = isAll || section === "backgrounds";
  const needsTitles = isAll || section === "titles";
  const needsEquipment = isAll || section === "equipment";
  const needsEcoHosts = isAll || needsTitles ||
    (division === "CPD" && (section === "schedules" || section === "dashboard")) ||
    (section === "hosts" && hostGroup === "ECO ID");
  const needsBasHosts = isAll || needsTitles ||
    (section === "hosts" && hostGroup !== "ECO ID");
  const requiredCacheValues: Array<RecordItem[] | undefined> = [];
  const readCached = (module: ModuleKey, group = "") =>
    peekCachedRecords(`records:${session.username}:${division}:${module}:${group}`);
  if (forceRefresh) {
    invalidateReadCache(cacheKey =>
      (needsSchedules && cacheKey.startsWith(schedulePrefix)) ||
      (needsEcoHosts && cacheKey === ecoHostsCacheKey)
    );
  }
  if (needsSchedules) {
    cachedBootstrap.schedules = peekCachedRecords(scheduleCacheKey);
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
  request = callBackend<unknown>("adminBootstrap", {
    token: session.token,
    division,
    section,
    hostGroup,
    scheduleDate,
    ...(scheduleWindow ? {
      scheduleStartDate: scheduleWindow.start,
      scheduleEndDate: scheduleWindow.end
    } : {}),
    forceRefresh
  }).then(result => {
    const bootstrap = sanitizeBootstrapData(result);
    if (inFlightBootstrap.get(key) === request) {
      if (bootstrap.schedules && scheduleDate) {
        bootstrap.schedules = cacheScheduleWindowRecords(
          bootstrap.schedules,
          session.username,
          division,
          scheduleDate
        );
      } else if (bootstrap.schedules) {
        cacheReadValue(scheduleCacheKey, bootstrap.schedules);
      }
      if (bootstrap.backgrounds) cacheReadValue(`records:${session.username}:${division}:backgrounds:`, bootstrap.backgrounds);
      if (bootstrap.titles) cacheReadValue(`records:${session.username}:${division}:titles:`, bootstrap.titles);
      if (bootstrap.hostsEco) cacheReadValue(`records:${session.username}:${division}:hosts:ECO ID`, bootstrap.hostsEco);
      if (bootstrap.hostsBas) cacheReadValue(`records:${session.username}:${division}:hosts:CPD ID`, bootstrap.hostsBas);
      if (bootstrap.equipment) cacheReadValue(`records:${session.username}:${division}:equipment:`, bootstrap.equipment);
    }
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
  await callBackend("adminLogout", { token: session.token }, true);
}

export async function listBackendRecords(
  module: ModuleKey,
  division: "CPD" | "P&G",
  hostGroup: string,
  forceRefresh = false,
  scheduleDate?: string
): Promise<RecordItem[]> {
  const session = requireSession();
  const cacheKey = `records:${session.username}:${division}:${module}:${hostGroup}${module === "schedules" && scheduleDate ? `:${scheduleDate}` : ""}`;
  const scheduleWindow = module === "schedules" && scheduleDate
    ? getScheduleDateWindow(scheduleDate)
    : undefined;
  if (forceRefresh && module === "schedules" && scheduleDate) {
    const schedulePrefix = `records:${session.username}:${division}:schedules:${hostGroup}:`;
    invalidateReadCache(cacheKey => cacheKey.startsWith(schedulePrefix));
  }
  return readThroughCache<RecordItem[]>(
    cacheKey,
    async () => {
      const result = await callBackend<unknown>("adminListRecords", {
        token: session.token,
        section: module,
        hostGroup,
        division,
        scheduleDate,
        ...(scheduleWindow ? {
          scheduleStartDate: scheduleWindow.start,
          scheduleEndDate: scheduleWindow.end
        } : {}),
        forceRefresh
      });
      const records = normalizeRecordList(result, `records.${module}`);
      return scheduleDate && module === "schedules"
        ? cacheScheduleWindowRecords(records, session.username, division, scheduleDate)
        : records;
    },
    forceRefresh,
    result => normalizeRecordList(result, `records.${module}`)
  );
}

export async function listDashboardTracking(division: "CPD" | "P&G", forceRefresh = false): Promise<RecordItem[]> {
  const session = requireSession();
  return readThroughCache<RecordItem[]>(
    `tracking:${session.username}:${division}`,
    async () => {
      const result = await callBackend<unknown>("adminListDashboardTracking", {
        token: session.token,
        division
      });
      return normalizeRecordList(result, "dashboard tracking");
    },
    forceRefresh,
    result => normalizeRecordList(result, "dashboard tracking")
  );
}

export async function listAdminAccounts(forceRefresh = false): Promise<BackendAdminAccount[]> {
  const session = requireSession();
  return readThroughCache<BackendAdminAccount[]>(
    `accounts:${session.username}`,
    () => callBackend<unknown>("adminListUsers", { token: session.token }),
    forceRefresh,
    normalizeAccountList
  );
}

export async function listAdminLibrary(forceRefresh = false): Promise<AdminLibraryItem[]> {
  const session = requireSession();
  return readThroughCache<AdminLibraryItem[]>(
    `library:${session.username}`,
    () => callBackend<unknown>("adminListLibrary", { token: session.token }),
    forceRefresh,
    normalizeLibraryList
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
  await callBackend("adminSaveLibrary", { token: session.token, item }, true);
}

export async function deleteAdminLibraryItem(item: { id: string; rowNumber: number; version: string }): Promise<void> {
  const session = requireSession();
  await callBackend("adminDeleteLibrary", { token: session.token, item }, true);
}

export async function createAdminAccount(username: string, password: string): Promise<void> {
  const session = requireSession();
  await callBackend("adminCreateUser", { token: session.token, username, password }, true);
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
  await callBackend("adminSetUserActive", { token: session.token, username, active }, true);
}

export async function saveDashboardTracking(record: RecordItem, division: "CPD" | "P&G"): Promise<void> {
  const session = requireSession();
  await callBackend("adminSaveDashboardTracking", {
    token: session.token,
    division,
    record: { rowNumber: record.rowNumber, version: record.version, values: record.values }
  }, true);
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
  }, true);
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
  }, true);
}

function callBackend<T>(action: string, payload: Record<string, unknown>): Promise<T>;
function callBackend(action: string, payload: Record<string, unknown>, allowMissingData: true): Promise<void>;
async function callBackend<T>(
  action: string,
  payload: Record<string, unknown>,
  allowMissingData = false
): Promise<T | void> {
  const envelope = await request<ApiEnvelope<T>>("", {
    method: "POST",
    body: JSON.stringify({ action, payload })
  });
  if (!envelope.success) throw new Error(envelope.error || "Apps Script request thất bại.");
  if (!("data" in envelope) || envelope.data === undefined) {
    if (!allowMissingData) throw new Error("Apps Script trả phản hồi không đầy đủ.");
    invalidateAfterMutation(action, payload);
    return;
  }
  invalidateAfterMutation(action, payload);
  return envelope.data;
}

export function peekReadCache<T>(key: string): T | undefined {
  const cached = readCache.get(key);
  const now = Date.now();
  if (cached && cached.expiresAt > now) return cached.value as T;
  if (cached) readCache.delete(key);
  try {
    const saved = sessionStorage.getItem(`${READ_CACHE_PREFIX}${key}`);
    if (!saved) return undefined;
    const parsed = JSON.parse(saved) as { createdAt?: number; expiresAt?: number; value?: unknown };
    if (!parsed || typeof parsed !== "object" || typeof parsed.expiresAt !== "number" ||
      !Number.isFinite(parsed.expiresAt) || !("value" in parsed)) {
      sessionStorage.removeItem(`${READ_CACHE_PREFIX}${key}`);
      return undefined;
    }
    const ttl = SCHEDULE_RECORD_KEY_PATTERN.test(key) ? SCHEDULE_CACHE_TTL_MS : READ_CACHE_TTL_MS;
    const createdAt = typeof parsed.createdAt === "number"
      ? parsed.createdAt
      : parsed.expiresAt - ttl;
    if (!Number.isFinite(createdAt)) {
      sessionStorage.removeItem(`${READ_CACHE_PREFIX}${key}`);
      return undefined;
    }
    const expiresAt = Math.min(parsed.expiresAt, createdAt + ttl);
    if (expiresAt <= now) {
      sessionStorage.removeItem(`${READ_CACHE_PREFIX}${key}`);
      return undefined;
    }
    readCache.set(key, { createdAt, expiresAt, value: parsed.value });
    return parsed.value as T;
  } catch {
    try {
      sessionStorage.removeItem(`${READ_CACHE_PREFIX}${key}`);
    } catch {
      console.warn(`Unable to remove corrupt cache entry ${key}.`);
    }
    return undefined;
  }
}

export function peekCachedRecords(key: string): RecordItem[] | undefined {
  const cached = peekReadCache<unknown>(key);
  if (cached === undefined) return undefined;
  try {
    const sanitized = sanitizeRecordList(cached, key);
    if (sanitized.issues || JSON.stringify(sanitized.records) !== JSON.stringify(cached)) {
      console.warn(`[data-integrity] Sanitized invalid record data in cache ${key}; valid records were kept.`);
      replaceCachedValue(key, sanitized.records);
    }
    return sanitized.records;
  } catch (error) {
    console.warn(`[data-integrity] Discarded invalid cache entry ${key}.`, error);
    invalidateReadCache(cacheKey => cacheKey === key);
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

function replaceCachedValue<T>(key: string, value: T) {
  const cached = readCache.get(key);
  if (!cached) {
    cacheReadValue(key, value);
    return;
  }
  const entry = { ...cached, value };
  readCache.set(key, entry);
  if (!OPERATIONAL_RECORD_KEY_PATTERN.test(key)) return;
  try {
    sessionStorage.setItem(`${READ_CACHE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    console.warn(`Unable to persist sanitized cache entry ${key}; the in-memory copy remains available.`);
  }
}

function readThroughCache<T>(
  key: string,
  load: () => Promise<unknown>,
  forceRefresh: boolean,
  normalize: (value: unknown) => T = value => value as T
): Promise<T> {
  const pending = inFlightReads.get(key);
  if (pending) return pending as Promise<T>;

  if (!forceRefresh) {
    const cached = peekReadCache<unknown>(key);
    if (cached !== undefined) {
      try {
        const sanitized = normalize(cached);
        if (JSON.stringify(sanitized) !== JSON.stringify(cached)) replaceCachedValue(key, sanitized);
        return Promise.resolve(sanitized);
      } catch (error) {
        console.warn(`[data-integrity] Discarded invalid cache entry ${key}.`, error);
        invalidateReadCache(cacheKey => cacheKey === key);
      }
    }
  }

  let request: Promise<T>;
  request = load()
    .then(value => {
      const sanitized = normalize(value);
      if (inFlightReads.get(key) === request) {
        cacheReadValue(key, sanitized);
      }
      return sanitized;
    })
    .finally(() => {
      if (inFlightReads.get(key) === request) inFlightReads.delete(key);
    });
  inFlightReads.set(key, request);
  return request;
}

function invalidateReadCache(predicate: (key: string) => boolean) {
  [...readCache.keys()].filter(predicate).forEach(key => readCache.delete(key));
  [...inFlightReads.keys()].filter(predicate).forEach(key => inFlightReads.delete(key));
  [...inFlightBootstrap.keys()].forEach(key => {
    try {
      const parsedKey = JSON.parse(key) as [string, string, string, string, string?];
      const username = parsedKey[0];
      const division = parsedKey[1];
      const scheduleDate = parsedKey[4];
      const bootstrapKeys = [
        `records:${username}:${division}:schedules:ECO ID${scheduleDate ? `:${scheduleDate}` : ""}`,
        `records:${username}:${division}:backgrounds:`,
        `records:${username}:${division}:titles:`,
        `records:${username}:${division}:hosts:ECO ID`,
        `records:${username}:${division}:hosts:CPD ID`,
        `records:${username}:${division}:equipment:`
      ];
      if (bootstrapKeys.some(predicate)) inFlightBootstrap.delete(key);
    } catch {
      inFlightBootstrap.delete(key);
    }
  });
  try {
    Object.keys(sessionStorage)
      .filter(key => key.startsWith(READ_CACHE_PREFIX))
      .filter(key => predicate(key.slice(READ_CACHE_PREFIX.length)))
      .forEach(key => sessionStorage.removeItem(key));
  } catch {
    console.warn("Unable to invalidate persistent read cache entries.");
  }
}

function invalidateAfterMutation(action: string, payload: Record<string, unknown>) {
  if (!/^admin(?:CreateUser|SaveUser|DeleteUser|SetUserActive|UpdateOwnProfile|SaveDashboardTracking|SaveRecord|SaveScheduleRecords|SaveDataBatch|DeleteRecord|SaveLibrary|DeleteLibrary)$/.test(action)) return;
  const session = getAdminSession();
  if (!session) {
    clearReadCache();
    return;
  }
  const accountPrefix = `accounts:${session.username}`;
  const libraryPrefix = `library:${session.username}`;
  const division = payload.division === "CPD" || payload.division === "P&G" ? payload.division : "";
  const divisionRecordsPrefix = `records:${session.username}:${division}:`;
  const trackingKey = `tracking:${session.username}:${division}`;
  if (/^admin(?:CreateUser|SaveUser|DeleteUser|SetUserActive|UpdateOwnProfile)$/.test(action)) {
    invalidateReadCache(key => key === accountPrefix);
  } else if (action === "adminSaveLibrary" || action === "adminDeleteLibrary") {
    invalidateReadCache(key => key === libraryPrefix);
  } else if (action === "adminSaveDashboardTracking") {
    invalidateReadCache(key => key === trackingKey);
  } else if (action === "adminSaveRecord" || action === "adminDeleteRecord") {
    const recordKey = `${divisionRecordsPrefix}${String(payload.section || "")}:${String(payload.hostGroup || "")}`;
    invalidateReadCache(key =>
      key === recordKey ||
      (payload.section === "schedules" && key.startsWith(`${recordKey}:`)) ||
      (payload.section === "schedules" && key === trackingKey)
    );
  } else if (action === "adminSaveScheduleRecords") {
    const scheduleCachePrefix = `${divisionRecordsPrefix}schedules:ECO ID`;
    invalidateReadCache(key => key.startsWith(scheduleCachePrefix) || key === trackingKey);
  } else if (action === "adminSaveDataBatch") {
    invalidateReadCache(key => key.startsWith(divisionRecordsPrefix) || key === trackingKey);
  } else {
    clearReadCache();
  }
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
