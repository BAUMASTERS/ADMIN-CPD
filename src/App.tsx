import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  ArrowUp, CalendarDays, ChevronDown, ChevronLeft, ChevronRight,
  Database, FileText, FolderOpen, LockKeyhole, Menu, Moon,
  MoreHorizontal, Package, Pencil, Plus, Search, Sun, Trash2,
  Users, X, Check, Bell, Library, Image, LayoutDashboard,
  CircleHelp, ExternalLink, ShieldCheck, RefreshCw, HardDrive, LoaderCircle, AlertCircle,
  SlidersHorizontal, LogOut
} from "lucide-react";
import { listRecords, saveRecord, uploadRecordDrafts } from "./services/records";
import {
  clearAdminSession,
  ADMIN_SESSION_EXPIRED_EVENT,
  deleteAdminAccount,
  deleteAdminLibraryItem,
  getReadCacheExpiresAt,
  getAdminSession,
  isBackendEnabled,
  listAdminAccounts,
  listAdminLibrary,
  loadAdminBootstrap,
  loginAdmin,
  logoutAdmin,
  peekCachedRecords,
  saveAdminAccountRecord,
  saveAdminLibraryItem,
  setAdminAccountActive,
  updateOwnAdminProfile,
  type AdminAccountDraft,
  type AdminRole,
  type AdminSession
} from "./services/api";
import { equipmentSettingsConfig, moduleConfig, moduleKeys, type ModuleKey, type RecordItem, type ThemeMode } from "./types";

type Screen = "dashboard" | ModuleKey | "library" | "admin-users" | "warning-checking";
type Division = "CPD" | "P&G";
type EquipmentSpecSection = "camera" | "lighting" | "stream";
type DashboardLink = {
  key: Exclude<Screen, "dashboard">;
  label: string;
  description: string;
  Icon: typeof CalendarDays;
  cpdOnly?: boolean;
  comingSoon?: boolean;
};
const dashboardLinks: DashboardLink[] = [
  { key: "schedules", label: "Lịch", description: "Xem lịch live theo ngày", Icon: CalendarDays },
  { key: "backgrounds", label: "Background", description: "Quản lý hình ảnh", Icon: Package, cpdOnly: true },
  { key: "titles", label: "Tiêu đề", description: "Mẫu tiêu đề live", Icon: FileText, cpdOnly: true },
  { key: "hosts", label: "Danh sách host", description: "Tên và mã host", Icon: Users, cpdOnly: true },
  { key: "equipment", label: "Quản lý thiết bị", description: "Danh sách và số lượng thiết bị", Icon: HardDrive },
  { key: "library", label: "Thư viện", description: "Sheet và tài liệu dùng chung", Icon: Library },
  { key: "warning-checking", label: "Warning Checking", description: "Theo dõi cảnh báo", Icon: CircleHelp, comingSoon: true },
  { key: "admin-users", label: "Tài khoản admin", description: "Tài khoản và hồ sơ của bạn", Icon: ShieldCheck }
];
type ScheduleSessionGroup = {
  id: string;
  sourceId: string;
  platform: string;
  brand: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  records: RecordItem[];
};
type RecordDraft = {
  division: Division;
  module: ModuleKey;
  hostGroup: string;
  operation: "save" | "create" | "delete";
  record: RecordItem;
  values?: Record<string, string>;
};
type LibraryItem = {
  id: string;
  rowNumber?: number;
  version?: string;
  name: string;
  division: Division;
  description: string;
  updated: string;
  url?: string;
};
type AdminAccount = { username: string; role: AdminRole; active: boolean; name?: string; avatar?: string; provisioned?: boolean };
const CPD_BRANDS = ["3CE", "MNY", "GAR", "OAP", "DR.G"];
const DEFAULT_LIVE_ROOMS = ["BAU", "CPD LED", "LED70"];
const CACHE_REFRESH_WARNING_MS = 2 * 60 * 1000;
const CPD_LIVE_ROOMS = [
  "CPD LED", "BAU PREMIUM", "LED 70", "LED 70BVC",
  "LED 130BVC", "BAU", "LED 110 T1", "LED 50 T1"
];
const CPD_IMPORTED_SCHEDULE_FIELDS = [
  ["Sàn", "platform"],
  ["Brand", "brand"],
  ["Ngày", "date"],
  ["Loại lịch", "type"],
  ["Thứ", "day"],
  ["Hour", "hour"],
  ["Giờ bắt đầu", "startTime"],
  ["Giờ kết thúc", "endTime"],
  ["PIC", "pic"],
  ["HOST", "sourceHost"],
  ["ECO", "sourceEco"],
  ["DUO/OP", "sourceDuoOp"],
  ["KOL live", "kolLive"]
] as const;
const CPD_BRAND_LABELS: Record<string, string> = {
  "3CE": "3CE",
  "MNY": "MNY",
  "GAR": "GAR",
  "OAP": "OAP",
  "DRG": "DR.G"
};
const EQUIPMENT_SPEC_SECTIONS: Array<{ key: EquipmentSpecSection; label: string }> = [
  { key: "camera", label: "Camera" },
  { key: "lighting", label: "Đèn" },
  { key: "stream", label: "OBS & phát" }
];

const icons = {
  schedules: CalendarDays,
  backgrounds: Package,
  titles: FileText,
  hosts: Users,
  equipment: HardDrive
};

function isCpdMonthlyScheduleSource(sourceId?: string) {
  return /^T(?:0?[1-9]|1[0-2])\.\d{4}$/.test(sourceId || "");
}

function getHostChoices(records: RecordItem[], currentValue: string, useCodes = false) {
  const choices = new Map<string, { name: string; code: string }>();
  records.forEach(record => {
    const name = (record.values.name || "").trim();
    const code = (record.values.hostCode || "").trim();
    const value = useCodes ? code : name;
    if (value) choices.set(value, { name, code });
  });
  currentValue.split("|").map(value => value.trim()).filter(Boolean).forEach(value => {
    if (!choices.has(value)) choices.set(value, { name: value, code: "" });
  });
  return Array.from(choices.entries()).map(([value, choice]) => ({ value, ...choice }));
}

function canSelectScheduleHost(pic: string, duoOp: string) {
  if (pic.trim().toUpperCase() === "ECO") return true;
  if (pic.trim().toUpperCase() !== "BAS") return false;
  const tokens = duoOp.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  return ["DUO", "F3", "F4"].some(token => tokens.includes(token));
}

function canSelectDuoHost(pic: string, duoOp: string) {
  if (pic.trim().toUpperCase() !== "BAS") return true;
  return duoOp.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).includes("DUO");
}

function getScheduleGroupTypes(records: RecordItem[]) {
  const types = new Map<string, string>();
  records.forEach(record => {
    const type = (record.values.type || "").trim();
    if (type && !types.has(type.toLocaleUpperCase("vi"))) {
      types.set(type.toLocaleUpperCase("vi"), type);
    }
  });
  return Array.from(types.values()).join(", ");
}

function recordDraftKey(division: Division, module: ModuleKey, record: RecordItem, hostGroup = "") {
  const recordId = record.rowNumber > 0
    ? `${record.sourceId || "record"}:${record.rowNumber}`
    : record.id;
  return `${division}:${module}:${module === "hosts" ? hostGroup : ""}:${recordId}`;
}

function isScheduleKept(record: RecordItem) {
  return (record.values.isKeep || "").trim() === "1";
}

function isScheduleCancelled(record: RecordItem) {
  return /^(cancel|hủy|huy)$/i.test((record.values.status || "").trim());
}

function scheduleTimeMinutes(value: string) {
  const match = value.match(/^(\d{1,2}):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function compareScheduleRecords(left: RecordItem, right: RecordItem, year: number) {
  const leftDate = parseRecordDate(left.values.date || "", year);
  const rightDate = parseRecordDate(right.values.date || "", year);
  const dateDifference = (leftDate?.getTime() || 0) - (rightDate?.getTime() || 0);
  if (dateDifference) return dateDifference;

  const leftMinutes = scheduleTimeMinutes(left.values.startTime || "");
  const rightMinutes = scheduleTimeMinutes(right.values.startTime || "");
  return leftMinutes !== null && rightMinutes !== null
    ? leftMinutes - rightMinutes
    : (left.values.startTime || "").localeCompare(right.values.startTime || "");
}

function groupScheduleKeepSessions(records: RecordItem[], year: number): ScheduleSessionGroup[] {
  const groups = new Map<string, RecordItem[]>();
  records.forEach(record => {
    const recordDate = parseRecordDate(record.values.date || "", year);
    const key = [
      record.sourceId || "schedule",
      recordDate ? dateKey(recordDate) : record.values.date || "",
      platformFilterKey(record.values.platform || ""),
      brandFilterKey(record.values.brand || "")
    ].join("|");
    const group = groups.get(key) || [];
    group.push(record);
    groups.set(key, group);
  });

  const sessions: ScheduleSessionGroup[] = [];
  groups.forEach(group => {
    const ordered = [...group].sort((left, right) => compareScheduleRecords(left, right, year));

    let index = 0;
    while (index < ordered.length) {
      const current = ordered[index];
      if (!isScheduleKept(current) || isScheduleCancelled(current)) {
        sessions.push(createScheduleSessionGroup([current]));
        index++;
        continue;
      }

      const chain = [current];
      let nextIndex = index + 1;
      while (nextIndex < ordered.length) {
        const next = ordered[nextIndex];
        if (isScheduleCancelled(next)) break;
        const last = chain[chain.length - 1];
        const lastDate = parseRecordDate(last.values.date || "", year);
        const nextDate = parseRecordDate(next.values.date || "", year);
        if (!lastDate || !nextDate) break;

        const isSameDay = dateKey(lastDate) === dateKey(nextDate);
        const isContinuous = isSameDay && last.values.endTime === next.values.startTime;
        if (!isContinuous) break;

        chain.push(next);
        nextIndex++;
        if (!isScheduleKept(next)) break;
      }

      sessions.push(createScheduleSessionGroup(chain));
      index = nextIndex;
    }
  });

  return sessions.sort((left, right) => compareScheduleRecords(
    left.records[0],
    right.records[0],
    year
  ));
}

function createScheduleSessionGroup(records: RecordItem[]): ScheduleSessionGroup {
  const first = records[0];
  const last = records[records.length - 1];
  return {
    id: first.id,
    sourceId: first.sourceId || "schedule",
    platform: first.values.platform || "",
    brand: first.values.brand || "",
    date: first.values.date || "",
    endDate: last.values.date || first.values.date || "",
    startTime: first.values.startTime || "",
    endTime: last.values.endTime || "",
    records
  };
}

function getScheduleSessionEnd(group: ScheduleSessionGroup, year: number) {
  const endDate = parseRecordDate(group.endDate || group.date, year);
  const endMinutes = scheduleTimeMinutes(group.endTime);
  if (!endDate || endMinutes === null) return null;

  const end = new Date(endDate);
  end.setHours(Math.floor(endMinutes / 60), endMinutes % 60, 0, 0);
  const startDate = parseRecordDate(group.date, year);
  const startMinutes = scheduleTimeMinutes(group.startTime);
  if (startDate && dateKey(startDate) === dateKey(endDate) &&
    startMinutes !== null && endMinutes <= startMinutes) {
    end.setDate(end.getDate() + 1);
  }
  return end;
}

function getScheduleSessionStart(group: ScheduleSessionGroup, year: number) {
  const startDate = parseRecordDate(group.date, year);
  const startMinutes = scheduleTimeMinutes(group.startTime);
  if (!startDate || startMinutes === null) return null;

  const start = new Date(startDate);
  start.setHours(Math.floor(startMinutes / 60), startMinutes % 60, 0, 0);
  return start;
}

function getDashboardLiveCounts(groups: ScheduleSessionGroup[], now: Date, year: number) {
  const brandStates = new Map<string, { active: boolean; finished: boolean }>();
  groups.forEach(group => {
    if (group.records.every(isScheduleCancelled) || !group.brand.trim()) return;
    const start = getScheduleSessionStart(group, year);
    const end = getScheduleSessionEnd(group, year);
    if (!start || !end) return;

    const key = `${platformFilterKey(group.platform)}|${brandFilterKey(group.brand)}`;
    const state = brandStates.get(key) || { active: false, finished: false };
    if (start.getTime() <= now.getTime() && now.getTime() < end.getTime()) state.active = true;
    if (end.getTime() <= now.getTime()) state.finished = true;
    brandStates.set(key, state);
  });

  const states = [...brandStates.values()];
  return {
    live: states.filter(state => state.active).length,
    off: states.filter(state => !state.active && state.finished).length
  };
}

function getScheduleHostNames(record: RecordItem) {
  const isEco = (record.values.pic || "").trim().toUpperCase() === "ECO";
  const host = isEco
    ? record.values.hostEco || record.values.sourceEco || record.values.host || record.values.sourceHost
    : record.values.host || record.values.sourceHost;
  const names = (host || "")
    .split(/\t|\+|,|;|\||\n|\s{2,}/)
    .map(name => name.trim())
    .filter(name => name && name.toUpperCase() !== "X" && (!isEco || name.toUpperCase() !== "ECO"));
  return [...new Map(names.map(name => [name.toLocaleLowerCase("vi"), name])).values()].join(" · ");
}

const initialLibrary: LibraryItem[] = [
  { id: "lib-1", name: "Master lịch livestream", division: "CPD", description: "Sheet nguồn lịch live theo tuần.", updated: "12/11/2026" },
  { id: "lib-2", name: "Booking host", division: "CPD", description: "Lịch booking host và phòng live.", updated: "11/11/2026" },
  { id: "lib-3", name: "P&G livestream master", division: "P&G", description: "Sheet nguồn dành cho division P&G.", updated: "10/11/2026" }
];

const initialAccounts: AdminAccount[] = [
  { username: "root.admin", role: "superadmin", active: true, name: "Root Admin", provisioned: true },
  { username: "ops.admin", role: "admincpd", active: true, name: "Operations CPD", provisioned: true },
  { username: "content.team", role: "adminpng", active: false, name: "Content P&G", provisioned: true }
];

function getRoleLabel(role: AdminRole) {
  if (role === "superadmin") return "Superadmin";
  return role === "admincpd" ? "Admin CPD" : "Admin P&G";
}

function isCpdIdHostGroup(hostGroup: string) {
  const normalizedGroup = hostGroup.trim().toUpperCase();
  return normalizedGroup === "CPD ID" || normalizedGroup === "BAS";
}

function SeasonalLayer() {
  const month = new Date().getMonth() + 1;
  const season = month === 1
    ? { name: "peach", symbol: "✿" }
    : month <= 3
      ? { name: "apricot", symbol: "✿" }
      : month <= 6
        ? { name: "flamboyant", symbol: "✿" }
        : month <= 8
          ? { name: "maple", symbol: "🍁" }
          : month <= 10
            ? { name: "bougainvillea", symbol: "✿" }
            : { name: "snow", symbol: "❄" };
  return (
    <div className={`seasonal-layer season-${season.name}`} aria-hidden="true">
      {Array.from({ length: 18 }, (_, index) => (
        <span
          key={index}
          style={{
            left: `${(index * 37 + 7) % 100}%`,
            animationDelay: `${-((index * 13) % 22)}s`,
            animationDuration: `${18 + (index * 7) % 16}s`,
            "--fall-drift": `${((index * 29) % 120) - 60}px`
          } as CSSProperties}
        >
          {season.symbol}
        </span>
      ))}
    </div>
  );
}

type ThemedSelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

function ThemedSelect({
  ariaLabel,
  className = "",
  disabled = false,
  onChange,
  options,
  value
}: {
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  options: ThemedSelectOption[];
  value: string;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = options.findIndex(option => option.value === value && !option.disabled);
  const selectedOption = options.find(option => option.value === value);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const firstEnabledIndex = options.findIndex(option => !option.disabled);
    const nextIndex = selectedIndex >= 0 ? selectedIndex : firstEnabledIndex;
    setActiveIndex(nextIndex);
    if (nextIndex >= 0) requestAnimationFrame(() => optionRefs.current[nextIndex]?.focus());
  }, [open]);

  function closeMenu() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function moveFocus(currentIndex: number, direction: -1 | 1) {
    for (let step = 1; step <= options.length; step++) {
      const nextIndex = (currentIndex + direction * step + options.length) % options.length;
      if (!options[nextIndex]?.disabled) {
        setActiveIndex(nextIndex);
        optionRefs.current[nextIndex]?.focus();
        return;
      }
    }
  }

  function handleOptionKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus(index, event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const candidates = options.map((option, optionIndex) => option.disabled ? -1 : optionIndex).filter(optionIndex => optionIndex >= 0);
      const nextIndex = event.key === "Home" ? candidates[0] : candidates[candidates.length - 1];
      if (nextIndex !== undefined) {
        setActiveIndex(nextIndex);
        optionRefs.current[nextIndex]?.focus();
      }
    }
  }

  return <div className={`themed-select ${className}`} ref={rootRef}>
    <button
      type="button"
      className="themed-select-trigger"
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listboxId : undefined}
      disabled={disabled}
      ref={triggerRef}
      onClick={() => setOpen(current => !current)}
      onKeyDown={event => {
        if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          event.preventDefault();
          setOpen(true);
        }
      }}
    >
      <span>{selectedOption?.label || value}</span>
      <ChevronDown size={14} aria-hidden="true"/>
    </button>
    {open && <div className="themed-select-menu" id={listboxId} role="listbox" aria-label={ariaLabel}>
      {options.map((option, index) => <button
        key={option.value}
        type="button"
        role="option"
        aria-selected={option.value === value}
        className={`themed-select-option ${option.value === value ? "selected" : ""} ${activeIndex === index ? "active" : ""}`}
        disabled={option.disabled}
        ref={element => { optionRefs.current[index] = element; }}
        onMouseEnter={() => setActiveIndex(index)}
        onKeyDown={event => handleOptionKeyDown(event, index)}
        onClick={() => {
          onChange(option.value);
          closeMenu();
        }}
      >
        <span>{option.label}</span>
        {option.value === value && <Check size={14} aria-hidden="true"/>}
      </button>)}
    </div>}
  </div>;
}

const SHOPEE_BLOCKED_TITLE_TERMS = [
  "số 1", "duy nhất", "tốt nhất", "hoàn tiền 100%", "chắc chắn hết",
  "cam kết chữa khỏi", "trị dứt điểm", "chuyển khoản", "ck", "ngân hàng",
  "số tài khoản", "số điện thoại", "zalo", "facebook", "địa chỉ", "link ngoài",
  "tiktok", "lazada", "tiki"
];

function normalizeTitleText(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d").toLocaleLowerCase("vi")
    .replace(/[^\p{L}\p{N}%]+/gu, " ").trim();
}

function getShopeeBlockedTerm(title: string) {
  const normalizedTitle = ` ${normalizeTitleText(title)} `;
  return SHOPEE_BLOCKED_TITLE_TERMS.find(term => {
    const normalizedTerm = normalizeTitleText(term);
    return normalizedTerm === "ck"
      ? new RegExp(`(^|\\s)${normalizedTerm}(\\s|$)`).test(normalizedTitle)
      : normalizedTitle.includes(` ${normalizedTerm} `);
  });
}

function getComposedTitleLength(values: Record<string, string>, maxHostCodeLength: number) {
  const parts: number[] = [];
  if (values.hostFlag === "1") parts.push(maxHostCodeLength);
  if (values.timeFlag === "1") parts.push(2);
  if (values.dateFlag === "1") parts.push(5);
  parts.push(Array.from(values.title || "").length);
  return parts.reduce((total, length) => total + length, Math.max(0, parts.length - 1));
}

function canAccessDivision(role: AdminRole | undefined, division: Division) {
  if (role === "admincpd") return division === "CPD";
  if (role === "adminpng") return division === "P&G";
  return true;
}

function getDisplayValue(module: ModuleKey, record: RecordItem, key: string) {
  const value = record.values;
  if (module === "schedules" && key === "time") return `${value.startTime || "—"} – ${value.endTime || "—"}`;
  if (module === "schedules" && key === "host") {
    const isEco = (value.pic || "").trim().toUpperCase() === "ECO";
    const selectedHost = isEco
      ? value.hostEco || value.sourceEco || value.host || value.sourceHost
      : value.host || value.sourceHost;
    const host = selectedHost?.trim().toUpperCase() === "ECO" ? "" : selectedHost;
    return [host, value.pic ? `PIC: ${value.pic}` : ""].filter(Boolean).join(" · ") || "—";
  }
  if (module === "titles" && key === "flags") {
    return [["Mã host", value.hostFlag], ["Giờ", value.timeFlag], ["Ngày", value.dateFlag]]
      .filter(([, flag]) => flag === "1").map(([label]) => label).join(" · ") || "Không ghép";
  }
  return value[key] || "—";
}

const TITLE_FLAG_FIELDS = [
  ["hostFlag", "Mã host"],
  ["timeFlag", "Giờ"],
  ["dateFlag", "Ngày"]
] as const;

function statusClass(value = "") {
  if (/hủy|cancel|declined/i.test(value)) return "status status-red";
  if (/hoàn tất|done|accepted|đang live|đang hoạt động/i.test(value)) return "status status-green";
  if (/sắp live|processing|pending/i.test(value)) return "status status-amber";
  return "status status-blue";
}

function parseRecordDate(value: string, year: number) {
  const text = String(value || "").trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const localized = text.match(/^(\d{1,2})[/. -](\d{1,2})(?:[/. -](\d{2,4}))?/);
  let recordYear: number;
  let month: number;
  let day: number;
  if (iso) {
    recordYear = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (localized) {
    const first = Number(localized[1]);
    const second = Number(localized[2]);
    if (first <= 12 && second > 12) {
      month = first;
      day = second;
    } else {
      day = first;
      month = second;
    }
    recordYear = localized[3]
      ? Number(localized[3].length === 2 ? `20${localized[3]}` : localized[3])
      : year;
  } else {
    return null;
  }
  const parsed = new Date(recordYear, month - 1, day);
  if (parsed.getFullYear() !== recordYear || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) return null;
  return parsed;
}

function platformFilterKey(value: string) {
  const normalized = value.trim().toLocaleUpperCase("vi");
  if (normalized.includes("TIKTOK") || normalized === "TTS") return "TTS";
  if (normalized.includes("SHOPEE") || normalized === "SHP") return "SHP";
  return normalized;
}

function brandFilterKey(value: string) {
  return value.trim().toLocaleUpperCase("vi").replace(/[^A-Z0-9]/g, "");
}

function displayBrandName(value: string) {
  const key = brandFilterKey(value);
  return CPD_BRAND_LABELS[key] || value.trim();
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function scheduleDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getBackgroundAsset(value: string) {
  const raw = value.trim();
  if (!raw) return null;
  const idFromUrl = raw.match(/(?:\/d\/|[?&]id=)([-\w]+)/i)?.[1];
  const isBareDriveId = /^[A-Za-z0-9_-]{20,}$/.test(raw);
  const driveId = idFromUrl || (isBareDriveId ? raw : "");
  const url = /^https?:\/\//i.test(raw)
    ? raw
    : driveId ? `https://drive.google.com/file/d/${driveId}/view` : "";
  const preview = driveId
    ? `https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`
    : url && /\.(?:png|jpe?g|webp|gif)(?:[?#]|$)/i.test(url) ? url : "";
  return { url, preview };
}

function BackgroundCard({ record, onEdit }: { record: RecordItem; onEdit: (record: RecordItem) => void }) {
  const [failedPreviews, setFailedPreviews] = useState<Record<string, boolean>>({});
  const assets = [
    { key: "link1", label: "Hình 1", note: record.values.note1 || "", value: record.values.link1 || "" },
    { key: "link2", label: "Hình 2", note: record.values.note2 || "", value: record.values.link2 || "" }
  ].map(item => ({ ...item, asset: getBackgroundAsset(item.value) }));
  const previewItems = assets.some(item => item.value.trim())
    ? assets.filter(item => item.value.trim())
    : [assets[0]];
  const brandInitials = (record.values.brand || "BG").slice(0, 2).toLocaleUpperCase("vi");

  return <article className="background-card">
    <div className={`background-preview-grid ${previewItems.length === 1 ? "single" : ""}`}>
      {previewItems.map(item => {
        const preview = item.asset?.preview && !failedPreviews[item.key] ? item.asset.preview : "";
        const contents = <>
          <div className="background-preview-fallback"><b>{brandInitials}</b><span>{item.value ? "Không thể xem trước ảnh" : "Chưa có hình"}</span></div>
          {preview && <img className="background-preview-image" src={preview} alt={`${record.values.brand || "Background"} · ${item.label}`} loading="lazy" onError={() => setFailedPreviews(current => ({ ...current, [item.key]: true }))}/>}
          <span className="background-preview-label">{item.label}</span>
          {item.asset?.url && <span className="background-preview-open"><ExternalLink size={13}/></span>}
        </>;
        return item.asset?.url
          ? <a className="background-preview-tile" href={item.asset.url} target="_blank" rel="noreferrer" key={item.key} aria-label={`Mở ${item.label} của ${record.values.brand || "background"}`}>{contents}</a>
          : <div className="background-preview-tile" key={item.key}>{contents}</div>;
      })}
      <span className="background-type-badge">{record.values.type || "Background"}</span>
    </div>
    <div className="background-card-content">
      <div className="background-card-title">
        <span className="background-card-identity"><small>{record.values.platform || "Chưa chọn sàn"}</small><b>{record.values.brand || "Chưa đặt tên brand"}</b></span>
        <button type="button" className="outline-button background-card-edit" onClick={() => onEdit(record)}><Pencil size={14}/> Sửa</button>
      </div>
      <div className="background-links">
        {assets.map(item => item.asset?.url
          ? <a className="background-resource" href={item.asset.url} target="_blank" rel="noreferrer" key={item.key}>
              <Image size={15}/><span><b>{item.label}</b><small>{item.note || "Mở hình trên Drive"}</small></span><ExternalLink size={13}/>
            </a>
          : <div className="background-resource is-empty" key={item.key}>
              <Image size={15}/><span><b>{item.label}</b><small>{item.value ? "Liên kết chưa đúng định dạng" : "Chưa có liên kết"}</small></span>
            </div>)}
      </div>
      {record.values.sharedNote && <p className="background-shared-note">{record.values.sharedNote}</p>}
    </div>
  </article>;
}

export default function App() {
  const [screen, setActiveScreen] = useState<Screen>("dashboard");
  const [division, setDivision] = useState<Division>("CPD");
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [query, setQuery] = useState("");
  const [theme, setTheme] = useState<ThemeMode>(() => localStorage.getItem("force-shadow-theme-v2") === "dark" ? "dark" : "light");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem("fs-sidebar-collapsed") === "true");
  const [adminSession, setAdminSession] = useState<AdminSession | null>(() => getAdminSession());
  const [dashboardSchedules, setDashboardSchedules] = useState<RecordItem[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginPending, setLoginPending] = useState(false);
  const [loginGreeting] = useState(() => {
    const greetings = [
      "Chúc bạn một ngày thuận lợi!",
      "Chào bạn, sẵn sàng bắt đầu nhé!",
      "Chúc bạn làm việc thật hiệu quả!",
      "Mong bạn có một ngày nhiều niềm vui!",
      "Khởi lên! Khởi lên!"
    ];
    return greetings[Math.floor(Math.random() * greetings.length)] || greetings[0];
  });
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RecordItem | undefined>();
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploadingDrafts, setUploadingDrafts] = useState(false);
  const [uploadStage, setUploadStage] = useState("");
  const [uploadNotice, setUploadNotice] = useState(false);
  const [noticeContext, setNoticeContext] = useState<"upload" | "library-success" | "library-error" | "library-refresh-error">("upload");
  const [recordDrafts, setRecordDrafts] = useState<Record<string, RecordDraft>>({});
  const [toast, setToast] = useState("");
  const [toastTone, setToastTone] = useState<"success" | "error">("success");
  const [cacheRefreshWarning, setCacheRefreshWarning] = useState(false);
  const [cacheRevision, setCacheRevision] = useState(0);
  const [deferredRefreshCacheKey, setDeferredRefreshCacheKey] = useState<string | null>(null);
  const [hostGroup, setHostGroup] = useState("ECO ID");
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<string | null>(null);
  const [equipmentSpecsOpen, setEquipmentSpecsOpen] = useState(false);
  const [equipmentSpecsLoading, setEquipmentSpecsLoading] = useState(false);
  const [equipmentSpecsError, setEquipmentSpecsError] = useState("");
  const [equipmentSpecsRecord, setEquipmentSpecsRecord] = useState<RecordItem | null>(null);
  const [equipmentSpecsSection, setEquipmentSpecsSection] = useState<EquipmentSpecSection>("camera");
  const [equipmentSpecsEditing, setEquipmentSpecsEditing] = useState(false);
  const [equipmentSpecsSaving, setEquipmentSpecsSaving] = useState(false);
  const [equipmentSpecsDraft, setEquipmentSpecsDraft] = useState<Record<string, string>>({});
  const [scheduleHostRecords, setScheduleHostRecords] = useState<{ eco: RecordItem[]; cpd: RecordItem[] }>({
    eco: [],
    cpd: []
  });
  const [filterPlatform, setFilterPlatform] = useState("all");
  const [filterBrand, setFilterBrand] = useState("all");
  const [maxHostCodeLength, setMaxHostCodeLength] = useState(6);
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [now, setNow] = useState(() => new Date());
  const [library, setLibrary] = useState(initialLibrary);
  const [libraryFilter, setLibraryFilter] = useState<"all" | Division>("all");
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryModal, setLibraryModal] = useState(false);
  const [librarySaving, setLibrarySaving] = useState(false);
  const [editingLibraryId, setEditingLibraryId] = useState<string | undefined>();
  const [libraryDraft, setLibraryDraft] = useState({ name: "", description: "", url: "" });
  const [demoRole, setDemoRole] = useState<AdminRole>("admincpd");
  const [accounts, setAccounts] = useState(initialAccounts);
  const [accountModal, setAccountModal] = useState(false);
  const [accountModalMode, setAccountModalMode] = useState<"create" | "edit" | "profile">("create");
  const [accountDraft, setAccountDraft] = useState<AdminAccountDraft>({
    username: "", password: "", name: "", role: "admincpd", avatar: "", active: true
  });
  const [profileDraft, setProfileDraft] = useState({ password: "", avatar: "" });
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const isDataModule = moduleKeys.includes(screen as ModuleKey);

  useEffect(() => {
    const handleExpiredSession = (event: Event) => {
      const message = (event as CustomEvent<string>).detail;
      setLoginError(message || "Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.");
      setAdminSession(null);
      setRecords([]);
      setDashboardSchedules([]);
      setRecordDrafts({});
      setAccountModal(false);
      setLibraryModal(false);
    };
    window.addEventListener(ADMIN_SESSION_EXPIRED_EVENT, handleExpiredSession);
    return () => window.removeEventListener(ADMIN_SESSION_EXPIRED_EVENT, handleExpiredSession);
  }, []);
  const module = (isDataModule ? screen : "schedules") as ModuleKey;
  const config = moduleConfig[module];
  const activeAdminRole = isBackendEnabled ? adminSession?.role : demoRole;
  const effectiveHostGroup = module === "equipment"
    ? ""
    : module === "hosts" ? activeAdminRole === "adminpng" ? "CPD ID" : hostGroup
      : module === "schedules" ? "ECO ID" : "";
  const moduleScheduleDate = module === "schedules" ? scheduleDateKey(selectedDate) : undefined;
  const dashboardScheduleDate = scheduleDateKey(now);
  const moduleCacheKey = adminSession
    ? `records:${adminSession.username}:${division}:${module}:${effectiveHostGroup}${moduleScheduleDate ? `:${moduleScheduleDate}` : ""}`
    : "";
  const cpdIdHostGroup = module === "hosts" && isCpdIdHostGroup(effectiveHostGroup);
  const canEditHost = !cpdIdHostGroup || activeAdminRole === "superadmin" || activeAdminRole === "admincpd";
  const canManageCpdId = activeAdminRole === "superadmin";
  const canCreate = (module === "hosts" && division === "CPD" && (!cpdIdHostGroup || canManageCpdId)) || module === "equipment";
  const canDelete = (module === "hosts" && division === "CPD" && (!cpdIdHostGroup || canManageCpdId)) || module === "equipment";
  const canManageLibrary = isBackendEnabled ? adminSession?.role === "superadmin" : demoRole === "superadmin";
  const canManageLibraryDivision = (targetDivision: Division) =>
    activeAdminRole === "superadmin" ||
    (activeAdminRole === "admincpd" && targetDivision === "CPD") ||
    (activeAdminRole === "adminpng" && targetDivision === "P&G");

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("force-shadow-theme-v2", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("fs-sidebar-collapsed", String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    setFilterPlatform("all");
    setFilterBrand("all");
  }, [screen, division]);

  useEffect(() => {
    setSelectedEquipmentId(null);
  }, [division]);

  useEffect(() => {
    if (screen !== "dashboard") return;
    const updateClock = () => setNow(new Date());
    updateClock();
    const timer = window.setInterval(updateClock, 15_000);
    return () => window.clearInterval(timer);
  }, [screen]);

  useEffect(() => {
    if (!isDataModule) return;
    setQuery("");
    if (isBackendEnabled && !adminSession) return;
    if (!isBackendEnabled) {
      setRecords([]);
      let active = true;
      const request = module === "schedules" && division === "CPD"
        ? Promise.all([
          listRecords(module, division, effectiveHostGroup),
          listRecords("hosts", division, "ECO ID")
        ]).then(([scheduleRows, ecoHosts]) => {
          if (!active) return;
          setRecords(scheduleRows);
          setScheduleHostRecords({ eco: ecoHosts, cpd: [] });
        })
        : listRecords(module, division, effectiveHostGroup)
          .then(result => { if (active) setRecords(result); });
      request
        .catch(error => {
          if (active) setToast(error instanceof Error ? error.message : "Không thể tải dữ liệu.");
        });
      return () => { active = false; };
    }
    if (!adminSession) return;
    const cacheKey = moduleCacheKey;
    const cached = peekCachedRecords(cacheKey);
    if (cached) {
      setRecords(cached.map(record => ({
        ...record,
        id: record.id || `${record.sourceId || "record"}:${record.rowNumber}`
      })));
    } else {
      setRecords([]);
    }
    let active = true;
    loadAdminBootstrap(division, module, effectiveHostGroup, moduleScheduleDate)
      .then(bootstrap => {
        if (!active) return;
        if (bootstrap.error) {
          setToastTone("error");
          setToast(bootstrap.error);
        }
        const hostsEco = bootstrap.hostsEco || [];
        const hostsBas = bootstrap.hostsBas || [];
        const hostCodeLengths = [...hostsEco, ...hostsBas]
          .map(host => Array.from(host.values.hostCode || "").length)
          .filter(Boolean);
        if (hostCodeLengths.length) setMaxHostCodeLength(Math.max(...hostCodeLengths));
        if (module === "schedules" && division === "CPD") {
          setScheduleHostRecords({ eco: hostsEco, cpd: [] });
        }
        const result = module === "schedules" ? bootstrap.schedules || []
          : module === "backgrounds" ? bootstrap.backgrounds || []
            : module === "titles" ? bootstrap.titles || []
              : module === "equipment" ? bootstrap.equipment || []
                : effectiveHostGroup === "ECO ID" ? hostsEco : hostsBas;
        setRecords(result.map(record => ({
          ...record,
          id: record.id || `${record.sourceId || "record"}:${record.rowNumber}`
        })));
        setCacheRevision(revision => revision + 1);
      })
      .catch(error => {
        if (!active) return;
        const message = error instanceof Error ? error.message : "Không thể tải dữ liệu.";
        setToastTone("error");
        setToast(message);
      });
    return () => { active = false; };
  }, [module, isDataModule, division, hostGroup, effectiveHostGroup, moduleScheduleDate, adminSession]);

  useEffect(() => {
    if (!isDataModule || !isBackendEnabled || !adminSession) {
      setCacheRefreshWarning(false);
      return;
    }
    const expiresAt = getReadCacheExpiresAt(moduleCacheKey);
    if (!expiresAt) {
      setCacheRefreshWarning(false);
      return;
    }
    const warningTimer = window.setTimeout(
      () => setCacheRefreshWarning(true),
      Math.max(0, expiresAt - Date.now() - CACHE_REFRESH_WARNING_MS)
    );
    const refreshTimer = window.setTimeout(() => {
      if (uploadingDrafts) {
        setCacheRefreshWarning(true);
        setDeferredRefreshCacheKey(moduleCacheKey);
      } else {
        setCacheRefreshWarning(false);
        void refreshModuleData(true);
      }
    }, Math.max(0, expiresAt - Date.now()));
    return () => {
      window.clearTimeout(warningTimer);
      window.clearTimeout(refreshTimer);
    };
  }, [moduleCacheKey, module, isDataModule, cacheRevision, uploadingDrafts]);

  useEffect(() => {
    if (!deferredRefreshCacheKey) return;
    if (deferredRefreshCacheKey !== moduleCacheKey) {
      setDeferredRefreshCacheKey(null);
      setCacheRefreshWarning(false);
      return;
    }
    if (uploadingDrafts) return;
    const expiredCacheKey = deferredRefreshCacheKey;
    setDeferredRefreshCacheKey(null);
    const expiresAt = getReadCacheExpiresAt(expiredCacheKey);
    if (!expiresAt || expiresAt <= Date.now()) void refreshModuleData(true);
  }, [deferredRefreshCacheKey, uploadingDrafts, moduleCacheKey]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const closeOnOutsideClick = (event: Event) => {
      if (event.target instanceof Node && !accountMenuRef.current?.contains(event.target)) {
        setAccountMenuOpen(false);
      }
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setAccountMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    if (screen !== "dashboard") return;
    if (!isBackendEnabled) {
      let active = true;
      setDashboardLoading(true);
      listRecords("schedules", division, "ECO ID")
        .then(result => {
          if (active) setDashboardSchedules(result);
        })
        .catch(error => {
          if (active) setToast(error instanceof Error ? error.message : "Không thể tải lịch.");
        })
        .finally(() => {
          if (active) setDashboardLoading(false);
        });
      return () => { active = false; };
    }
    if (!adminSession) return;
    const dashboardCacheKey = `records:${adminSession.username}:${division}:schedules:ECO ID:${dashboardScheduleDate}`;
    const cached = peekCachedRecords(dashboardCacheKey);
    if (cached) {
      const schedules = cached.map(record => ({
      ...record,
      id: record.id || `${record.sourceId || "record"}:${record.rowNumber}`
      }));
      setDashboardSchedules(schedules);
      setRecords(schedules);
      setDashboardLoading(false);
    } else {
      setDashboardSchedules([]);
      setDashboardLoading(true);
    }
    let active = true;
    loadAdminBootstrap(division, "dashboard", "ECO ID", dashboardScheduleDate)
      .then(bootstrap => {
        if (active) {
          const schedules = (bootstrap.schedules || []).map(record => ({
            ...record,
            id: record.id || `${record.sourceId || "record"}:${record.rowNumber}`
          }));
          setDashboardSchedules(schedules);
          setRecords(schedules);
          setDashboardLoading(false);
        }
      })
      .catch(error => {
        if (!active) return;
        setDashboardLoading(false);
        setToast(error instanceof Error ? error.message : "Không thể tải lịch.");
      });
    return () => { active = false; };
  }, [screen, adminSession, division, dashboardScheduleDate]);

  useEffect(() => {
    if (screen !== "admin-users" || !isBackendEnabled || !adminSession) return;
    let active = true;
    listAdminAccounts()
      .then(result => { if (active) setAccounts(result); })
      .catch(error => {
        if (active) setToast(error instanceof Error ? error.message : "Không thể tải danh sách tài khoản.");
      });
    return () => { active = false; };
  }, [screen, adminSession]);

  useEffect(() => {
    if (screen !== "library" || !isBackendEnabled || !adminSession) return;
    let active = true;
    listAdminLibrary()
      .then(result => {
        if (!active) return;
        setLibrary(result.map(item => ({
          id: item.id,
          rowNumber: item.rowNumber,
          version: item.version,
          name: item.name,
          division: item.division,
          description: item.description,
          updated: item.updated,
          url: item.url
        })));
      })
      .catch(error => {
        if (active) {
          setToastTone("error");
          setToast(error instanceof Error ? error.message : "Không thể tải thư viện.");
        }
      });
    return () => { active = false; };
  }, [screen, adminSession]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast("");
      setUploadNotice(false);
      setToastTone("success");
    }, uploadNotice ? 6000 : 3000);
    return () => window.clearTimeout(timer);
  }, [toast, uploadNotice]);

  useEffect(() => {
    if (!uploadingDrafts) return;
    const blockKeyboardInput = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", blockKeyboardInput, true);
    window.addEventListener("keypress", blockKeyboardInput, true);
    window.addEventListener("keyup", blockKeyboardInput, true);
    return () => {
      window.removeEventListener("keydown", blockKeyboardInput, true);
      window.removeEventListener("keypress", blockKeyboardInput, true);
      window.removeEventListener("keyup", blockKeyboardInput, true);
    };
  }, [uploadingDrafts]);

  const currentDivisionDrafts = Object.entries(recordDrafts)
    .filter(([, draft]) => draft.division === division);
  const pendingDraftCount = currentDivisionDrafts.length;
  const displayedRecords = useMemo(() => {
    const activeDrafts = Object.entries(recordDrafts).filter(([, draft]) =>
      draft.division === division &&
      draft.module === module &&
      ((module !== "hosts" && module !== "equipment") || draft.hostGroup === effectiveHostGroup)
    );
    const draftByKey = new Map(activeDrafts);
    const visibleRecords = records.flatMap(record => {
      const key = recordDraftKey(division, module, record, effectiveHostGroup);
      const draft = draftByKey.get(key);
      if (draft?.operation === "delete") return [];
      return [draft?.values ? { ...record, values: { ...record.values, ...draft.values } } : record];
    });
    const createdRecords = activeDrafts
      .filter(([, draft]) => draft.operation === "create")
      .map(([, draft]) => ({ ...draft.record, values: draft.values || draft.record.values }));
    return [...visibleRecords, ...createdRecords];
  }, [records, recordDrafts, division, module, effectiveHostGroup]);
  const recordBrands = useMemo(() => division === "CPD" ? CPD_BRANDS : Array.from(new Set(displayedRecords
    .map(record => record.values.brand?.trim())
    .filter((brand): brand is string => Boolean(brand))))
    .sort((left, right) => left.localeCompare(right, "vi")), [displayedRecords, division]);
  const roomOptions = useMemo(() => Array.from(new Set([
    ...DEFAULT_LIVE_ROOMS,
    ...displayedRecords.map(record => record.values.room?.trim() || ""),
    formValues.room?.trim() || ""
  ].filter(Boolean))).sort((left, right) => left.localeCompare(right, "vi")), [displayedRecords, formValues.room]);
  const isCpdMonthlyScheduleEdit = division === "CPD" && module === "schedules" && isCpdMonthlyScheduleSource(editing?.sourceId);
  const schedulePicIsEco = (formValues.pic || editing?.values.pic || "").trim().toUpperCase() === "ECO";
  const scheduleCanSelectHost = canSelectScheduleHost(
    formValues.pic || editing?.values.pic || "",
    editing?.values.sourceDuoOp || ""
  );
  const scheduleCanSelectDuo = canSelectDuoHost(
    formValues.pic || editing?.values.pic || "",
    editing?.values.sourceDuoOp || ""
  );
  const scheduleHostField = schedulePicIsEco ? "hostEco" : "host";
  const scheduleHostDirectory = scheduleHostRecords.eco;
  const scheduleHostChoices = useMemo(
    () => getHostChoices(scheduleHostDirectory, formValues[scheduleHostField] || "", !schedulePicIsEco),
    [scheduleHostDirectory, formValues[scheduleHostField], scheduleHostField, schedulePicIsEco]
  );

  useEffect(() => {
    if (filterBrand !== "all" &&
      !recordBrands.some(brand => brandFilterKey(brand) === brandFilterKey(filterBrand))) {
      setFilterBrand("all");
    }
  }, [filterBrand, recordBrands]);

  const filtered = useMemo(() => displayedRecords.filter(record => {
    const matchesQuery = !query ||
      JSON.stringify(record.values).toLocaleLowerCase("vi").includes(query.toLocaleLowerCase("vi"));
    if (!matchesQuery || !["backgrounds", "titles"].includes(module)) return matchesQuery;
    const matchesPlatform = filterPlatform === "all" ||
      platformFilterKey(record.values.platform || "") === filterPlatform;
    const matchesBrand = filterBrand === "all" ||
      brandFilterKey(record.values.brand || "") === brandFilterKey(filterBrand);
    return matchesPlatform && matchesBrand;
  }), [displayedRecords, query, module, filterPlatform, filterBrand]);
  const selectedEquipment = module === "equipment"
    ? displayedRecords.find(record => record.id === selectedEquipmentId)
    : undefined;
  const equipmentSpecColumns = equipmentSettingsConfig.columns.filter(column => {
    if (equipmentSpecsSection === "camera") return column.key.startsWith("cam1") || column.key.startsWith("cam2");
    if (equipmentSpecsSection === "lighting") return ["leftLight", "leftLightWb", "rightLight", "rightLightWb", "ringLight"].includes(column.key);
    return ["videoEncoder", "bitrate", "obsBase", "obsOutput", "commonFps", "note"].includes(column.key);
  });

  const scheduleRecords = displayedRecords;
  const allDailySessionGroups = useMemo(() => groupScheduleKeepSessions(
    scheduleRecords,
    selectedDate.getFullYear()
  ), [scheduleRecords, selectedDate.getFullYear()]);
  const dailySessionGroups = useMemo(() => allDailySessionGroups.filter(group => {
    const groupDate = parseRecordDate(group.date, selectedDate.getFullYear());
    if (!groupDate || dateKey(groupDate) !== dateKey(selectedDate)) return false;
    if (filterPlatform !== "all" && platformFilterKey(group.platform) !== filterPlatform) return false;
    if (filterBrand !== "all" &&
      brandFilterKey(group.brand) !== brandFilterKey(filterBrand)) return false;
    return true;
  }), [allDailySessionGroups, selectedDate, filterPlatform, filterBrand]);
  const today = now;
  const todayYear = today.getFullYear();
  const todayKey = dateKey(today);
  const todaySessionGroups = useMemo(() => groupScheduleKeepSessions(
    dashboardSchedules,
    todayYear
  ).filter(group => {
    const groupDate = parseRecordDate(group.date, todayYear);
    return Boolean(groupDate && dateKey(groupDate) === todayKey);
  }), [dashboardSchedules, todayYear, todayKey]);
  const todayLiveCounts = useMemo(
    () => getDashboardLiveCounts(todaySessionGroups, today, todayYear),
    [todaySessionGroups, today, todayYear]
  );
  const screenTitle = isDataModule ? config.title
    : screen === "dashboard" ? "Tổng quan" : screen === "library" ? "Thư viện" : screen === "admin-users" ? "Tài khoản admin"
      : "Warning Checking";
  const normalizedLibrarySearch = librarySearch.trim().toLocaleLowerCase();
  const visibleLibrary = library.filter(item =>
    (libraryFilter === "all" || item.division === libraryFilter) &&
    (!normalizedLibrarySearch || item.name.toLocaleLowerCase().includes(normalizedLibrarySearch))
  );
  const canManageVisibleLibrary = visibleLibrary.some(item => canManageLibraryDivision(item.division)) ||
    canManageLibraryDivision(division);
  const ownAccount = accounts.find(account =>
    account.username === (isBackendEnabled ? adminSession?.username : undefined)
  ) || accounts.find(account => account.role === demoRole);
  const activeProfile = ownAccount;
  const activeProfileName = activeProfile?.name || (isBackendEnabled ? adminSession?.username : "Admin CPD");
  const activeProfileInitials = activeProfileName?.slice(0, 2).toUpperCase() || "AD";

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    setLoginPending(true);
    setLoginError("");
    try {
      const session = await loginAdmin(loginUsername, loginPassword);
      setAdminSession(session);
      setDemoRole(session.role);
      if (session.role === "admincpd") setDivision("CPD");
      if (session.role === "adminpng") setDivision("P&G");
      const activeDivision = session.role === "adminpng" ? "P&G" : session.role === "admincpd" ? "CPD" : division;
      const cachedSchedules = peekCachedRecords(
        `records:${session.username}:${activeDivision}:schedules:ECO ID:${dashboardScheduleDate}`
      );
      setRecords(cachedSchedules?.map(record => ({
        ...record,
        id: record.id || `${record.sourceId || "record"}:${record.rowNumber}`
      })) || []);
      setDashboardSchedules(cachedSchedules?.map(record => ({
        ...record,
        id: record.id || `${record.sourceId || "record"}:${record.rowNumber}`
      })) || []);
      setDashboardLoading(!cachedSchedules);
      setActiveScreen("dashboard");
      setLoginPassword("");
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "Không thể đăng nhập.");
    } finally {
      setLoginPending(false);
    }
  }

  async function refreshModuleData(automatic = false) {
    if (!isDataModule) return;
    setCacheRefreshWarning(false);
    try {
      const refreshed = await listRecords(module, division, effectiveHostGroup, true, moduleScheduleDate);
      setRecords(refreshed);
      if (module === "schedules" && division === "CPD") {
        const ecoHosts = await listRecords("hosts", division, "ECO ID", true);
        setScheduleHostRecords({ eco: ecoHosts, cpd: [] });
      }
      setCacheRevision(revision => revision + 1);
      setToast(automatic ? `Dữ liệu ${config.title} đã được tự động làm mới.` : "Đã tải lại dữ liệu mới nhất.");
      setToastTone("success");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể tải lại dữ liệu.");
      setToastTone("error");
    }
  }

  async function handleLogout() {
    setLogoutPending(true);
    try {
      await logoutAdmin();
    } catch (error) {
      setToastTone("error");
      setToast(error instanceof Error ? error.message : "Không thể xác nhận đăng xuất với Apps Script.");
    } finally {
      clearAdminSession(true);
      setAdminSession(null);
      setRecords([]);
      setDashboardSchedules([]);
      setRecordDrafts({});
      setLogoutConfirmOpen(false);
      setLogoutPending(false);
    }
  }

  function openCreate() {
    if (module === "hosts" && isCpdIdHostGroup(effectiveHostGroup) && !canManageCpdId) {
      setToast("Chỉ Superadmin được thêm mới mã CPD ID.");
      setToastTone("error");
      return;
    }
    setEditing(undefined);
    setFormValues(Object.fromEntries(config.fields.map(field => [
      field.key,
      field.key === "division"
        ? (division === "P&G" ? "PNG" : "CPD")
        : field.type === "select" ? (field.options?.[0] || "0") : ""
    ])));
    setFormOpen(true);
  }

  async function openEquipmentSpecs(record: RecordItem, section: EquipmentSpecSection) {
    setEquipmentSpecsSection(section);
    setEquipmentSpecsOpen(true);
    setEquipmentSpecsEditing(false);
    setEquipmentSpecsLoading(true);
    setEquipmentSpecsError("");
    setEquipmentSpecsRecord(null);
    const initialDraft: Record<string, string> = {};
    equipmentSettingsConfig.columns.forEach(column => { initialDraft[column.key] = ""; });
    initialDraft.division = record.values.division || (division === "P&G" ? "PNG" : "CPD");
    initialDraft.room = record.values.room || "";
    initialDraft.live = record.values.live || "";
    setEquipmentSpecsDraft(initialDraft);
    const normalize = (value: string) => value.trim().toLocaleUpperCase("vi").replace(/\s+/g, " ");
    try {
      const settings = await listRecords("equipment", division, "THONG_SO");
      const roomMatches = settings.filter(item =>
        normalize(item.values.room || "") === normalize(record.values.room || "")
      );
      const live = normalize(record.values.live || "");
      const matchedRecord =
        roomMatches.find(item => live && normalize(item.values.live || "") === live) ||
        roomMatches[0] ||
        null;
      setEquipmentSpecsRecord(matchedRecord);
      if (matchedRecord) setEquipmentSpecsDraft(current => ({ ...current, ...matchedRecord.values }));
    } catch (error) {
      setEquipmentSpecsError(error instanceof Error ? error.message : "Không thể tải thông số chi tiết.");
    } finally {
      setEquipmentSpecsLoading(false);
    }
  }

  async function saveEquipmentSpecs() {
    if (!selectedEquipment) return;
    setEquipmentSpecsSaving(true);
    try {
      await saveRecord("equipment", equipmentSpecsDraft, equipmentSpecsRecord || undefined, division, "THONG_SO");
      const refreshed = await listRecords("equipment", division, "THONG_SO", true);
      const normalize = (value: string) => value.trim().toLocaleUpperCase("vi").replace(/\s+/g, " ");
      const room = normalize(equipmentSpecsDraft.room || selectedEquipment.values.room || "");
      const live = normalize(equipmentSpecsDraft.live || selectedEquipment.values.live || "");
      const updatedRecord = refreshed.find(item =>
        normalize(item.values.room || "") === room &&
        normalize(item.values.live || "") === live
      );
      if (!updatedRecord) throw new Error("Đã lưu nhưng không tìm thấy thông số vừa cập nhật. Hãy tải lại dữ liệu.");
      setEquipmentSpecsRecord(updatedRecord);
      setEquipmentSpecsDraft(updatedRecord.values);
      setEquipmentSpecsEditing(false);
      setToast("Đã lưu thông số chi tiết.");
      setToastTone("success");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể lưu thông số chi tiết.");
      setToastTone("error");
    } finally {
      setEquipmentSpecsSaving(false);
    }
  }

  async function openEdit(record: RecordItem) {
    if (module === "hosts" && isCpdIdHostGroup(effectiveHostGroup) && !canEditHost) {
      setToast("Bạn chỉ có quyền xem CPD ID.");
      setToastTone("error");
      return;
    }
    if (division === "CPD" && module === "schedules" && isCpdMonthlyScheduleSource(record.sourceId)) {
      try {
        const eco = await listRecords("hosts", division, "ECO ID");
        setScheduleHostRecords({ eco, cpd: [] });
      } catch (error) {
        setToast(`Không thể tải danh sách host: ${error instanceof Error ? error.message : "Lỗi không xác định"}`);
        return;
      }
    }
    if (module === "titles" && platformFilterKey(record.values.platform || "") === "TTS") {
      try {
        const [ecoHosts, basHosts] = await Promise.all([
          listRecords("hosts", division, "ECO ID"),
          listRecords("hosts", division, "CPD ID")
        ]);
        const codes = [...ecoHosts, ...basHosts]
          .map(host => host.values.hostCode || "")
          .filter(Boolean);
        if (codes.length) {
          setMaxHostCodeLength(Math.max(...codes.map(code => Array.from(code).length)));
        }
      } catch (error) {
        setToast(`Không thể tải mã host để ước tính độ dài: ${error instanceof Error ? error.message : "Lỗi không xác định"}`);
      }
    }
    const editableValues = { ...record.values };
    if (module === "schedules") {
      if (isScheduleCancelled(record)) editableValues.status = "cancel";
      if (!canSelectDuoHost(record.values.pic || "", record.values.sourceDuoOp || "")) {
        editableValues.douHost = "";
      }
    }
    setEditing(record);
    setFormValues({
      ...editableValues,
      ...(module === "schedules" ? { isKeep: isScheduleKept(record) ? "1" : "0" } : {})
    });
    setFormOpen(true);
  }

  function updateScheduleHostSelection(field: string, index: number, value: string) {
    setFormValues(current => {
      const hosts = (current[field] || "").split("|");
      hosts[index] = value;
      if (index === 0 && !value) hosts[1] = "";
      return { ...current, [field]: hosts.filter(Boolean).join("|") };
    });
  }

  function toggleScheduleKeep(record: RecordItem) {
    const key = recordDraftKey(division, "schedules", record);
    setRecordDrafts(current => {
      const existingDraft = current[key];
      const currentValues = { ...record.values, ...existingDraft?.values };
      return {
        ...current,
        [key]: {
          division,
          module: "schedules",
          hostGroup: "ECO ID",
          operation: "save",
          record: existingDraft?.record || record,
          values: { ...currentValues, isKeep: isScheduleKept({ ...record, values: currentValues }) ? "0" : "1" }
        }
      };
    });
  }

  function updateScheduleHostDraft(record: RecordItem, field: string, index: number, value: string) {
    const key = recordDraftKey(division, "schedules", record);
    setRecordDrafts(current => {
      const existingDraft = current[key];
      const currentValues = { ...record.values, ...existingDraft?.values };
      const hostParts = (currentValues[field] || "").split("|");
      hostParts[index] = value;
      if (index === 0 && !value) hostParts[1] = "";
      if (!canSelectDuoHost(record.values.pic || "", record.values.sourceDuoOp || "")) {
        hostParts[1] = "";
        currentValues.douHost = "";
      }
      const host = hostParts.filter(Boolean).join("|");
      return {
        ...current,
        [key]: {
          division,
          module: "schedules",
          hostGroup: "ECO ID",
          operation: "save",
          record: existingDraft?.record || record,
          values: { ...currentValues, [field]: host }
        }
      };
    });
  }

  function toggleTitleFlag(record: RecordItem, field: (typeof TITLE_FLAG_FIELDS)[number][0]) {
    const key = recordDraftKey(division, "titles", record);
    const values = { ...record.values, ...recordDrafts[key]?.values };
    const updatedValues = { ...values, [field]: values[field] === "1" ? "0" : "1" };
    if (platformFilterKey(record.values.platform || "") === "TTS" &&
      getComposedTitleLength(updatedValues, maxHostCodeLength) > 32) {
      setToast("Tiêu đề sau khi ghép vượt 32 ký tự.");
      return;
    }
    setRecordDrafts(current => {
      const existingDraft = current[key];
      return {
        ...current,
        [key]: {
          division,
          module: "titles",
          hostGroup: "",
          operation: "save",
          record: existingDraft?.record || record,
          values: updatedValues
        }
      };
    });
  }

  function updateTitleText(record: RecordItem, value: string) {
    const key = recordDraftKey(division, "titles", record);
    const values = { ...record.values, ...recordDrafts[key]?.values, title: value };
    if (platformFilterKey(record.values.platform || "") === "TTS" &&
      getComposedTitleLength(values, maxHostCodeLength) > 32) {
      setToast("Tiêu đề sau khi ghép vượt 32 ký tự.");
      return;
    }
    if (platformFilterKey(record.values.platform || "") === "SHP") {
      const blockedTerm = getShopeeBlockedTerm(value);
      if (blockedTerm) {
        setToast(`Tiêu đề có cụm từ Shopee cần tránh: "${blockedTerm}".`);
        return;
      }
    }
    setRecordDrafts(current => ({
      ...current,
      [key]: {
        division,
        module: "titles",
        hostGroup: "",
        operation: "save",
        record: current[key]?.record || record,
        values
      }
    }));
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (module === "hosts" && isCpdIdHostGroup(effectiveHostGroup) &&
      activeAdminRole !== "superadmin" &&
      !(activeAdminRole === "admincpd" && editing && editing.rowNumber >= 2)) {
      setToast(activeAdminRole === "admincpd"
        ? "PIC CPD chỉ được chỉnh sửa mã CPD ID có sẵn."
        : "Bạn chỉ có quyền xem CPD ID.");
      setToastTone("error");
      return;
    }
    if (isCpdMonthlyScheduleEdit) {
      const hostValue = (formValues[scheduleHostField] || "").trim();
      const hostParts = hostValue ? hostValue.split("|").map(value => value.trim()) : [];
      const isDuoHost = (formValues.douHost || "").trim().toUpperCase() === "X";
      const currentHostValue = (editing?.values[scheduleHostField] || "").trim();
      if (!schedulePicIsEco && hostValue !== currentHostValue && !scheduleCanSelectHost) {
        setToast("PIC BAS chỉ được chọn HOST khi DUO/OP có DUO, F3 hoặc F4.");
        return;
      }
      if (isDuoHost && !scheduleCanSelectDuo) {
        setToast("PIC BAS chỉ được bật DUO HOST khi DUO/OP có DUO.");
        return;
      }
      if (hostParts.length > 2) {
        setToast("DUO HOST cho phép tối đa hai host.");
        return;
      }
      if (hostParts.length === 2 && hostParts[0].toLocaleLowerCase("vi") === hostParts[1].toLocaleLowerCase("vi")) {
        setToast("DUO HOST cần chọn hai host khác nhau.");
        return;
      }
      if (!isDuoHost && hostParts.length > 1) {
        setToast("Muốn chọn hai host, hãy bật DUO HOST.");
        return;
      }
    }
    if (module === "titles") {
      const platform = platformFilterKey(editing?.values.platform || "");
      if (platform === "TTS" && getComposedTitleLength(formValues, maxHostCodeLength) > 32) {
        setToast(`Tiêu đề sau khi ghép vượt 32 ký tự (mã host tối đa ${maxHostCodeLength} ký tự).`);
        return;
      }
      if (platform === "SHP") {
        const blockedTerm = getShopeeBlockedTerm(formValues.title || "");
        if (blockedTerm) {
          setToast(`Tiêu đề có cụm từ Shopee cần tránh: "${blockedTerm}".`);
          return;
        }
      }
    }
    setSaving(true);
    try {
      const priorEntry = editing
        ? Object.entries(recordDrafts).find(([, draft]) =>
          draft.division === division &&
          draft.module === module &&
          draft.hostGroup === effectiveHostGroup &&
          draft.record.id === editing.id
        )
        : undefined;
      const draftKey = priorEntry?.[0] || (editing
        ? recordDraftKey(division, module, editing, effectiveHostGroup)
        : `${division}:${module}:${effectiveHostGroup}:new:${Date.now()}`);
      const operation = priorEntry?.[1].operation === "create" || !editing ? "create" : "save";
      const draftRecord = priorEntry?.[1].record || editing || {
        id: `draft:${draftKey}`,
        rowNumber: 0,
        version: "",
        values: {}
      };
      setRecordDrafts(current => ({
        ...current,
        [draftKey]: {
          division,
          module,
          hostGroup: effectiveHostGroup,
          operation,
          record: draftRecord,
          values: { ...formValues }
        }
      }));
      setFormOpen(false);
      setToast("Đã lưu nháp trên giao diện. Bấm Upload data để cập nhật dữ liệu.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể lưu bản ghi.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadPendingDrafts() {
    if (uploadingDrafts) return;
    setNoticeContext("upload");
    const forbiddenHostDraft = currentDivisionDrafts.find(([, draft]) =>
      draft.module === "hosts" &&
      isCpdIdHostGroup(draft.hostGroup) &&
      (activeAdminRole === "admincpd"
        ? draft.operation !== "save" || draft.record.rowNumber < 2
        : activeAdminRole !== "superadmin")
    );
    if (forbiddenHostDraft) {
      setToast(activeAdminRole === "admincpd"
        ? "PIC CPD chỉ được upload chỉnh sửa CPD ID có sẵn."
        : "Bạn chỉ có quyền xem CPD ID.");
      setToastTone("error");
      return;
    }
    if (!currentDivisionDrafts.length) {
      setToast("Chưa có thay đổi nào được lưu nháp để upload.");
      setToastTone("error");
      return;
    }

    setUploadingDrafts(true);
    const mutations = currentDivisionDrafts.map(([key, draft]) => ({ key, ...draft }));
    setUploadStage(`Đang gửi ${mutations.length} thay đổi lên sheet`);
    setToast("");
    setUploadNotice(false);
    try {
      const outcomes = await uploadRecordDrafts(mutations, division);
      const uploadedKeys = outcomes.filter(outcome => outcome.success).map(outcome => outcome.key);
      const failedOutcomes = outcomes.filter(outcome => !outcome.success);
      let refreshError = "";
      setRecordDrafts(current => {
        const remaining = { ...current };
        uploadedKeys.forEach(key => { delete remaining[key]; });
        return remaining;
      });
      if (uploadedKeys.length) {
        setUploadStage("Đang xác nhận dữ liệu đã cập nhật");
        try {
          const updatedRecords = await listRecords(module, division, effectiveHostGroup, true, moduleScheduleDate);
          setRecords(updatedRecords);
          setCacheRevision(revision => revision + 1);
        } catch (error) {
          refreshError = error instanceof Error ? error.message : "Lỗi không xác định.";
        }
      }
      if (failedOutcomes.length || refreshError) {
        const uploadError = failedOutcomes.length
          ? ` ${failedOutcomes.length} thay đổi chưa ghi được: ${failedOutcomes[0].error || "Hãy kiểm tra dữ liệu và thử lại."}`
          : "";
        const reloadError = refreshError ? ` Không tải lại được dữ liệu: ${refreshError}` : "";
        setToast(`Đã upload ${uploadedKeys.length}/${mutations.length}.${uploadError}${reloadError}`);
        setToastTone(failedOutcomes.length || refreshError ? "error" : "success");
        setUploadNotice(true);
      } else {
        setToast(`Đã upload ${uploadedKeys.length} thay đổi lên dữ liệu.`);
        setToastTone("success");
        setUploadNotice(true);
      }
    } catch (error) {
      setToast(error instanceof Error ? `Upload thất bại: ${error.message}` : "Upload dữ liệu thất bại.");
      setToastTone("error");
      setUploadNotice(true);
    } finally {
      setUploadingDrafts(false);
      setUploadStage("");
    }
  }

  async function handleDelete(record: RecordItem) {
    if (module === "hosts" && isCpdIdHostGroup(effectiveHostGroup) && !canManageCpdId) {
      setToast("Chỉ Superadmin được xóa mã CPD ID.");
      setToastTone("error");
      return;
    }
    if (!window.confirm(`Đánh dấu xóa ${config.singular}? Thay đổi chỉ được ghi lên dữ liệu sau khi bấm Upload data.`)) return;
    if (module === "equipment" && selectedEquipmentId === record.id) setSelectedEquipmentId(null);
    const priorEntry = Object.entries(recordDrafts).find(([, draft]) =>
      draft.division === division &&
      draft.module === module &&
      draft.hostGroup === effectiveHostGroup &&
      draft.record.id === record.id
    );
    if (priorEntry?.[1].operation === "create") {
      setRecordDrafts(current => {
        const remaining = { ...current };
        delete remaining[priorEntry[0]];
        return remaining;
      });
      setToast("Đã hủy mã host mới khỏi danh sách nháp.");
      return;
    }
    const key = priorEntry?.[0] || recordDraftKey(division, module, record, effectiveHostGroup);
    setRecordDrafts(current => ({
      ...current,
      [key]: {
        division,
        module,
        hostGroup: effectiveHostGroup,
        operation: "delete",
        record: priorEntry?.[1].record || record
      }
    }));
    setToast("Đã đánh dấu xóa. Bấm Upload data để xác nhận thay đổi.");
  }

  function setScreen(nextScreen: Screen) {
    setActiveScreen(nextScreen);
    setMobileMenu(false);
  }

  async function saveLibraryItem(event: FormEvent) {
    event.preventDefault();
    const name = libraryDraft.name.trim();
    if (librarySaving) return;
    if (!name) {
      setToastTone("error");
      setToast("Tên sheet không được để trống.");
      return;
    }
    let persisted = false;
    setLibrarySaving(true);
    setUploadStage("Đang lưu sheet và làm mới danh sách thư viện...");
    setToast("");
    try {
      const existing = editingLibraryId ? library.find(item => item.id === editingLibraryId) : undefined;
      if (editingLibraryId && !existing) throw new Error("Không tìm thấy tài liệu cần cập nhật. Hãy tải lại thư viện.");
      const targetDivision = existing?.division || division;
      if (!canManageLibraryDivision(targetDivision)) {
        throw new Error("Bạn chỉ có quyền quản lý tài liệu của division được phân công.");
      }
      if (isBackendEnabled) {
        await saveAdminLibraryItem({
          id: existing?.id,
          rowNumber: existing?.rowNumber,
          version: existing?.version,
          name,
          division: targetDivision,
          description: libraryDraft.description.trim(),
          url: libraryDraft.url.trim()
        });
        persisted = true;
        try {
          setLibrary(await listAdminLibrary(true));
        } catch (error) {
          throw new Error(`Đã lưu sheet nhưng không thể tải lại thư viện: ${error instanceof Error ? error.message : "Lỗi không xác định"}`);
        }
      } else if (editingLibraryId) {
        setLibrary(current => current.map(item => item.id === editingLibraryId
          ? { ...item, name, description: libraryDraft.description.trim(), updated: "Vừa cập nhật", url: libraryDraft.url.trim() }
          : item));
        persisted = true;
      } else {
        setLibrary(current => [{
          id: `lib-${Date.now()}`,
          name,
          division: targetDivision,
          description: libraryDraft.description.trim(),
          updated: "Vừa cập nhật",
          url: libraryDraft.url.trim()
        }, ...current]);
        persisted = true;
      }
      setLibraryDraft({ name: "", description: "", url: "" });
      setEditingLibraryId(undefined);
      setLibraryModal(false);
      setToast(isBackendEnabled
        ? (editingLibraryId ? "Đã cập nhật sheet trong thư viện." : "Đã thêm sheet vào thư viện.")
        : (editingLibraryId ? "Đã cập nhật sheet trong thư viện demo." : "Đã thêm sheet vào thư viện demo."));
      setToastTone("success");
      setNoticeContext("library-success");
      setUploadNotice(true);
    } catch (error) {
      if (persisted) {
        setLibraryDraft({ name: "", description: "", url: "" });
        setEditingLibraryId(undefined);
        setLibraryModal(false);
      }
      setToast(error instanceof Error ? error.message : "Không thể lưu sheet trong thư viện.");
      setToastTone("error");
      setNoticeContext(persisted ? "library-refresh-error" : "library-error");
      setUploadNotice(true);
    } finally {
      setLibrarySaving(false);
      setUploadStage("");
    }
  }

  function openLibraryEdit(item: LibraryItem) {
    if (!canManageLibraryDivision(item.division)) {
      setToast("Bạn chỉ có quyền quản lý tài liệu của division được phân công.");
      setToastTone("error");
      return;
    }
    setEditingLibraryId(item.id);
    setLibraryDraft({ name: item.name, description: item.description, url: item.url || "" });
    setLibraryModal(true);
  }

  async function removeLibraryItem(item: LibraryItem) {
    if (!canManageLibraryDivision(item.division)) {
      setToast("Bạn chỉ có quyền quản lý tài liệu của division được phân công.");
      setToastTone("error");
      return;
    }
    if (!window.confirm(`Xóa sheet "${item.name}" khỏi thư viện?`)) return;
    try {
      if (isBackendEnabled) {
        await deleteAdminLibraryItem({
          id: item.id,
          rowNumber: item.rowNumber || 0,
          version: item.version || ""
        });
        setLibrary(await listAdminLibrary(true));
      } else {
        setLibrary(current => current.filter(row => row.id !== item.id));
      }
      setToast("Đã xóa sheet khỏi thư viện.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể xóa sheet khỏi thư viện.");
    }
  }

  async function saveAdminAccount(event: FormEvent) {
    event.preventDefault();
    if (accountModalMode === "profile") {
      if (profileDraft.password && profileDraft.password.length < 12) {
        setToast("Mật khẩu cần tối thiểu 12 ký tự.");
        return;
      }
      try {
        if (!isBackendEnabled) throw new Error("Hồ sơ chỉ cập nhật được khi đã kết nối Apps Script.");
        const passwordChanged = await updateOwnAdminProfile(profileDraft);
        if (passwordChanged) {
          clearAdminSession();
          setAdminSession(null);
          setToast("Đã đổi mật khẩu. Vui lòng đăng nhập lại bằng mật khẩu mới.");
        } else {
          setAccounts(await listAdminAccounts());
          setToast("Đã cập nhật avatar của bạn.");
        }
        setAccountModal(false);
      } catch (error) {
        setToast(error instanceof Error ? error.message : "Không thể cập nhật hồ sơ.");
      }
      return;
    }

    const username = accountDraft.username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
      setToast("Tên tài khoản cần dài 3–40 ký tự, chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.");
      return;
    }
    if (accountModalMode === "create" && accountDraft.password && accountDraft.password.length < 12) {
      setToast("Mật khẩu cần tối thiểu 12 ký tự.");
      return;
    }
    try {
      if (isBackendEnabled) {
        const sessionInvalidated = await saveAdminAccountRecord({ ...accountDraft, username });
        if (sessionInvalidated) {
          clearAdminSession();
          setAdminSession(null);
          setAccountModal(false);
          setToast("Tài khoản của bạn đã thay đổi. Vui lòng đăng nhập lại.");
          return;
        }
        setAccounts(await listAdminAccounts());
        setToast(accountModalMode === "create" ? "Đã thêm tài khoản." : "Đã cập nhật tài khoản.");
      } else {
        if (accountModalMode === "create" && accounts.some(account => account.username === username)) {
          setToast("Tên tài khoản đã tồn tại.");
          return;
        }
        setAccounts(current => accountModalMode === "create"
          ? [...current, { username, name: accountDraft.name, role: accountDraft.role, avatar: accountDraft.avatar, active: accountDraft.active, provisioned: true }]
          : current.map(account => account.username === accountDraft.originalUsername
            ? { username, name: accountDraft.name, role: accountDraft.role, avatar: accountDraft.avatar, active: accountDraft.active, provisioned: true }
            : account));
        setToast(accountModalMode === "create" ? "Đã thêm tài khoản trong phiên demo." : "Đã cập nhật tài khoản demo.");
      }
      setAccountDraft({ username: "", password: "", name: "", role: "admincpd", avatar: "", active: true });
      setAccountModal(false);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể lưu tài khoản.");
    }
  }

  async function removeAdminAccount(account: AdminAccount) {
    if (!window.confirm(`Xóa tài khoản ${account.username}?`)) return;
    try {
      if (isBackendEnabled) {
        const sessionInvalidated = await deleteAdminAccount(account.username);
        if (sessionInvalidated) {
          clearAdminSession();
          setAdminSession(null);
          setToast("Đã xóa tài khoản của bạn.");
          return;
        }
        setAccounts(await listAdminAccounts());
      } else {
        setAccounts(current => current.filter(item => item.username !== account.username));
      }
      setToast("Đã xóa tài khoản.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể xóa tài khoản.");
    }
  }

  async function toggleAdminAccount(account: AdminAccount) {
    try {
      if (isBackendEnabled) {
        await setAdminAccountActive(account.username, !account.active);
        setAccounts(await listAdminAccounts());
      } else {
        setAccounts(current => current.map(item => item.username === account.username
          ? { ...item, active: !item.active }
          : item));
      }
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể cập nhật tài khoản.");
    }
  }

  function openAccountCreate() {
    setAccountModalMode("create");
    setAccountDraft({ username: "", password: "", name: "", role: "admincpd", avatar: "", active: true });
    setAccountModal(true);
  }

  function openAccountEdit(account: AdminAccount) {
    setAccountModalMode("edit");
    setAccountDraft({
      originalUsername: account.username,
      username: account.username,
      password: "",
      name: account.name || "",
      role: account.role,
      avatar: account.avatar || "",
      active: account.active
    });
    setAccountModal(true);
  }

  function openOwnProfile() {
    setAccountModalMode("profile");
    setProfileDraft({ password: "", avatar: ownAccount?.avatar || "" });
    setAccountModal(true);
  }

  const navButton = (key: Screen, label: string, Icon: typeof CalendarDays, badge?: string, disabled = false) => (
    <button key={key} className={`nav-item ${screen === key ? "active" : ""}`} onClick={() => setScreen(key)} title={sidebarCollapsed ? label : undefined} disabled={disabled}>
      <Icon size={18}/><span>{label}</span>{badge && <small className="nav-badge">{badge}</small>}
      {screen === key && <span className="nav-indicator"/>}
    </button>
  );

  if (isBackendEnabled && !adminSession) {
    return (
      <main className="auth-page">
        <form className="auth-card" onSubmit={handleLogin}>
          <section className="auth-showcase">
            <div className="auth-brand"><span className="brand-symbol"><b>FS</b></span><span>FORCE SHADOW</span></div>
            <div className="auth-showcase-copy"><h2>{loginGreeting}</h2></div>
            <div className="auth-showcase-footer">CPD <i/> P&amp;G</div>
          </section>
          <section className="auth-form-panel">
            <h1>Đăng nhập</h1>
            <p className="auth-description">Tài khoản quản trị</p>
            <label className="form-field"><span>Tên tài khoản</span><input autoComplete="username" required value={loginUsername} onChange={event => setLoginUsername(event.target.value)}/></label>
            <label className="form-field"><span>Mật khẩu</span><input type="password" autoComplete="current-password" required value={loginPassword} onChange={event => setLoginPassword(event.target.value)}/></label>
            {loginError && <p className="auth-error" role="alert">{loginError}</p>}
            <button className="create-button auth-submit" disabled={loginPending}>{loginPending ? "Đang xác thực..." : "Đăng nhập"}</button>
            <span className="auth-security"><LockKeyhole size={14}/> Bảo mật qua Apps Script</span>
          </section>
        </form>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <SeasonalLayer/>
      <header className="topbar">
        <button className="icon-button mobile-only" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Mở menu"><Menu/></button>
        <a className="brand" href="#" onClick={event => { event.preventDefault(); setScreen("dashboard"); }}>
          <span className="brand-symbol"><b>FS</b></span>
          <span>FORCE SHADOW<small>OPERATIONS WORKSPACE</small></span>
        </a>
        <a className="room-web-link" href="https://baumasters.github.io/WEB-BAU-MASTER/" target="_blank" rel="noreferrer"><ExternalLink size={16}/><span>Web phòng</span></a>
        <div className="top-actions">
          <div className="division-picker"><span>Division</span><ThemedSelect
            ariaLabel="Chọn division"
            className="division-select"
            value={division}
            onChange={value => setDivision(value as Division)}
            options={[
              { value: "CPD", label: "CPD", disabled: !canAccessDivision(adminSession?.role, "CPD") },
              { value: "P&G", label: "P&G", disabled: !canAccessDivision(adminSession?.role, "P&G") }
            ]}
          /></div>
          <button className="icon-button" aria-label="Thông báo"><Bell size={19}/></button>
          {isDataModule && canCreate && <button className="create-button mobile-create-button" onClick={openCreate} aria-label={`Tạo ${config.singular}`} title={`Tạo ${config.singular}`}><Plus size={17}/><span>Tạo {config.singular}</span></button>}
          <button className="icon-button theme-toggle" onClick={() => setTheme(current => current === "dark" ? "light" : "dark")} aria-label={theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"} title={theme === "dark" ? "Giao diện sáng" : "Giao diện tối"}>{theme === "dark" ? <Sun size={19}/> : <Moon size={19}/>}</button>
          <div className="header-account" ref={accountMenuRef}>
            <div className="header-profile-summary">
              <span className="header-profile-avatar">{activeProfile?.avatar ? <img className="account-avatar-image" src={activeProfile.avatar} alt=""/> : activeProfileInitials}</span>
              <span className="header-profile-copy"><b>{activeProfileName}</b><small>{getRoleLabel(isBackendEnabled ? adminSession?.role || "admincpd" : demoRole)}</small></span>
            </div>
            <button
              type="button"
              className="icon-button header-account-trigger"
              aria-label="Mở menu tài khoản"
              aria-haspopup="menu"
              aria-expanded={accountMenuOpen}
              onClick={() => setAccountMenuOpen(open => !open)}
            >
              <MoreHorizontal size={20}/>
            </button>
            {accountMenuOpen && <div className="header-account-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  if (isBackendEnabled) setLogoutConfirmOpen(true);
                  else setDemoRole(current => current === "superadmin" ? "admincpd" : "superadmin");
                }}
              >
                {isBackendEnabled ? <LogOut size={16}/> : <Users size={16}/>}
                {isBackendEnabled ? "Đăng xuất" : "Đổi vai trò mô phỏng"}
              </button>
            </div>}
          </div>
        </div>
      </header>

      <div className={`workspace ${sidebarCollapsed ? "sidebar-layout-collapsed" : ""}`}>
        <aside className={`sidebar ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${mobileMenu ? "sidebar-open" : ""}`}>
          <div className="sidebar-header"><span className="workspace-caption">FORCE SHADOW</span><button className="sidebar-toggle desktop-sidebar-toggle" onClick={() => setSidebarCollapsed(current => !current)} aria-label={sidebarCollapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"} title={sidebarCollapsed ? "Mở rộng" : "Thu gọn"}>{sidebarCollapsed ? <ChevronRight size={17}/> : <ChevronLeft size={17}/>}</button></div>
          <nav className="side-nav">{navButton("dashboard", "Tổng quan", LayoutDashboard)}</nav>
          <nav className="side-nav">
            {moduleKeys.map(key => navButton(
              key,
              moduleConfig[key].title,
              icons[key],
              division === "P&G" && !["schedules", "equipment"].includes(key) &&
                !(key === "hosts" && activeAdminRole === "adminpng") ? "CPD" : undefined,
              division === "P&G" && !["schedules", "equipment"].includes(key) &&
                !(key === "hosts" && activeAdminRole === "adminpng")
            ))}
            {navButton("library", "Thư viện", Library)}
          </nav>
          <nav className="side-nav">{navButton("warning-checking", "Warning Checking", CircleHelp, "Sắp có")}</nav>
          <nav className="side-nav">{navButton("admin-users", "Tài khoản admin", ShieldCheck)}</nav>
        </aside>
        {mobileMenu && <button className="sidebar-scrim" aria-label="Đóng menu" onClick={() => setMobileMenu(false)}/>}

        <main className="main-content">
          {screen !== "dashboard" && <section className="page-heading">
            <div>
              <h1>{screenTitle}</h1>
            </div>
            <div className="heading-actions">
              {isDataModule && <button className={`create-button upload-data-button ${uploadingDrafts ? "is-uploading" : ""}`} onClick={() => void uploadPendingDrafts()} disabled={uploadingDrafts || pendingDraftCount === 0}>{uploadingDrafts ? <LoaderCircle className="upload-spinner" size={16}/> : <Database size={16}/>}<span>{uploadingDrafts ? uploadStage || "Đang upload..." : `Upload data${pendingDraftCount ? ` · ${pendingDraftCount}` : ""}`}</span>{uploadingDrafts && <span className="upload-button-progress" aria-hidden="true"><i/></span>}</button>}
              {isDataModule && <button className="outline-button data-refresh-button" onClick={() => void refreshModuleData()} aria-label="Tải lại dữ liệu mới nhất" title="Tải lại dữ liệu mới nhất"><RefreshCw size={15}/><span>Tải lại</span></button>}
              {isDataModule && canCreate && <button className="create-button desktop-create" onClick={openCreate}><Plus size={17}/> Tạo {config.singular}</button>}
            </div>
          </section>}
          {cacheRefreshWarning && <div className="cache-refresh-warning" role="status" aria-live="polite">
            <AlertCircle size={18}/>
            <span>{deferredRefreshCacheKey === moduleCacheKey
              ? `Dữ liệu ${config.title} đã hết hạn; ứng dụng sẽ tự làm mới sau khi upload hoàn tất.`
              : `Dữ liệu ${config.title} sẽ tự động làm mới sau 2 phút.`}</span>
          </div>}

          {screen === "dashboard" && <div className="dashboard-content operations-dashboard">
            <section className="operations-welcome">
              <div>
                <span className="section-kicker">{division} · TRUNG TÂM VẬN HÀNH</span>
                <h1>Chào buổi {now.getHours() < 12 ? "sáng" : now.getHours() < 18 ? "chiều" : "tối"}</h1>
                <p className="operations-date"><CalendarDays size={16}/><strong>{new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(today)}</strong><span>HÔM NAY</span></p>
              </div>
            </section>
            <section className="operations-stats" aria-label="Tình hình lịch hôm nay">
              <article><span>Tổng phiên live</span><b>{dashboardLoading ? "—" : todaySessionGroups.length}</b></article>
              <article><span>Đang live</span><b>{dashboardLoading ? "—" : todayLiveCounts.live}</b></article>
              <article><span>Live đã off</span><b>{dashboardLoading ? "—" : todayLiveCounts.off}</b></article>
            </section>
            <section className="dashboard-modules" aria-label="Tất cả phân hệ">
              <h2>Tất cả chức năng</h2>
              <div className="operations-quick-links">
                {dashboardLinks.map(({ key, label, description, Icon, cpdOnly, comingSoon }) => {
                  const disabled = division === "P&G" && Boolean(cpdOnly) &&
                    !(key === "hosts" && activeAdminRole === "adminpng");
                  return (
                    <button
                      key={key}
                      disabled={disabled}
                      title={disabled ? "Chỉ khả dụng trong division CPD" : undefined}
                      onClick={() => setScreen(key)}
                    >
                      <Icon size={18}/>
                      <span><b>{label}</b><small>{disabled ? "Chỉ dành cho CPD" : description}</small></span>
                      {comingSoon
                        ? <small className="dashboard-module-badge">Sắp có</small>
                        : <ChevronRight size={15}/>}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>}

          {isDataModule && <>
            {module === "schedules" ? (
              <section className="calendar-panel">
                <div className="calendar-toolbar">
                  <div className="calendar-date-control">
                    <div className="calendar-nav">
                      <button className="outline-button" aria-label="Ngày trước" onClick={() => setSelectedDate(date => new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1))}><ChevronLeft size={17}/></button>
                      <button className="outline-button" aria-label="Ngày sau" onClick={() => setSelectedDate(date => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1))}><ChevronRight size={17}/></button>
                    </div>
                    <h2>{new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(selectedDate)}</h2>
                    <button className="outline-button today-button" onClick={() => setSelectedDate(new Date())}>Hôm nay</button>
                  </div>
                </div>
                <div className="daily-agenda">
                  <div className="calendar-record-filters">
                    <label><span>Sàn</span><select value={filterPlatform} onChange={event => setFilterPlatform(event.target.value)}><option value="all">Tất cả sàn</option><option value="TTS">TTS</option><option value="SHP">SHP</option></select></label>
                    <label><span>Brand</span><select value={filterBrand} onChange={event => setFilterBrand(event.target.value)}><option value="all">Tất cả brand</option>{recordBrands.map(brand => <option key={brand} value={brand}>{brand}</option>)}</select></label>
                  </div>
                  <div className="daily-session-grid">
                    {dailySessionGroups.map(group => {
                      const platform = platformFilterKey(group.platform);
                      const groupTypes = getScheduleGroupTypes(group.records);
                      return <article className="live-session-card" key={group.id}>
                          <header className="live-session-header">
                            <div className="live-session-title">
                              <i className={`platform-tag ${platform.toLowerCase()}`}>{platform}</i>
                              <b>{displayBrandName(group.brand) || "Livestream"} <span>Live</span></b>
                              {groupTypes && <small className="live-session-types">{groupTypes}</small>}
                            </div>
                            <div className="live-session-range">
                              <b>{group.startTime || "—"}</b><span>–</span><b>{group.endTime || "—"}</b>
                            </div>
                          </header>
                          <div className="live-session-slots">
                            {group.records.map(record => (
                                <div className={`live-session-slot ${isScheduleCancelled(record) ? "cancelled" : ""}`} key={record.id}>
                                  <button type="button" className="live-session-slot-edit" onClick={() => void openEdit(record)} aria-label={`Sửa phiên ${record.values.startTime || ""} ${record.values.brand || ""}`}>
                                    <span className="live-session-slot-time">{record.values.startTime || "—"} – {record.values.endTime || "—"}</span>
                                    <span className="live-session-slot-meta">
                                      {recordDrafts[recordDraftKey(division, "schedules", record)] && <em className="draft-mark">NHÁP</em>}
                                      {record.values.status && <span className={statusClass(record.values.status)}>{isScheduleCancelled(record) ? "Hủy khung" : record.values.status}</span>}
                                      {record.values.room && <small>{record.values.room}</small>}
                                    </span>
                                  </button>
                                  {isCpdMonthlyScheduleSource(record.sourceId) ? (() => {
                                    const isEco = (record.values.pic || "").trim().toUpperCase() === "ECO";
                                    const hostField = isEco ? "hostEco" : "host";
                                    const currentHost = record.values[hostField] || "";
                                    const hostParts = currentHost.split("|");
                                    const duoEnabled = (record.values.douHost || "").trim().toUpperCase() === "X";
                                    const duoSelectable = canSelectDuoHost(record.values.pic || "", record.values.sourceDuoOp || "");
                                    const showSecondHost = duoSelectable && (duoEnabled || hostParts.length > 1);
                                    const canSelect = canSelectScheduleHost(record.values.pic || "", record.values.sourceDuoOp || "");
                                    const hostChoices = getHostChoices(scheduleHostRecords.eco, currentHost, !isEco);
                                    return <div className={`live-session-host-controls ${showSecondHost ? "has-duo" : ""}`}>
                                      <select aria-label={`Host cho phiên ${record.values.startTime || ""}`} disabled={!canSelect} value={hostParts[0] || ""} onChange={event => updateScheduleHostDraft(record, hostField, 0, event.target.value)}>
                                        <option value="">{canSelect ? "Chọn host" : getScheduleHostNames(record) || "Host chưa chọn được"}</option>
                                        {hostChoices.map(choice => <option key={choice.value} value={choice.value}>{isEco ? `${choice.name}${choice.code ? ` · ${choice.code}` : ""}` : `${choice.code || choice.value}${choice.name && choice.name !== choice.value ? ` · ${choice.name}` : ""}`}</option>)}
                                      </select>
                                      {showSecondHost && <select aria-label={`Host thứ hai cho phiên ${record.values.startTime || ""}`} disabled={!canSelect} value={hostParts[1] || ""} onChange={event => updateScheduleHostDraft(record, hostField, 1, event.target.value)}>
                                        <option value="">Chọn host 2</option>
                                        {hostChoices.map(choice => <option key={choice.value} value={choice.value}>{isEco ? `${choice.name}${choice.code ? ` · ${choice.code}` : ""}` : `${choice.code || choice.value}${choice.name && choice.name !== choice.value ? ` · ${choice.name}` : ""}`}</option>)}
                                      </select>}
                                    </div>;
                                  })() : <span className="live-session-slot-host">{getScheduleHostNames(record) || "Chưa thêm host"}</span>}
                                  <button type="button" className={`keep-toggle ${isScheduleKept(record) ? "active" : ""}`} aria-pressed={isScheduleKept(record)} onClick={() => toggleScheduleKeep(record)}>KEEP</button>
                                </div>
                            ))}
                          </div>
                        </article>;
                    })}
                  </div>
                  {!dailySessionGroups.length && <div className="empty-state"><CalendarDays size={25}/><b>{scheduleRecords.length
                    ? "Không có lịch khớp bộ lọc"
                    : "Không có lịch trong ngày"}</b><span>{scheduleRecords.length
                    ? "Thử đổi bộ lọc sàn hoặc brand."
                    : "Thử chọn ngày khác."}</span></div>}
                </div>
                <button type="button" className="schedule-scroll-top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Cuộn lên đầu trang" title="Lên đầu trang"><ArrowUp size={16}/></button>
              </section>
            ) : module === "backgrounds" ? (
              <section className="data-panel">
                <div className="panel-heading background-panel-heading"><div><h2>Thư viện hình nền</h2><p>Xem và cập nhật background theo sàn, thương hiệu</p></div><div className="filters background-filters"><label className="select-wrap"><select aria-label="Lọc background theo sàn" value={filterPlatform} onChange={event => setFilterPlatform(event.target.value)}><option value="all">Tất cả sàn</option><option value="TTS">TTS</option><option value="SHP">SHP</option></select><ChevronDown size={15}/></label><label className="select-wrap"><select aria-label="Lọc background theo brand" value={filterBrand} onChange={event => setFilterBrand(event.target.value)}><option value="all">Tất cả brand</option>{recordBrands.map(brand => <option key={brand} value={brand}>{brand}</option>)}</select><ChevronDown size={15}/></label><label className="table-search"><Search size={16}/><input placeholder="Tìm thương hiệu..." value={query} onChange={event => setQuery(event.target.value)}/></label></div></div>
                <div className="background-grid">{filtered.map(record => <BackgroundCard key={record.id} record={record} onEdit={openEdit}/>)}</div>
                {!filtered.length && <div className="empty-state"><Database size={25}/><b>Không có background</b><span>Thử tìm theo tên thương hiệu.</span></div>}
              </section>
            ) : (
              <section className="data-panel">
                <div className={`panel-heading ${module === "hosts" ? "host-directory-toolbar" : ""}`}>
                  {module === "hosts" ? <div className="host-directory-intro">
                    <span className="host-directory-icon"><Users size={19}/></span>
                    <div><h2>Danh sách host</h2></div>
                  </div> : <div><h2>{module === "titles" ? "Mẫu tiêu đề theo thương hiệu" : `Danh sách ${config.singular}`}</h2></div>}
                  <div className="filters">
                    <label className="table-search"><Search size={16}/><input placeholder={module === "hosts" ? "Tìm tên hoặc mã host..." : "Tìm trong danh sách..."} value={query} onChange={event => setQuery(event.target.value)}/></label>
                    {module === "titles" && <><label className="select-wrap"><select aria-label="Lọc title theo sàn" value={filterPlatform} onChange={event => setFilterPlatform(event.target.value)}><option value="all">Tất cả sàn</option><option value="TTS">TTS</option><option value="SHP">SHP</option></select><ChevronDown size={15}/></label><label className="select-wrap"><select aria-label="Lọc title theo brand" value={filterBrand} onChange={event => setFilterBrand(event.target.value)}><option value="all">Tất cả brand</option>{recordBrands.map(brand => <option key={brand} value={brand}>{brand}</option>)}</select><ChevronDown size={15}/></label></>}
                    {module === "hosts" && <ThemedSelect
                      ariaLabel="Chọn nhóm mã host"
                      className="host-group-select"
                      value={effectiveHostGroup}
                      disabled={activeAdminRole === "adminpng"}
                      onChange={setHostGroup}
                      options={[{ value: "ECO ID", label: "ECO ID" }, { value: "CPD ID", label: "CPD ID" }]}
                    />}
                  </div>
                </div>
                {module === "equipment" ? selectedEquipment ? (
                  <div className="equipment-room-detail">
                    <div className="equipment-detail-heading">
                      <button type="button" className="outline-button" onClick={() => setSelectedEquipmentId(null)}><ChevronLeft size={16}/> Danh sách phòng</button>
                      <div className="equipment-detail-actions">
                        <button type="button" className="outline-button" onClick={() => void openEquipmentSpecs(selectedEquipment, "camera")}><SlidersHorizontal size={15}/> Thông số chi tiết</button>
                        <button type="button" className="outline-button" onClick={() => void openEdit(selectedEquipment)}><Pencil size={15}/> Chỉnh sửa</button>
                        <button type="button" className="outline-button equipment-delete-button" onClick={() => void handleDelete(selectedEquipment)}><Trash2 size={15}/> Xóa</button>
                      </div>
                    </div>
                    <div className="equipment-detail-title">
                      <span className="equipment-division-tag">{selectedEquipment.values.division || division}</span>
                      <div><h3>{selectedEquipment.values.room || "Phòng chưa đặt tên"}</h3><p>{selectedEquipment.values.live || "Chưa gán Live"}</p></div>
                    </div>
                    <div className="equipment-detail-grid">
                      {config.columns.map(column => <article key={column.key} className={column.key === "note" ? "equipment-detail-field field-wide" : "equipment-detail-field"}>
                        <small>{column.label}</small>
                        <span>{selectedEquipment.values[column.key] || "—"}</span>
                      </article>)}
                    </div>
                  </div>
                ) : (
                  <div className="equipment-room-grid">
                    {filtered.map((record, index) => {
                      const summaryFields = [
                        ["CAM", record.values.cam],
                        ["PC", record.values.pc],
                        ["MIC", record.values.mic]
                      ].filter(([, value]) => Boolean(value));
                      return (
                        <button
                          type="button"
                          className="equipment-room-card"
                          key={record.id}
                          onClick={() => setSelectedEquipmentId(record.id)}
                          aria-label={`Mở chi tiết phòng ${record.values.room || ""}`}
                        >
                          <span className="equipment-room-card-top">
                            <span className="equipment-room-number">{String(index + 1).padStart(2, "0")}</span>
                            <span className="equipment-room-tags">
                              <span className="equipment-division-tag">{record.values.division || division}</span>
                              <span className="equipment-live-tag">{record.values.live || "Chưa gán Live"}</span>
                            </span>
                          </span>
                          <span className="equipment-room-name">{record.values.room || "Phòng chưa đặt tên"}</span>
                          {summaryFields.length > 0 && <span className="equipment-room-summary">
                            {summaryFields.map(([label, value]) => <span key={label}><small>{label}</small><b>{value}</b></span>)}
                          </span>}
                          <span className="equipment-room-open">Xem chi tiết <ChevronRight size={15}/></span>
                        </button>
                      );
                    })}
                    {!filtered.length && <div className="empty-state"><Database size={25}/><b>Không có phòng</b><span>Thử từ khóa khác hoặc thêm phòng mới.</span></div>}
                  </div>
                ) : module === "hosts" ? (
                  <div className="host-directory-list">
                    {filtered.length ? <div className="host-directory-rows">
                      {filtered.map((record, index) => {
                        const name = record.values.name?.trim() || "Chưa đặt tên";
                        const code = record.values.hostCode?.trim() || "Chưa có mã";
                        const hasDraft = Object.values(recordDrafts).some(draft =>
                          draft.division === division &&
                          draft.module === "hosts" &&
                          draft.hostGroup === effectiveHostGroup &&
                          draft.record.id === record.id
                        );
                        return <article className={`host-directory-row ${hasDraft ? "has-draft" : ""}`} key={record.id}>
                          <span className="host-row-index">{String(index + 1).padStart(2, "0")}</span>
                          <b className="host-row-name">{name}{hasDraft && <span className="host-card-draft">Chờ tải lên</span>}</b>
                          <span className="host-row-code">{code}</span>
                          <div className="host-card-actions">
                            {canEditHost && <button type="button" className="host-edit-action" onClick={() => void openEdit(record)} aria-label={`Sửa ${name}`}><Pencil size={14}/> Sửa</button>}
                            {canDelete && <button type="button" className="host-delete-action" onClick={() => void handleDelete(record)} aria-label={`Xóa ${name}`} title="Xóa host"><Trash2 size={15}/></button>}
                            {!canEditHost && <span className="host-card-read-only">Chỉ xem</span>}
                          </div>
                        </article>;
                      })}
                    </div> : <div className="empty-state"><Database size={25}/><b>Không tìm thấy mã host</b><span>Thử từ khóa khác hoặc tạo mã host mới.</span></div>}
                  </div>
                ) : <>
                <div className="desktop-table-wrap"><table className="data-table">
                  <thead><tr>{config.columns.map(column => <th key={column.key}>{column.label}</th>)}{module !== "titles" && <th>Thao tác</th>}</tr></thead>
                  <tbody>{filtered.map(record => <tr key={record.id}>
                    {config.columns.map(column => {
                      if (column.key === "flags") return <td key={column.key}><div className="title-flag-toggles">{TITLE_FLAG_FIELDS.map(([field, label]) => <button type="button" key={field} className={`title-flag-toggle ${({...record.values, ...recordDrafts[recordDraftKey(division, "titles", record)]?.values})[field] === "1" ? "active" : ""}`} aria-pressed={({...record.values, ...recordDrafts[recordDraftKey(division, "titles", record)]?.values})[field] === "1"} onClick={() => toggleTitleFlag(record, field)}>{label}</button>)}</div></td>;
                      if (module === "titles" && column.key === "title") return <td key={column.key}><textarea className="inline-title-input" aria-label={`Sửa tiêu đề ${record.values.brand || ""}`} value={({...record.values, ...recordDrafts[recordDraftKey(division, "titles", record)]?.values}).title || ""} onChange={event => updateTitleText(record, event.target.value)}/></td>;
                      return <td key={column.key}><span className={["brand", "title", "name", "hostCode"].includes(column.key) ? "cell-strong" : ""}>{getDisplayValue(module, record, column.key)}</span></td>;
                    })}
                    {module !== "titles" && <td><div className="row-actions"><button onClick={() => openEdit(record)} aria-label="Sửa"><Pencil size={16}/></button>{canDelete && <button onClick={() => handleDelete(record)} aria-label="Xóa"><Trash2 size={16}/></button>}</div></td>}
                  </tr>)}</tbody>
                </table>{!filtered.length && <div className="empty-state"><Database size={25}/><b>Không có dữ liệu</b><span>{canCreate ? "Thử từ khóa khác hoặc tạo mã host mới." : "Thử thay đổi từ khóa tìm kiếm."}</span></div>}</div>
                <div className="mobile-record-list">{filtered.map(record => <article className="record-card" key={record.id}>
                  <div className="record-card-top"><div><span className="record-overline">{record.values.platform}</span><h3>{record.values.brand || record.values.room || record.values.name}</h3></div></div>
                  <div className="record-details">{config.columns.slice(1).map(column => <div key={column.key}><small>{column.label}</small>{column.key === "flags" ? <div className="title-flag-toggles">{TITLE_FLAG_FIELDS.map(([field, label]) => <button type="button" key={field} className={`title-flag-toggle ${({...record.values, ...recordDrafts[recordDraftKey(division, "titles", record)]?.values})[field] === "1" ? "active" : ""}`} aria-pressed={({...record.values, ...recordDrafts[recordDraftKey(division, "titles", record)]?.values})[field] === "1"} onClick={() => toggleTitleFlag(record, field)}>{label}</button>)}</div> : module === "titles" && column.key === "title" ? <textarea className="inline-title-input" aria-label={`Sửa tiêu đề ${record.values.brand || ""}`} value={({...record.values, ...recordDrafts[recordDraftKey(division, "titles", record)]?.values}).title || ""} onChange={event => updateTitleText(record, event.target.value)}/> : <span>{getDisplayValue(module, record, column.key)}</span>}</div>)}</div>
                  <div className="record-card-actions">{module !== "titles" && <button onClick={() => openEdit(record)}><Pencil size={15}/> Chỉnh sửa</button>}{canDelete && <button className="danger-action" onClick={() => handleDelete(record)}><Trash2 size={15}/> Xóa</button>}</div>
                </article>)}</div>
                </>}
                <div className="panel-footer"><span>Hiển thị {filtered.length} / {records.length} bản ghi</span></div>
              </section>
            )}
          </>}

          {screen === "library" && <section className="data-panel library-panel">
            <div className="library-toolbar"><div className="library-toolbar-controls"><div className="library-filter-tabs"><button className={libraryFilter === "all" ? "selected" : ""} onClick={() => setLibraryFilter("all")}>Tất cả</button><button className={libraryFilter === "CPD" ? "selected" : ""} onClick={() => setLibraryFilter("CPD")}>CPD</button><button className={libraryFilter === "P&G" ? "selected" : ""} onClick={() => setLibraryFilter("P&G")}>P&amp;G</button></div>
                <label className="table-search library-search"><Search size={16}/><input aria-label="Tìm tên tài liệu" placeholder="Tìm tên tài liệu..." value={librarySearch} onChange={event => setLibrarySearch(event.target.value)}/></label>
              </div>
              {canManageLibraryDivision(division) ? <button className="create-button library-mobile-create" onClick={() => { setEditingLibraryId(undefined); setLibraryDraft({ name: "", description: "", url: "" }); setLibraryModal(true); }}><Plus size={16}/> Thêm sheet</button> : <span className="permission-note"><LockKeyhole size={14}/> Chỉ PIC division hoặc Superadmin được quản lý tài liệu</span>}
            </div>
            <div className="library-table-wrap"><table className="data-table library-table">
              <thead><tr><th>Division</th><th>Name</th><th>Description</th><th>Updated</th><th>URL</th>{canManageVisibleLibrary && <th>Thao tác</th>}</tr></thead>
              <tbody>{visibleLibrary.map(item => <tr key={item.id}>
                <td><span className="division-tag">{item.division}</span></td>
                <td><span className="cell-strong">{item.name}</span></td>
                <td className="library-description-cell">{item.description || "—"}</td>
                <td>{item.updated || "—"}</td>
                <td>{item.url ? <a className="library-open-link" href={item.url} target="_blank" rel="noreferrer">Mở sheet<ExternalLink size={14}/></a> : "—"}</td>
                {canManageLibraryDivision(item.division) && <td><div className="row-actions"><button aria-label={`Sửa ${item.name}`} onClick={() => openLibraryEdit(item)}><Pencil size={15}/></button><button aria-label={`Xóa ${item.name}`} onClick={() => void removeLibraryItem(item)}><Trash2 size={15}/></button></div></td>}
              </tr>)}</tbody>
            </table></div>
            <div className="library-mobile-list">{visibleLibrary.map(item => (
              <article className="library-mobile-card" key={item.id}>
                <header><span className="division-tag">{item.division}</span>
                  {canManageLibraryDivision(item.division) && <div className="row-actions">
                    <button aria-label={`Sửa ${item.name}`} onClick={() => openLibraryEdit(item)}><Pencil size={15}/></button>
                    <button aria-label={`Xóa ${item.name}`} onClick={() => void removeLibraryItem(item)}><Trash2 size={15}/></button>
                  </div>}
                </header>
                <h3>{item.name}</h3>
                <p>{item.description || "Không có mô tả."}</p>
                <footer><span>{item.updated || "—"}</span>
                  {item.url && <a className="library-open-link" href={item.url} target="_blank" rel="noreferrer">Mở sheet<ExternalLink size={14}/></a>}
                </footer>
              </article>
            ))}</div>
            {!visibleLibrary.length && <div className="empty-state"><Database size={25}/><b>{normalizedLibrarySearch ? "Không tìm thấy tài liệu" : "Chưa có sheet trong thư viện"}</b><span>{normalizedLibrarySearch ? "Thử từ khóa khác." : ""}</span></div>}
          </section>}

          {screen === "warning-checking" && <section className="future-panel">
            <div className="future-icon"><CircleHelp size={28}/></div><span className="status status-amber">SẮP PHÁT TRIỂN</span><h2>{screenTitle}</h2>
            <p>Phân hệ này được giữ chỗ trong giao diện để triển khai ở giai đoạn sau. Hiện chưa có thao tác hoặc dữ liệu thật.</p>
            <button className="outline-button" onClick={() => setScreen("schedules")}><CalendarDays size={16}/> Quay lại lịch live</button>
          </section>}

          {screen === "admin-users" && <section className="data-panel">
            {canManageLibrary ? <>
              <div className="panel-heading"><div><h2>Danh sách tài khoản</h2><p>{accounts.length} tài khoản</p></div><div className="account-heading-actions"><span className="permission-note"><ShieldCheck size={14}/> Superadmin</span><button className="create-button" onClick={openAccountCreate}><Plus size={15}/> Thêm tài khoản</button></div></div>
              <div className="account-list">{accounts.map(account => <article className="account-row" key={account.username}>
                <span className="profile-avatar">{account.avatar ? <img className="account-avatar-image" src={account.avatar} alt=""/> : (account.name || account.username).slice(0, 2).toUpperCase()}</span>
                <span className="account-details"><b>{account.name || account.username}</b><small>{account.username} · {getRoleLabel(account.role)}</small></span>
                <span className={`status ${!account.provisioned ? "status-amber" : account.active ? "status-green" : "status-red"}`}>{!account.provisioned ? "Chưa cấp mật khẩu" : account.active ? "Đang hoạt động" : "Đã khóa"}</span>
                <div className="account-actions"><button className="outline-button account-toggle" onClick={() => openAccountEdit(account)} aria-label={`Sửa ${account.username}`}><Pencil size={14}/><span>Sửa</span></button><button className="outline-button account-toggle" disabled={account.role === "superadmin" || !account.provisioned} onClick={() => void toggleAdminAccount(account)}>{account.active ? "Khóa" : "Mở khóa"}</button><button className="outline-button account-delete" onClick={() => void removeAdminAccount(account)} aria-label={`Xóa ${account.username}`}><Trash2 size={14}/></button></div>
              </article>)}</div>
            </> : <>
              <div className="panel-heading"><div><h2>Hồ sơ của tôi</h2><p>Chỉ bạn mới xem được thông tin tài khoản này.</p></div><button className="create-button" onClick={openOwnProfile}><Pencil size={15}/> Sửa mật khẩu / avatar</button></div>
              {ownAccount && <article className="own-account-card" key={ownAccount.username}>
                <span className="profile-avatar own-account-avatar">{ownAccount.avatar ? <img className="account-avatar-image" src={ownAccount.avatar} alt=""/> : (ownAccount.name || ownAccount.username).slice(0, 2).toUpperCase()}</span>
                <div><h3>{ownAccount.name || ownAccount.username}</h3><p>{ownAccount.username}</p><span className="status status-blue">{getRoleLabel(ownAccount.role)}</span></div>
              </article>}
            </>}
          </section>}

        </main>
      </div>
      <nav className="mobile-bottom-nav" aria-label="Điều hướng nhanh">
        {([
          ["dashboard", "Tổng quan", LayoutDashboard],
          ["schedules", "Lịch", CalendarDays],
          ["backgrounds", "BG", Package],
          ["hosts", "Danh sách host", Users],
          ["titles", "Tiêu đề", FileText]
        ] as const).map(([key, label, Icon]) => {
          const disabled = division === "P&G" && key !== "schedules" && key !== "dashboard" &&
            !(key === "hosts" && activeAdminRole === "adminpng");
          return <button key={key} className={screen === key ? "active" : ""} onClick={() => setScreen(key)} disabled={disabled}><Icon size={18}/><span>{label}</span></button>;
        })}
      </nav>

      {logoutConfirmOpen && <div className="logout-confirm-overlay" role="presentation" onMouseDown={event => {
        if (event.target === event.currentTarget && !logoutPending) setLogoutConfirmOpen(false);
      }}>
        <section className="logout-confirm-card" role="dialog" aria-modal="true" aria-labelledby="logout-confirm-title" tabIndex={-1} autoFocus onKeyDown={event => {
          if (event.key === "Escape" && !logoutPending) setLogoutConfirmOpen(false);
        }}>
          <span className="logout-confirm-icon"><LogOut size={20}/></span>
          <h2 id="logout-confirm-title">Đăng xuất?</h2>
          <p>Bạn có chắc muốn kết thúc phiên làm việc hiện tại không?</p>
          <div className="logout-confirm-actions">
            <button type="button" className="outline-button" disabled={logoutPending} onClick={() => setLogoutConfirmOpen(false)}>Ở lại</button>
            <button type="button" className="logout-confirm-button" disabled={logoutPending} onClick={() => void handleLogout()}><LogOut size={15}/>{logoutPending ? "Đang đăng xuất..." : "Đăng xuất"}</button>
          </div>
        </section>
      </div>}
      {equipmentSpecsOpen && <div className="equipment-spec-overlay" role="presentation" onMouseDown={event => {
        if (event.target === event.currentTarget) setEquipmentSpecsOpen(false);
      }}>
        <section className="equipment-spec-window" role="dialog" aria-modal="true" aria-labelledby="equipment-spec-title">
          <header className="equipment-spec-header">
            <div><span className="eyebrow"><span/> THÔNG SỐ CHI TIẾT</span><h2 id="equipment-spec-title">{selectedEquipment?.values.room || "Phòng"}</h2><p>{selectedEquipment?.values.live || "Thông số thiết bị"}</p></div>
            <div className="equipment-spec-header-actions">
              {!equipmentSpecsLoading && !equipmentSpecsError && (equipmentSpecsEditing
                ? <>
                  <button type="button" className="outline-button" disabled={equipmentSpecsSaving} onClick={() => {
                    if (equipmentSpecsRecord) setEquipmentSpecsDraft(equipmentSpecsRecord.values);
                    setEquipmentSpecsEditing(false);
                  }}>Hủy sửa</button>
                  <button type="button" className="create-button" disabled={equipmentSpecsSaving} onClick={() => void saveEquipmentSpecs()}><Check size={15}/>{equipmentSpecsSaving ? "Đang lưu..." : "Lưu"}</button>
                </>
                : <button type="button" className="outline-button equipment-spec-edit-button" onClick={() => setEquipmentSpecsEditing(true)}><Pencil size={15}/>{equipmentSpecsRecord ? "Chỉnh sửa" : "Thêm thông số"}</button>)}
              <button type="button" className="icon-button" aria-label="Đóng thông số chi tiết" onClick={() => setEquipmentSpecsOpen(false)}><X size={19}/></button>
            </div>
          </header>
          <nav className="equipment-spec-tabs" aria-label="Nhóm thông số">
            {EQUIPMENT_SPEC_SECTIONS.map(section => <button key={section.key} type="button" className={equipmentSpecsSection === section.key ? "selected" : ""} onClick={() => setEquipmentSpecsSection(section.key)}>{section.label}</button>)}
          </nav>
          <div className="equipment-spec-content">
            {equipmentSpecsLoading ? <div className="equipment-spec-state"><LoaderCircle className="upload-spinner" size={22}/><span>Đang tải thông số chi tiết...</span></div>
              : equipmentSpecsError ? <div className="equipment-spec-state equipment-spec-error" role="alert">{equipmentSpecsError}</div>
              : !equipmentSpecsRecord && !equipmentSpecsEditing ? <div className="equipment-spec-state">Chưa có thông số cho phòng và Live này trong tab THONG_SO.</div>
              : equipmentSpecsSection === "camera" ? <div className="equipment-spec-camera-grid">
                {(["cam1", "cam2"] as const).map((camera, index) => <section className="equipment-spec-group" key={camera}>
                  <h3>Camera {index + 1}</h3>
                  <div className="equipment-spec-grid">{equipmentSpecColumns.filter(column => column.key.startsWith(camera)).map(column => <article key={column.key}>
                    <small>{column.label}</small>
                    {equipmentSpecsEditing
                      ? <input aria-label={column.label} value={equipmentSpecsDraft[column.key] || ""} onChange={event => setEquipmentSpecsDraft(current => ({ ...current, [column.key]: event.target.value }))}/>
                      : <b>{equipmentSpecsRecord?.values[column.key] || "—"}</b>}
                  </article>)}</div>
                </section>)}
              </div> : <div className="equipment-spec-grid">{equipmentSpecColumns.map(column => <article key={column.key}>
                <small>{column.label}</small>
                {equipmentSpecsEditing
                  ? column.key === "note"
                    ? <textarea aria-label={column.label} value={equipmentSpecsDraft[column.key] || ""} onChange={event => setEquipmentSpecsDraft(current => ({ ...current, [column.key]: event.target.value }))}/>
                    : <input aria-label={column.label} value={equipmentSpecsDraft[column.key] || ""} onChange={event => setEquipmentSpecsDraft(current => ({ ...current, [column.key]: event.target.value }))}/>
                  : <b>{equipmentSpecsRecord?.values[column.key] || "—"}</b>}
              </article>)}</div>}
          </div>
        </section>
      </div>}
      {formOpen && <div className="form-overlay"><form className={`record-form ${module === "backgrounds" ? "background-record-form" : ""}`} onSubmit={handleSave}>
        <div className="form-header"><div><span className="eyebrow">{division} · QUẢN LÝ DỮ LIỆU</span><h2>{editing ? "Cập nhật bản ghi" : `Tạo ${config.singular} mới`}</h2><p>{module === "backgrounds" ? "Cập nhật hình ảnh và ghi chú cho thương hiệu hiện có. Thay đổi sẽ được áp dụng sau khi upload." : <>Lưu nháp trên giao diện; bấm Upload data để ghi thay đổi. {module === "titles" ? "Chỉ sửa title và các tùy chọn ghép." : module === "hosts" ? "Thông tin host mới sẽ được tạo khi upload." : module === "equipment" ? "Thông tin thiết bị được phân chia theo division." : "Lịch import chỉ cho phép sửa các trường vận hành."}</>}</p></div><button type="button" className="icon-button" onClick={() => setFormOpen(false)} aria-label="Đóng"><X/></button></div>
        <div className="form-content">
          {module === "backgrounds" && <div className="upload-demo-box background-upload-card">
            <div className="upload-demo-copy"><span className="upload-icon"><FolderOpen size={19}/></span><span><b>Chọn thư mục background trên Drive</b><small>Drive mở riêng; lưu link hình vào record brand hiện có.</small></span></div>
            <a className="outline-button upload-button" href="https://drive.google.com/drive/folders/1V6Tf1TBKbll-lC8oE2ynatlP4PAX2QLd" target="_blank" rel="noreferrer"><FolderOpen size={15}/> Mở thư mục Background</a>
          </div>}
          {module === "schedules" && editing && isCpdMonthlyScheduleEdit && <section className="schedule-source-details">
            <header><b>Thông tin lịch import</b></header>
            <div className="schedule-source-grid">{CPD_IMPORTED_SCHEDULE_FIELDS.map(([label, key]) => (
              <div key={key}><small>{label}</small><b>{editing.values[key] || "—"}</b></div>
            ))}</div>
          </section>}
          {module === "schedules" && editing && !isCpdMonthlyScheduleEdit && <div className="locked-record"><LockKeyhole size={15}/> {editing.values.date} · {editing.values.startTime}–{editing.values.endTime} · {editing.values.brand} <small>Ngày, sàn, brand, giờ và PIC được khóa</small></div>}
          {module === "backgrounds" && editing && <div className="locked-record background-record-meta"><LockKeyhole size={15}/> {editing.values.platform} · {editing.values.brand}<small>Thông tin sàn và thương hiệu được khóa.</small></div>}
          {module === "titles" && editing && <div className="locked-record"><LockKeyhole size={15}/> {editing.values.platform} · {editing.values.brand}<small>Không thể đổi sàn/thương hiệu hoặc thêm/xóa title. Shopee cần tránh các cụm từ tuyệt đối, kéo giao dịch ra ngoài nền tảng và nội dung nhạy cảm/hàng cấm.</small></div>}
          {Array.from(new Set(config.fields.map(field => field.group || "Thông tin"))).map(group => <section className={`form-section ${module === "backgrounds" ? group === "Thông tin chung" ? "background-form-general" : group === "Tài nguyên" ? "background-form-assets" : "background-form-notes" : ""}`} key={group}><h3>{group}</h3><div className="form-grid">
            {config.fields.filter(field => (field.group || "Thông tin") === group).map(field => {
              if (isCpdMonthlyScheduleEdit &&
                (field.key === "host" || field.key === "hostEco") &&
                field.key !== scheduleHostField) return null;
              const currentRoom = (formValues.room || "").trim();
              const options = field.key === "room"
                ? ["", ...(isCpdMonthlyScheduleEdit ? CPD_LIVE_ROOMS : roomOptions)]
                : field.options || [];
              const hostParts = (formValues[field.key] || "").split("|");
              const showSecondHost = scheduleCanSelectDuo &&
                ((formValues.douHost || "").trim().toUpperCase() === "X" || hostParts.length > 1);
              return <label className={`form-field ${field.type === "textarea" ? "field-full" : ""}`} key={field.key}>
                <span>{field.label}{field.required && <i> *</i>}</span>
                {isCpdMonthlyScheduleEdit && field.key === scheduleHostField ? <>
                  <select disabled={!scheduleCanSelectHost} value={hostParts[0] || ""} onChange={event => updateScheduleHostSelection(field.key, 0, event.target.value)}>
                    <option value="">Chọn host</option>
                    {scheduleHostChoices.map(choice => <option key={choice.value} value={choice.value}>{schedulePicIsEco ? `${choice.name}${choice.code ? ` · ${choice.code}` : ""}` : `${choice.code || choice.value}${choice.name && choice.name !== choice.value ? ` · ${choice.name}` : ""}`}</option>)}
                  </select>
                  {showSecondHost && <select disabled={!scheduleCanSelectHost} value={hostParts[1] || ""} onChange={event => updateScheduleHostSelection(field.key, 1, event.target.value)}>
                    <option value="">Chọn host thứ hai</option>
                    {scheduleHostChoices.map(choice => <option key={choice.value} value={choice.value}>{schedulePicIsEco ? `${choice.name}${choice.code ? ` · ${choice.code}` : ""}` : `${choice.code || choice.value}${choice.name && choice.name !== choice.value ? ` · ${choice.name}` : ""}`}</option>)}
                  </select>}
                  <small>{schedulePicIsEco ? "Lưu vào HOST ECO (cột Q)." : scheduleCanSelectHost ? "Chỉ chọn mã host trong tab ECO ID; lưu vào cột O." : "PIC BAS chỉ được chọn host khi DUO/OP có DUO, F3 hoặc F4."} DUO HOST có thể để trống, chọn một hoặc tối đa hai host.</small>
                </> : isCpdMonthlyScheduleEdit && field.key === "douHost" ? <>
                  <select value={(formValues.douHost || "").trim().toUpperCase() === "X" ? "X" : ""} onChange={event => setFormValues(current => ({ ...current, douHost: event.target.value }))}>
                    <option value="">Không</option>{scheduleCanSelectDuo && <option value="X">Có (X)</option>}
                  </select>
                  <small>{scheduleCanSelectDuo ? "Lưu dấu X vào cột P để cho phép tối đa hai host." : "PIC BAS chỉ được bật DUO HOST khi DUO/OP có DUO."}</small>
                </> : field.type === "textarea" ? <textarea required={field.required} value={formValues[field.key] || ""} placeholder={field.hint || ""} onChange={event => setFormValues(current => ({ ...current, [field.key]: event.target.value }))}/> :
                  field.type === "select" ? <select required={field.required} value={formValues[field.key] ?? options[0] ?? ""} onChange={event => setFormValues(current => ({ ...current, [field.key]: event.target.value }))}>
                    {isCpdMonthlyScheduleEdit && field.key === "room" && currentRoom && !CPD_LIVE_ROOMS.includes(currentRoom) && <option value={currentRoom} disabled>Giá trị cũ: {currentRoom}</option>}
                    {options.map(option => <option key={option} value={option}>{field.key === "isKeep" ? (option === "1" ? "Keep" : "No keep") : field.key === "status" ? (option === "" ? "Không chọn" : "Hủy khung") : field.key === "room" && option === "" ? "Chưa chọn phòng" : field.key.endsWith("Flag") ? (option === "1" ? "Có" : "Không") : option}</option>)}
                  </select> :
                    <input type={field.type === "time" ? "time" : field.type === "number" ? "number" : "text"} min={field.type === "number" ? 1 : undefined} step={field.type === "number" ? 1 : undefined} required={field.required} value={formValues[field.key] || ""} placeholder={field.hint || ""} onChange={event => setFormValues(current => ({ ...current, [field.key]: event.target.value }))}/>}
                {field.hint && <small>{field.hint}</small>}
              </label>;
            })}
          </div></section>)}
          {module === "titles" && editing && platformFilterKey(editing.values.platform || "") === "TTS" && <div className={`title-length-check ${getComposedTitleLength(formValues, maxHostCodeLength) > 32 ? "over-limit" : ""}`}>
            <b>{getComposedTitleLength(formValues, maxHostCodeLength)} / 32 ký tự</b>
            <span>Đã tính mã host tối đa {maxHostCodeLength} ký tự, giờ (hh), ngày (dd/mm) và dấu gạch dưới.</span>
          </div>}
          {module === "titles" && editing && platformFilterKey(editing.values.platform || "") === "SHP" && <div className="title-length-check title-policy-note">
            <b>Kiểm tra nội dung Shopee</b>
            <span>Tự động kiểm tra các cụm từ được liệt kê; nội dung nhạy cảm, hàng cấm, bản quyền và thông tin sai lệch cần kiểm tra thủ công.</span>
          </div>}
        </div>
        <div className="form-footer"><button type="button" className="outline-button" onClick={() => setFormOpen(false)}>Hủy</button><button className="create-button" disabled={saving}><Check size={16}/>{saving ? "Đang lưu..." : "Lưu"}</button></div>
      </form></div>}

      {libraryModal && <div className="form-overlay"><form className="small-modal" aria-busy={librarySaving} onSubmit={saveLibraryItem}>
        <div className="form-header"><div><span className="eyebrow">THƯ VIỆN · {division}</span><h2>{editingLibraryId ? "Sửa sheet trong thư viện" : "Thêm sheet vào thư viện"}</h2><p>Danh mục sheet được quản lý bởi PIC division và Superadmin.</p></div><button type="button" className="icon-button" disabled={librarySaving} onClick={() => setLibraryModal(false)} aria-label="Đóng"><X/></button></div>
        <div className="form-content"><div className="form-grid">
          <label className="form-field"><span>Tên sheet *</span><input required disabled={librarySaving} value={libraryDraft.name} onChange={event => setLibraryDraft(current => ({ ...current, name: event.target.value }))}/></label>
          <label className="form-field"><span>Division</span><input disabled value={editingLibraryId ? library.find(item => item.id === editingLibraryId)?.division || division : division}/></label>
          <label className="form-field field-full"><span>Liên kết sheet</span><input disabled={librarySaving} type="url" value={libraryDraft.url} placeholder="https://docs.google.com/spreadsheets/d/..." onChange={event => setLibraryDraft(current => ({ ...current, url: event.target.value }))}/></label>
          <label className="form-field field-full"><span>Mô tả</span><textarea disabled={librarySaving} value={libraryDraft.description} onChange={event => setLibraryDraft(current => ({ ...current, description: event.target.value }))}/></label>
        </div></div>
        <div className="form-footer"><button type="button" className="outline-button" disabled={librarySaving} onClick={() => setLibraryModal(false)}>Hủy</button><button className="create-button" disabled={librarySaving}>{librarySaving ? <><LoaderCircle className="upload-spinner" size={16}/> Đang lưu...</> : <><Check size={16}/> Lưu vào thư viện</>}</button></div>
      </form></div>}

      {accountModal && <div className="form-overlay"><form className="small-modal" onSubmit={saveAdminAccount}>
        <div className="form-header"><div><span className="eyebrow">{accountModalMode === "profile" ? "HỒ SƠ CÁ NHÂN" : "SUPERADMIN"}</span><h2>{accountModalMode === "profile" ? "Cập nhật hồ sơ" : accountModalMode === "create" ? "Thêm tài khoản" : "Chỉnh sửa tài khoản"}</h2></div><button type="button" className="icon-button" onClick={() => setAccountModal(false)} aria-label="Đóng"><X/></button></div>
        <div className="form-content"><div className="form-grid">
          {accountModalMode === "profile" ? <>
            <label className="form-field field-full"><span>Avatar URL</span><input type="url" value={profileDraft.avatar} onChange={event => setProfileDraft(current => ({ ...current, avatar: event.target.value }))}/></label>
            <label className="form-field field-full"><span>Mật khẩu mới</span><input type="password" autoComplete="new-password" minLength={12} value={profileDraft.password} onChange={event => setProfileDraft(current => ({ ...current, password: event.target.value }))}/><small>Để trống nếu chỉ đổi avatar. Mật khẩu mới tối thiểu 12 ký tự.</small></label>
          </> : <>
            <label className="form-field"><span>User ID *</span><input autoComplete="off" required value={accountDraft.username} onChange={event => setAccountDraft(current => ({ ...current, username: event.target.value }))}/></label>
            <label className="form-field"><span>Tên hiển thị *</span><input required value={accountDraft.name} onChange={event => setAccountDraft(current => ({ ...current, name: event.target.value }))}/></label>
            <label className="form-field"><span>Role</span><select value={accountDraft.role} onChange={event => setAccountDraft(current => ({ ...current, role: event.target.value as AdminRole }))}><option value="superadmin">Superadmin</option><option value="admincpd">Admin CPD</option><option value="adminpng">Admin P&amp;G</option></select></label>
            <label className="form-field"><span>Avatar URL</span><input type="url" value={accountDraft.avatar} onChange={event => setAccountDraft(current => ({ ...current, avatar: event.target.value }))}/></label>
            <label className="form-field field-full"><span>{accountModalMode === "create" ? "Mật khẩu *" : "Mật khẩu mới"}</span><input type="password" autoComplete="new-password" minLength={12} required={accountModalMode === "create"} value={accountDraft.password || ""} onChange={event => setAccountDraft(current => ({ ...current, password: event.target.value }))}/><small>{accountModalMode === "create" ? "Ít nhất 12 ký tự." : "Để trống nếu không đổi mật khẩu."} Cột active trong LIST sẽ được đồng bộ khi khóa/mở.</small></label>
            <label className="form-field account-active-field"><span>Trạng thái</span><span className="account-active-control"><input type="checkbox" checked={accountDraft.active} onChange={event => setAccountDraft(current => ({ ...current, active: event.target.checked }))}/> Đang hoạt động</span></label>
          </>}
        </div></div>
        <div className="form-footer"><button type="button" className="outline-button" onClick={() => setAccountModal(false)}>Hủy</button><button className="create-button"><Check size={16}/> Lưu</button></div>
      </form></div>}

      {(uploadingDrafts || librarySaving || (uploadNotice && toast)) && <div className={`upload-lock-overlay ${uploadNotice ? `upload-result-${toastTone}` : ""}`} role="dialog" aria-modal="true" aria-label={uploadingDrafts || librarySaving ? "Đang cập nhật dữ liệu" : noticeContext === "library-success" ? "Đã lưu sheet" : noticeContext === "library-refresh-error" ? "Đã lưu sheet nhưng không tải lại được thư viện" : noticeContext === "library-error" ? "Lưu sheet thất bại" : toastTone === "error" ? "Tải dữ liệu thất bại" : "Tải dữ liệu thành công"} tabIndex={-1} autoFocus onKeyDown={event => {
        if (!uploadingDrafts && !librarySaving && event.key === "Tab") {
          event.preventDefault();
          event.currentTarget.querySelector("button")?.focus();
        }
        if (!uploadingDrafts && !librarySaving && event.key === "Escape") {
          setToast("");
          setUploadNotice(false);
        }
      }}>
        <section className={`upload-progress-card ${uploadNotice && !uploadingDrafts && !librarySaving ? `upload-result-card upload-result-card-${toastTone}` : ""}`}>
          <span className="upload-progress-icon">{uploadingDrafts || librarySaving ? <LoaderCircle className="upload-spinner" size={24}/> : toastTone === "error" ? <AlertCircle size={24}/> : <Check size={24}/>}</span>
          <h2>{uploadingDrafts || librarySaving ? "Đang cập nhật dữ liệu" : noticeContext === "library-success" ? "Sheet đã được lưu" : noticeContext === "library-refresh-error" ? "Sheet đã lưu, tải lại chưa thành công" : noticeContext === "library-error" ? "Không thể lưu sheet" : toastTone === "error" ? "Cập nhật chưa hoàn tất" : "Cập nhật thành công"}</h2>
          <p>{uploadingDrafts || librarySaving ? uploadStage || "Vui lòng chờ trong giây lát..." : toast}</p>
          <div className={`upload-progress-track ${uploadNotice && !uploadingDrafts && !librarySaving ? "is-complete" : ""}`} role={uploadingDrafts || librarySaving ? "progressbar" : "status"} aria-label={uploadingDrafts || librarySaving ? "Đang tải dữ liệu lên" : undefined}><i/></div>
          {uploadingDrafts || librarySaving
            ? <small>Vui lòng không đóng trang hoặc thao tác cho đến khi hoàn tất.</small>
            : <button className="upload-result-close" onClick={() => { setToast(""); setUploadNotice(false); }}>Đóng</button>}
        </section>
      </div>}
      {toast && !uploadNotice && <div className={`toast toast-${toastTone}`} role={toastTone === "error" ? "alert" : "status"}>{toastTone === "error" ? <AlertCircle size={20}/> : <Check size={20}/>}<span>{toast}</span></div>}
    </div>
  );
}
