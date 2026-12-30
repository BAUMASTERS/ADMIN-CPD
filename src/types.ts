export type ModuleKey = "schedules" | "backgrounds" | "titles" | "hosts" | "equipment";
export type ThemeMode = "light" | "dark";

export type RecordItem = {
  id: string;
  rowNumber: number;
  version: string;
  sourceId?: string;
  values: Record<string, string>;
};

export type FieldConfig = {
  key: string;
  label: string;
  type?: "text" | "textarea" | "time" | "select" | "url" | "number";
  required?: boolean;
  options?: string[];
  hint?: string;
  group?: string;
};

export type ModuleConfig = {
  title: string;
  description: string;
  singular: string;
  columns: { key: string; label: string }[];
  fields: FieldConfig[];
};

export const moduleConfig: Record<ModuleKey, ModuleConfig> = {
  schedules: {
    title: "Lịch",
    description: "Quản lý lịch live, phòng và trạng thái vận hành.",
    singular: "khung giờ",
    columns: [
      { key: "date", label: "Ngày" }, { key: "time", label: "Khung giờ" },
      { key: "platform", label: "Sàn" }, { key: "brand", label: "Thương hiệu" },
      { key: "host", label: "Host / PIC" }, { key: "room", label: "Phòng" },
      { key: "status", label: "Trạng thái" }
    ],
    fields: [
      { key: "host", label: "HOST", group: "Vận hành" },
      { key: "douHost", label: "DUO HOST", group: "Vận hành" },
      { key: "hostEco", label: "HOST ECO", group: "Vận hành" },
      { key: "room", label: "ROOM", type: "select", options: ["BAU", "CPD LED", "LED70"], group: "Vận hành" },
      { key: "status", label: "STATUS", type: "select", options: ["", "cancel"], group: "Vận hành" },
      { key: "isKeep", label: "KEEP", type: "select", options: ["0", "1"], group: "Vận hành" }
    ]
  },
  backgrounds: {
    title: "Background",
    description: "Cập nhật hình ảnh, ghi chú và loại background theo sàn và thương hiệu.",
    singular: "background",
    columns: [
      { key: "platform", label: "Sàn" }, { key: "brand", label: "Thương hiệu" },
      { key: "type", label: "Loại" }, { key: "link1", label: "Background 1" },
      { key: "link2", label: "Background 2" }, { key: "sharedNote", label: "Ghi chú" }
    ],
    fields: [
      { key: "type", label: "Loại background", group: "Thông tin chung" },
      { key: "link1", label: "Đường dẫn background 1", type: "url", hint: "URL hoặc ID Google Drive", group: "Tài nguyên" },
      { key: "note1", label: "Ghi chú background 1", type: "textarea", group: "Tài nguyên" },
      { key: "link2", label: "Đường dẫn background 2", type: "url", group: "Tài nguyên" },
      { key: "note2", label: "Ghi chú background 2", type: "textarea", group: "Tài nguyên" },
      { key: "sharedNote", label: "Ghi chú chung", type: "textarea", group: "Ghi chú" }
    ]
  },
  titles: {
    title: "Tiêu đề",
    description: "Quản lý mẫu tiêu đề và các thành phần ghép tự động.",
    singular: "tiêu đề",
    columns: [
      { key: "platform", label: "Sàn" }, { key: "brand", label: "Thương hiệu" },
      { key: "title", label: "Mẫu tiêu đề" }, { key: "flags", label: "Thành phần ghép" }
    ],
    fields: [
      { key: "title", label: "Mẫu tiêu đề", type: "textarea", required: true, group: "Nội dung" },
      { key: "hostFlag", label: "Ghép mã host", type: "select", options: ["0", "1"], required: true, group: "Thành phần ghép" },
      { key: "timeFlag", label: "Ghép giờ", type: "select", options: ["0", "1"], required: true, group: "Thành phần ghép" },
      { key: "dateFlag", label: "Ghép ngày", type: "select", options: ["0", "1"], required: true, group: "Thành phần ghép" }
    ]
  },
  hosts: {
    title: "Danh sách host",
    description: "Danh sách tên host và mã tham chiếu dùng trong lịch phát sóng.",
    singular: "mã host",
    columns: [{ key: "name", label: "Tên host" }, { key: "hostCode", label: "Mã host" }],
    fields: [
      { key: "name", label: "Tên host", required: true, group: "Thông tin host" },
      { key: "hostCode", label: "Mã host", required: true, group: "Thông tin host" }
    ]
  },
  equipment: {
    title: "Quản lý thiết bị",
    description: "Danh sách thiết bị theo phòng và division.",
    singular: "thiết bị",
    columns: [
      { key: "division", label: "DIVISION" },
      { key: "room", label: "Room" },
      { key: "live", label: "Live" },
      { key: "anydesk", label: "ANYDESK" },
      { key: "ip", label: "IP" },
      { key: "cam", label: "CAM" },
      { key: "lens", label: "LENS" },
      { key: "dummy", label: "DUMMY" },
      { key: "dummyCup", label: "CỐC DUMMY" },
      { key: "pc", label: "PC" },
      { key: "wifiCard", label: "CARD WIFI" },
      { key: "window", label: "WINDOW" },
      { key: "ringLight", label: "ĐÈN RING" },
      { key: "softbox", label: "ĐÈN SOFTBOX" },
      { key: "blackStand", label: "CHÂN ĐEN" },
      { key: "inoxStand", label: "CHÂN INOX" },
      { key: "camStand", label: "CHÂN CAM" },
      { key: "cStand", label: "CHÂN C STAND" },
      { key: "backdrop", label: "PHÔNG" },
      { key: "mic", label: "MIC" },
      { key: "mouse", label: "CHUỘT" },
      { key: "keyboard", label: "BÀN PHÍM" },
      { key: "capture", label: "CAM LINK/EZ CAP" },
      { key: "hdmiCable", label: "DÂY HDMI" },
      { key: "micHdmiCable", label: "DÂY MICRO- HDMI" },
      { key: "note", label: "Note" }
    ],
    fields: [
      { key: "division", label: "DIVISION", type: "select", options: ["CPD", "PNG"], required: true, group: "Thông tin phòng" },
      { key: "room", label: "Room", required: true, group: "Thông tin phòng" },
      { key: "live", label: "Live", group: "Thông tin phòng" },
      { key: "anydesk", label: "ANYDESK", group: "Kết nối" },
      { key: "ip", label: "IP", group: "Kết nối" },
      { key: "cam", label: "CAM", group: "Thiết bị" },
      { key: "lens", label: "LENS", group: "Thiết bị" },
      { key: "dummy", label: "DUMMY", group: "Thiết bị" },
      { key: "dummyCup", label: "CỐC DUMMY", group: "Thiết bị" },
      { key: "pc", label: "PC", group: "Thiết bị" },
      { key: "wifiCard", label: "CARD WIFI", group: "Thiết bị" },
      { key: "window", label: "WINDOW", group: "Thiết bị" },
      { key: "ringLight", label: "ĐÈN RING", group: "Thiết bị" },
      { key: "softbox", label: "ĐÈN SOFTBOX", group: "Thiết bị" },
      { key: "blackStand", label: "CHÂN ĐEN", group: "Thiết bị" },
      { key: "inoxStand", label: "CHÂN INOX", group: "Thiết bị" },
      { key: "camStand", label: "CHÂN CAM", group: "Thiết bị" },
      { key: "cStand", label: "CHÂN C STAND", group: "Thiết bị" },
      { key: "backdrop", label: "PHÔNG", group: "Thiết bị" },
      { key: "mic", label: "MIC", group: "Thiết bị" },
      { key: "mouse", label: "CHUỘT", group: "Thiết bị" },
      { key: "keyboard", label: "BÀN PHÍM", group: "Thiết bị" },
      { key: "capture", label: "CAM LINK/EZ CAP", group: "Thiết bị" },
      { key: "hdmiCable", label: "DÂY HDMI", group: "Thiết bị" },
      { key: "micHdmiCable", label: "DÂY MICRO- HDMI", group: "Thiết bị" },
      { key: "note", label: "Note", type: "textarea", group: "Ghi chú" }
    ]
  }
};

export const equipmentSettingsConfig: ModuleConfig = {
  title: "Thông số",
  description: "Thông số camera, đèn, OBS và thông tin vận hành theo phòng.",
  singular: "thông số",
  columns: [
    { key: "division", label: "DIVISION" },
    { key: "room", label: "ROOM" },
    { key: "live", label: "LIVE" },
    { key: "cam1Resolution", label: "CAM 1 RESOLUTION" },
    { key: "cam1Fps", label: "CAM 1 FPS" },
    { key: "cam1Wb", label: "CAM 1 WB" },
    { key: "cam1TempFilter", label: "CAM 1 C.Temp/Filter" },
    { key: "cam1Iso", label: "CAM 1 ISO" },
    { key: "cam1Shutter", label: "CAM 1 SHUTTER SPEED" },
    { key: "cam1Profile", label: "CAM 1 PROFILE" },
    { key: "cam1BlackLevel", label: "CAM 1 BLACK LEVEL" },
    { key: "cam1Gamma", label: "CAM 1 GAMMA" },
    { key: "cam1ColorMode", label: "CAM 1 COLOR MODE" },
    { key: "cam1Saturation", label: "CAM 1 SATURATION" },
    { key: "cam2Resolution", label: "CAM 2 RESOLUTION" },
    { key: "cam2Wb", label: "CAM 2 WB" },
    { key: "cam2TempFilter", label: "CAM 2 C.Temp/Filter" },
    { key: "cam2Iso", label: "CAM 2 ISO" },
    { key: "cam2Shutter", label: "CAM 2 SHUTTER SPEED" },
    { key: "cam2Profile", label: "CAM 2 PROFILE" },
    { key: "cam2BlackLevel", label: "CAM 2 BLACK LEVEL" },
    { key: "cam2Gamma", label: "CAM 2 GAMMA" },
    { key: "cam2ColorMode", label: "CAM 2 COLOR MODE" },
    { key: "cam2Fps", label: "CAM 2 FPS" },
    { key: "cam2Saturation", label: "CAM 2 SATURATION" },
    { key: "leftLight", label: "ĐÈN TRÁI" },
    { key: "leftLightWb", label: "WB ĐÈN TRÁI" },
    { key: "rightLight", label: "ĐÈN PHẢI" },
    { key: "rightLightWb", label: "WB ĐÈN PHẢI" },
    { key: "ringLight", label: "ĐÈN RING" },
    { key: "videoEncoder", label: "VIDEO ENCODER" },
    { key: "bitrate", label: "BITRATE" },
    { key: "obsBase", label: "OBS RESOLUTION (BASE)" },
    { key: "obsOutput", label: "OBS RESOLUTION (OUTPUT)" },
    { key: "commonFps", label: "COMMON FPS VALUE" },
    { key: "note", label: "NOTE" }
  ],
  fields: [
    { key: "division", label: "DIVISION", type: "select", options: ["CPD", "PNG"], required: true, group: "Thông tin phòng" },
    { key: "room", label: "ROOM", required: true, group: "Thông tin phòng" },
    { key: "live", label: "LIVE", group: "Thông tin phòng" },
    { key: "cam1Resolution", label: "CAM 1 RESOLUTION", group: "Camera 1" },
    { key: "cam1Fps", label: "CAM 1 FPS", group: "Camera 1" },
    { key: "cam1Wb", label: "CAM 1 WB", group: "Camera 1" },
    { key: "cam1TempFilter", label: "CAM 1 C.Temp/Filter", group: "Camera 1" },
    { key: "cam1Iso", label: "CAM 1 ISO", group: "Camera 1" },
    { key: "cam1Shutter", label: "CAM 1 SHUTTER SPEED", group: "Camera 1" },
    { key: "cam1Profile", label: "CAM 1 PROFILE", group: "Camera 1" },
    { key: "cam1BlackLevel", label: "CAM 1 BLACK LEVEL", group: "Camera 1" },
    { key: "cam1Gamma", label: "CAM 1 GAMMA", group: "Camera 1" },
    { key: "cam1ColorMode", label: "CAM 1 COLOR MODE", group: "Camera 1" },
    { key: "cam1Saturation", label: "CAM 1 SATURATION", group: "Camera 1" },
    { key: "cam2Resolution", label: "CAM 2 RESOLUTION", group: "Camera 2" },
    { key: "cam2Wb", label: "CAM 2 WB", group: "Camera 2" },
    { key: "cam2TempFilter", label: "CAM 2 C.Temp/Filter", group: "Camera 2" },
    { key: "cam2Iso", label: "CAM 2 ISO", group: "Camera 2" },
    { key: "cam2Shutter", label: "CAM 2 SHUTTER SPEED", group: "Camera 2" },
    { key: "cam2Profile", label: "CAM 2 PROFILE", group: "Camera 2" },
    { key: "cam2BlackLevel", label: "CAM 2 BLACK LEVEL", group: "Camera 2" },
    { key: "cam2Gamma", label: "CAM 2 GAMMA", group: "Camera 2" },
    { key: "cam2ColorMode", label: "CAM 2 COLOR MODE", group: "Camera 2" },
    { key: "cam2Fps", label: "CAM 2 FPS", group: "Camera 2" },
    { key: "cam2Saturation", label: "CAM 2 SATURATION", group: "Camera 2" },
    { key: "leftLight", label: "ĐÈN TRÁI", group: "Đèn" },
    { key: "leftLightWb", label: "WB ĐÈN TRÁI", group: "Đèn" },
    { key: "rightLight", label: "ĐÈN PHẢI", group: "Đèn" },
    { key: "rightLightWb", label: "WB ĐÈN PHẢI", group: "Đèn" },
    { key: "ringLight", label: "ĐÈN RING", group: "Đèn" },
    { key: "videoEncoder", label: "VIDEO ENCODER", group: "OBS" },
    { key: "bitrate", label: "BITRATE", group: "OBS" },
    { key: "obsBase", label: "OBS RESOLUTION (BASE)", group: "OBS" },
    { key: "obsOutput", label: "OBS RESOLUTION (OUTPUT)", group: "OBS" },
    { key: "commonFps", label: "COMMON FPS VALUE", group: "OBS" },
    { key: "note", label: "NOTE", type: "textarea", group: "Ghi chú" }
  ]
};

export const moduleKeys: ModuleKey[] = ["schedules", "backgrounds", "titles", "hosts", "equipment"];
