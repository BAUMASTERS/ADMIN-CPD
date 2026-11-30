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

type ApiEnvelope<T> = {
  success: boolean;
  data?: T;
  error?: string;
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim() || "";
const SESSION_KEY = "force-shadow-session";
const READ_CACHE_TTL_MS = 60_000;
const readCache = new Map<string, { expiresAt: number; value: unknown }>();
const inFlightReads = new Map<string, Promise<unknown>>();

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

export function clearAdminSession() {
  sessionStorage.removeItem(SESSION_KEY);
  clearReadCache();
}

export async function checkBackendConnection() {
  return request<ApiEnvelope<{ service: string; status: string }>>("", { method: "GET" });
}

export async function loginAdmin(username: string, password: string): Promise<AdminSession> {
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

export async function logoutAdmin() {
  const session = getAdminSession();
  clearAdminSession();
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
    `records:${session.token}:${division}:${module}:${hostGroup}`,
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
    `tracking:${session.token}:${division}`,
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
    `accounts:${session.token}`,
    () => callBackend<BackendAdminAccount[]>("adminListUsers", { token: session.token }),
    forceRefresh
  );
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
  if (/^admin(?:CreateUser|SaveUser|DeleteUser|SetUserActive|UpdateOwnProfile|SaveDashboardTracking|SaveRecord|DeleteRecord)$/.test(action)) {
    clearReadCache();
  }
  return envelope.data as T;
}

function readThroughCache<T>(key: string, load: () => Promise<T>, forceRefresh: boolean): Promise<T> {
  const pending = inFlightReads.get(key);
  if (pending) return pending as Promise<T>;

  const cached = readCache.get(key);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.value as T);
  }

  let request: Promise<T>;
  request = load()
    .then(value => {
      if (inFlightReads.get(key) === request) {
        readCache.set(key, { value, expiresAt: Date.now() + READ_CACHE_TTL_MS });
      }
      return value;
    })
    .finally(() => {
      if (inFlightReads.get(key) === request) inFlightReads.delete(key);
    });
  inFlightReads.set(key, request);
  return request;
}

function clearReadCache() {
  readCache.clear();
  inFlightReads.clear();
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
