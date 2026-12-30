import type { ModuleKey, RecordItem } from "../types";
import {
  deleteBackendRecord,
  isBackendEnabled,
  listBackendRecords,
  saveBackendRecord,
  saveBackendDataBatch,
  saveBackendScheduleBatch
} from "./api";

// Keeps the UI usable as a demo until the Apps Script API is enabled.
function demoDate(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
}

const demoScheduleSourceId = `T${new Date().getMonth() + 1}.${new Date().getFullYear()}`;

const seed: Record<ModuleKey, RecordItem[]> = {
  schedules: [
    { id: "sch-001", rowNumber: 2, sourceId: demoScheduleSourceId, version: "demo-1", values: { date: demoDate(0), startTime: "07:00", endTime: "12:00", day: "Tue", hour: "3", type: "Lịch hằng ngày", studio: "CPD", platform: "TikTok", brand: "3CE", pic: "BAS", sourceHost: "TRÚC NGUYỄN", sourceEco: "", sourceDuoOp: "DUO, OP", kolLive: "", host: "ECO001", douHost: "", hostEco: "", room: "BAU", status: "", isKeep: "1" } },
    { id: "sch-002", rowNumber: 3, sourceId: demoScheduleSourceId, version: "demo-2", values: { date: demoDate(0), startTime: "12:00", endTime: "18:00", day: "Tue", hour: "3", type: "Lịch hằng ngày", studio: "CPD", platform: "TikTok", brand: "3CE", pic: "BAS", sourceHost: "KIM PHÚC", sourceEco: "", sourceDuoOp: "DUO, F3", kolLive: "", host: "ECO001|ECO002", douHost: "X", hostEco: "", room: "CPD LED", status: "", isKeep: "1" } },
    { id: "sch-003", rowNumber: 4, sourceId: demoScheduleSourceId, version: "demo-3", values: { date: demoDate(0), startTime: "18:00", endTime: "00:00", day: "Tue", hour: "3", type: "Lịch hằng ngày", studio: "CPD", platform: "TikTok", brand: "3CE", pic: "ECO", sourceHost: "ECO", sourceEco: "DIỄM CHÂU", sourceDuoOp: "", kolLive: "", host: "", douHost: "", hostEco: "Nguyễn A", room: "LED70", status: "", isKeep: "0" } },
    { id: "sch-004", rowNumber: 5, sourceId: demoScheduleSourceId, version: "demo-4", values: { date: demoDate(4), startTime: "10:00", endTime: "12:00", day: "Sat", hour: "2", type: "Lịch campaign", studio: "Studio Q8", platform: "TikTok", brand: "OAP", pic: "BAS", sourceHost: "NGUYỄN G", sourceEco: "", sourceDuoOp: "", kolLive: "", host: "Nguyễn C", douHost: "", hostEco: "", room: "P110 L1", status: "Sắp live", isKeep: "0" } },
    { id: "sch-005", rowNumber: 6, sourceId: demoScheduleSourceId, version: "demo-5", values: { date: demoDate(6), startTime: "19:00", endTime: "21:00", day: "Mon", hour: "2", type: "Booking host", studio: "Studio thuê ngoài", platform: "Shopee", brand: "Dr.G", pic: "BAS", sourceHost: "NGUYỄN I", sourceEco: "", sourceDuoOp: "", kolLive: "", host: "Trần B", douHost: "", hostEco: "", room: "SemiMega 3CE", status: "Đang hoạt động", isKeep: "0" } }
  ],
  backgrounds: [
    { id: "bg-001", rowNumber: 2, version: "demo-1", values: { platform: "Shopee", brand: "3CE", type: "Main", link1: "Google Drive", note1: "Background chính", sharedNote: "Đã duyệt" } },
    { id: "bg-002", rowNumber: 3, version: "demo-2", values: { platform: "TikTok", brand: "MNY", type: "Campaign", link1: "Google Drive", link2: "Google Drive", sharedNote: "Dùng cho chiến dịch tháng 11" } }
  ],
  titles: [
    { id: "title-001", rowNumber: 1, version: "demo-1", values: { platform: "Shopee", brand: "3CE", title: "LIVE SIÊU SALE | {HOST} | {TIME}", hostFlag: "1", timeFlag: "1", dateFlag: "0" } },
    { id: "title-002", rowNumber: 2, version: "demo-2", values: { platform: "TikTok", brand: "MNY", title: "ƯU ĐÃI ĐỘC QUYỀN {DATE}", hostFlag: "0", timeFlag: "0", dateFlag: "1" } }
  ],
  hosts: [
    { id: "host-001", rowNumber: 2, version: "demo-1", values: { name: "Nguyễn A", hostCode: "ECO001" } },
    { id: "host-004", rowNumber: 5, version: "demo-4", values: { name: "Nguyễn D", hostCode: "ECO002" } },
    { id: "host-002", rowNumber: 3, version: "demo-2", values: { name: "Trần B", hostCode: "CPD012" } },
    { id: "host-003", rowNumber: 4, version: "demo-3", values: { name: "Nguyễn C", hostCode: "CPD013" } }
  ],
  equipment: [
    {
      id: "equipment-001",
      rowNumber: 2,
      version: "demo-1",
      values: { division: "CPD", room: "BAU 5", live: "Dr.G TTS", anydesk: "", ip: "", cam: "2 CAM ZVE-10", lens: "1 SIGMA 30\n1 SONY FE 50", dummy: "2", dummyCup: "2", pc: "1 BỘ PC I5", wifiCard: "", window: "10 Pro", ringLight: "1 BỘ", softbox: "2 CÁI 150", blackStand: "3", inoxStand: "2", camStand: "1", cStand: "1", backdrop: "1 XANH", mic: "1 RODE", mouse: "2", keyboard: "1 DÀY\n1 SỔ", capture: "1 EZCAP", hdmiCable: "2", micHdmiCable: "2", note: "" }
    }
  ]
};

type Division = "CPD" | "P&G";
export type ScheduleBatchOutcome = {
  sourceId: string;
  rowNumber: number;
  success: boolean;
  error?: string;
};
export type RecordBatchMutation = {
  key: string;
  module: ModuleKey;
  hostGroup: string;
  operation: "save" | "create" | "delete";
  record: RecordItem;
  values?: Record<string, string>;
};
export type RecordBatchOutcome = { key: string; success: boolean; error?: string };
const dataByDivision: Record<Division, Record<ModuleKey, RecordItem[]>> = {
  CPD: structuredClone(seed),
  "P&G": structuredClone(seed)
};
dataByDivision["P&G"].schedules = dataByDivision["P&G"].schedules.map(record => ({ ...record, sourceId: "mega" }));
const equipmentSettingsByDivision: Record<Division, RecordItem[]> = {
  CPD: [{
    id: "equipment-settings-001",
    rowNumber: 2,
    version: "demo-settings-1",
    values: {
      division: "CPD",
      room: "BAU 5",
      live: "Dr.G TTS",
      cam1Resolution: "3840x2160",
      cam1Fps: "Match Output FPS",
      cam1Wb: "",
      cam1TempFilter: "",
      cam1Iso: "",
      cam1Shutter: "",
      cam1Profile: "",
      cam1BlackLevel: "",
      cam1Gamma: "",
      cam1ColorMode: "",
      cam1Saturation: "",
      cam2Resolution: "1920x1080",
      cam2Wb: "",
      cam2TempFilter: "",
      cam2Iso: "",
      cam2Shutter: "",
      cam2Profile: "",
      cam2BlackLevel: "",
      cam2Gamma: "",
      cam2ColorMode: "",
      cam2Fps: "Match Output FPS",
      cam2Saturation: "",
      leftLight: "",
      leftLightWb: "",
      rightLight: "",
      rightLightWb: "",
      ringLight: "",
      videoEncoder: "H.264",
      bitrate: "6000",
      obsBase: "3840x2160",
      obsOutput: "1920x1080",
      commonFps: "30",
      note: ""
    }
  }],
  "P&G": []
};

const wait = (ms = 180) => new Promise(resolve => setTimeout(resolve, ms));

export async function listRecords(
  module: ModuleKey,
  division: Division = "CPD",
  hostGroup = "ECO ID",
  forceRefresh = false,
  scheduleMonth?: string
): Promise<RecordItem[]> {
  if (isBackendEnabled) return listBackendRecords(module, division, hostGroup, forceRefresh, scheduleMonth);
  if (module === "equipment" && hostGroup === "THONG_SO") {
    return structuredClone(equipmentSettingsByDivision[division]);
  }
  const rows = dataByDivision[division][module];
  const selectedRows = module === "hosts"
    ? rows.filter(item => hostGroup === "ECO ID"
      ? item.values.hostCode?.startsWith("ECO")
      : !item.values.hostCode?.startsWith("ECO"))
    : module === "equipment"
      ? rows.filter(item => (division === "P&G" ? "PNG" : "CPD") === item.values.division)
    : rows;
  return structuredClone(selectedRows);
}

export async function saveRecord(module: ModuleKey, values: Record<string, string>, existing?: RecordItem, division: Division = "CPD", hostGroup = "ECO ID"): Promise<void> {
  if (isBackendEnabled) return saveBackendRecord(module, values, existing, division, hostGroup);
  await wait(260);
  if (module !== "hosts" && module !== "equipment" && !existing) {
    throw new Error("Chỉ có thể tạo mới mã host hoặc thiết bị.");
  }
  if (module === "equipment" && hostGroup === "THONG_SO") {
    const settings = equipmentSettingsByDivision[division];
    const next = existing
      ? { ...existing, values: { ...existing.values, ...values }, version: `demo-settings-${Date.now()}` }
      : { id: `equipment-settings-${Date.now()}`, rowNumber: settings.length + 2, version: `demo-settings-${Date.now()}`, values: { ...values } };
    equipmentSettingsByDivision[division] = existing
      ? settings.map(item => item.id === existing.id ? next : item)
      : [next, ...settings];
    return;
  }
  const data = dataByDivision[division];
  if (existing) {
    if (module === "titles" &&
      (values.platform !== existing.values.platform || values.brand !== existing.values.brand)) {
      throw new Error("Không thể thay đổi sàn hoặc thương hiệu của title.");
    }
    data[module] = data[module].map(item => item.id === existing.id
      ? { ...item, values: { ...item.values, ...values }, version: `demo-${Date.now()}` }
      : item);
  } else {
    const next = { id: `${module}-${Date.now()}`, rowNumber: data[module].length + 2, version: `demo-${Date.now()}`, values: { ...values } };
    data[module] = [next, ...data[module]];
  }
}

export async function saveScheduleBatch(
  records: Array<{ record: RecordItem; values: Record<string, string> }>,
  division: Division
): Promise<ScheduleBatchOutcome[]> {
  if (isBackendEnabled) return saveBackendScheduleBatch(records, division);
  await Promise.all(records.map(({ record, values }) =>
    saveRecord("schedules", values, record, division, "ECO ID")
  ));
  return records.map(({ record }) => ({
    sourceId: record.sourceId || "mega",
    rowNumber: record.rowNumber,
    success: true
  }));
}

export async function uploadRecordDrafts(
  mutations: RecordBatchMutation[],
  division: Division
): Promise<RecordBatchOutcome[]> {
  if (isBackendEnabled) return saveBackendDataBatch(mutations, division);
  const outcomes = await Promise.all(mutations.map(async mutation => {
    try {
      if (mutation.operation === "delete") {
        await deleteRecord(mutation.module, mutation.record, division, mutation.hostGroup);
      } else {
        await saveRecord(
          mutation.module,
          mutation.values || {},
          mutation.operation === "create" ? undefined : mutation.record,
          division,
          mutation.hostGroup
        );
      }
      return { key: mutation.key, success: true };
    } catch (error) {
      return {
        key: mutation.key,
        success: false,
        error: error instanceof Error ? error.message : "Không thể lưu bản ghi."
      };
    }
  }));
  return outcomes;
}

export async function deleteRecord(module: ModuleKey, record: RecordItem, division: Division = "CPD", hostGroup = "ECO ID"): Promise<void> {
  if (isBackendEnabled) return deleteBackendRecord(module, record, division, hostGroup);
  await wait(220);
  if (module !== "hosts" && module !== "equipment") {
    throw new Error("Chỉ có thể xóa mã host hoặc thiết bị.");
  }
  if (module === "equipment" && hostGroup === "THONG_SO") {
    equipmentSettingsByDivision[division] = equipmentSettingsByDivision[division].filter(item => item.id !== record.id);
    return;
  }
  dataByDivision[division][module] = dataByDivision[division][module].filter(item => item.id !== record.id);
}
