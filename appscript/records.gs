function adminListRecords(token, section, hostGroup, division, scheduleDate, scheduleMonth, scheduleStartDate, scheduleEndDate, forceRefresh) {
  const requester = requireAdminAccess_(token);
  const readOnlyCpdIdAccess = requester.role === 'adminpng' &&
    String(division || '').trim().toUpperCase() === 'P&G' &&
    section === 'hosts' && isCpdIdHostGroup_(hostGroup);
  if (!readOnlyCpdIdAccess) requireAdminDivisionAccess_(token, division);
  if (section === 'schedules') {
    const dateKey = scheduleDate ? normalizeScheduleDate_(scheduleDate) : '';
    const monthKey = scheduleMonth ? normalizeScheduleMonth_(scheduleMonth) : '';
    const range = normalizeScheduleRange_(scheduleStartDate, scheduleEndDate, dateKey, monthKey);
    return getScheduleSourcesForDivision_(division, null, dateKey, monthKey, range.start, range.end)
      .reduce((records, source) => records.concat(
        listScheduleRecordsFromSheet_(source, dateKey, monthKey, range.start, range.end, forceRefresh)
      ), []);
  }
  if (section === 'equipment') {
    return hostGroup === 'THONG_SO'
      ? adminListEquipmentSettingsRecords_(division)
      : adminListEquipmentRecords_(division);
  }

  const spreadsheet = readOnlyCpdIdAccess ? getAdminSpreadsheet_('CPD') : getAdminSpreadsheet_(division);
  return adminListRecordsFromSpreadsheet_(spreadsheet, section, hostGroup);
}

function adminListEquipmentRecords_(division) {
  const sheet = getEquipmentSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, 26).getDisplayValues();
  return rows.map(function(row, index) {
    if (normalizeEquipmentDivision_(row[0]) !== normalizeEquipmentDivision_(division)) return null;
    return {
      rowNumber: index + 2,
      version: makeRowVersion_(row),
      values: {
        division: normalizeEquipmentDivision_(row[0]),
        room: String(row[1] || ''),
        live: String(row[2] || ''),
        anydesk: String(row[3] || ''),
        ip: String(row[4] || ''),
        cam: String(row[5] || ''),
        lens: String(row[6] || ''),
        dummy: String(row[7] || ''),
        dummyCup: String(row[8] || ''),
        pc: String(row[9] || ''),
        wifiCard: String(row[10] || ''),
        window: String(row[11] || ''),
        ringLight: String(row[12] || ''),
        softbox: String(row[13] || ''),
        blackStand: String(row[14] || ''),
        inoxStand: String(row[15] || ''),
        camStand: String(row[16] || ''),
        cStand: String(row[17] || ''),
        backdrop: String(row[18] || ''),
        mic: String(row[19] || ''),
        mouse: String(row[20] || ''),
        keyboard: String(row[21] || ''),
        capture: String(row[22] || ''),
        hdmiCable: String(row[23] || ''),
        micHdmiCable: String(row[24] || ''),
        note: String(row[25] || '')
      }
    };
  }).filter(Boolean);
}

function getEquipmentSheet_() {
  const spreadsheet = SpreadsheetApp.openById(ADMIN_ACCOUNT_DIRECTORY_SPREADSHEET_ID);
  let sheet = spreadsheet.getSheetByName('THIET_BI');
  if (!sheet) sheet = spreadsheet.insertSheet('THIET_BI');
  const headers = [
    'DIVISION', 'Room', 'Live', 'ANYDESK', 'IP', 'CAM', 'LENS', 'DUMMY', 'CỐC DUMMY',
    'PC', 'CARD WIFI', 'WINDOW', 'ĐÈN RING', 'ĐÈN SOFTBOX', 'CHÂN ĐEN', 'CHÂN INOX',
    'CHÂN CAM', 'CHÂN C STAND', 'PHÔNG', 'MIC', 'CHUỘT', 'BÀN PHÍM',
    'CAM LINK/EZ CAP', 'DÂY HDMI', 'DÂY MICRO- HDMI', 'Note'
  ];
  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  if (!spreadsheet.getSheetByName('THONG_SO')) spreadsheet.insertSheet('THONG_SO');
  return sheet;
}

function adminListEquipmentSettingsRecords_(division) {
  const sheet = getEquipmentSettingsSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, 36).getDisplayValues();
  return rows.map(function(row, index) {
    if (normalizeEquipmentDivision_(row[0]) !== normalizeEquipmentDivision_(division)) return null;
    return {
      rowNumber: index + 2,
      version: makeRowVersion_(row),
      values: {
        division: normalizeEquipmentDivision_(row[0]),
        room: String(row[1] || ''),
        live: String(row[2] || ''),
        cam1Resolution: String(row[3] || ''),
        cam1Fps: String(row[4] || ''),
        cam1Wb: String(row[5] || ''),
        cam1TempFilter: String(row[6] || ''),
        cam1Iso: String(row[7] || ''),
        cam1Shutter: String(row[8] || ''),
        cam1Profile: String(row[9] || ''),
        cam1BlackLevel: String(row[10] || ''),
        cam1Gamma: String(row[11] || ''),
        cam1ColorMode: String(row[12] || ''),
        cam1Saturation: String(row[13] || ''),
        cam2Resolution: String(row[14] || ''),
        cam2Wb: String(row[15] || ''),
        cam2TempFilter: String(row[16] || ''),
        cam2Iso: String(row[17] || ''),
        cam2Shutter: String(row[18] || ''),
        cam2Profile: String(row[19] || ''),
        cam2BlackLevel: String(row[20] || ''),
        cam2Gamma: String(row[21] || ''),
        cam2ColorMode: String(row[22] || ''),
        cam2Fps: String(row[23] || ''),
        cam2Saturation: String(row[24] || ''),
        leftLight: String(row[25] || ''),
        leftLightWb: String(row[26] || ''),
        rightLight: String(row[27] || ''),
        rightLightWb: String(row[28] || ''),
        ringLight: String(row[29] || ''),
        videoEncoder: String(row[30] || ''),
        bitrate: String(row[31] || ''),
        obsBase: String(row[32] || ''),
        obsOutput: String(row[33] || ''),
        commonFps: String(row[34] || ''),
        note: String(row[35] || '')
      }
    };
  }).filter(Boolean);
}

function getEquipmentSettingsSheet_() {
  const spreadsheet = SpreadsheetApp.openById(ADMIN_ACCOUNT_DIRECTORY_SPREADSHEET_ID);
  let sheet = spreadsheet.getSheetByName('THONG_SO');
  if (!sheet) sheet = spreadsheet.insertSheet('THONG_SO');
  const headers = [
    'DIVISION', 'ROOM', 'LIVE',
    'CAM 1 RESOLUTION', 'CAM 1 FPS', 'CAM 1 WB', 'CAM 1 C.Temp/Filter', 'CAM 1 ISO',
    'CAM 1 SHUTTER SPEED', 'CAM 1 PROFILE', 'CAM 1 BLACK LEVEL', 'CAM 1 GAMMA',
    'CAM 1 COLOR MODE', 'CAM 1 SATURATION',
    'CAM 2 RESOLUTION', 'CAM 2 WB', 'CAM 2 C.Temp/Filter', 'CAM 2 ISO',
    'CAM 2 SHUTTER SPEED', 'CAM 2 PROFILE', 'CAM 2 BLACK LEVEL', 'CAM 2 GAMMA',
    'CAM 2 COLOR MODE', 'CAM 2 FPS', 'CAM 2 SATURATION',
    'ĐÈN TRÁI', 'WB ĐÈN TRÁI', 'ĐÈN PHẢI', 'WB ĐÈN PHẢI', 'ĐÈN RING',
    'VIDEO ENCODER', 'BITRATE', 'OBS RESOLUTION (BASE)', 'OBS RESOLUTION (OUTPUT)',
    'COMMON FPS VALUE', 'NOTE'
  ];
  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sheet;
}

function adminListRecordsFromSpreadsheet_(spreadsheet, section, hostGroup) {
  if (section === 'backgrounds' || section === 'titles') {
    const sheetName = section === 'backgrounds' ? 'BG' : 'TITLE';
    const sheet = requireSheet_(spreadsheet, sheetName);
    const lastRow = sheet.getLastRow();
    const firstDataRow = 2;
    if (lastRow < firstDataRow) return [];
    const rows = sheet.getRange(firstDataRow, 1, lastRow - firstDataRow + 1, 8).getDisplayValues();
    return rows.map((row, index) => ({
      rowNumber: index + firstDataRow,
      version: makeRowVersion_(row),
      values: section === 'backgrounds' ? {
        platform: row[0] || '',
        brand: row[1] || '',
        type: row[2] || '',
        link1: row[3] || '',
        note1: row[4] || '',
        link2: row[5] || '',
        note2: row[6] || '',
        sharedNote: row[7] || ''
      } : {
        platform: row[0] || '',
        brand: row[1] || '',
        hostFlag: row[3] || '0',
        timeFlag: row[4] || '0',
        dateFlag: row[5] || '0',
        title: row[6] || ''
      }
    })).filter(record => Object.values(record.values).some(value => value !== ''));
  }

  if (section === 'hosts') {
    const hostConfig = getHostConfig_(spreadsheet, hostGroup);
    const sheet = hostConfig.sheet;
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return [];
    return sheet.getRange(2, hostConfig.nameColumn, lastRow - 1, 2).getDisplayValues()
      .map((row, index) => ({
        rowNumber: index + 2,
        version: makeRowVersion_(row),
        values: { name: row[0] || '', hostCode: row[1] || '' }
      }))
      .filter(record => record.values.name || record.values.hostCode);
  }

  throw new Error('Loại dữ liệu không được hỗ trợ.');
}

function adminBootstrapData(token, division, section, hostGroup, scheduleDate, scheduleMonth, scheduleStartDate, scheduleEndDate, forceRefresh) {
  const requestedSection = section || 'all';
  const requester = requireAdminAccess_(token);
  const readOnlyCpdIdAccess = requester.role === 'adminpng' &&
    String(division || '').trim().toUpperCase() === 'P&G' &&
    requestedSection === 'hosts' && isCpdIdHostGroup_(hostGroup);
  if (!readOnlyCpdIdAccess) requireAdminDivisionAccess_(token, division);
  const includeAll = requestedSection === 'all';
  const includeSchedules = includeAll || requestedSection === 'dashboard' || requestedSection === 'schedules';
  const includeBackgrounds = includeAll || requestedSection === 'backgrounds';
  const includeTitles = includeAll || requestedSection === 'titles';
  const includeEquipment = includeAll || requestedSection === 'equipment';
  const includeEcoHosts = includeAll || includeTitles ||
    (division === 'CPD' && (requestedSection === 'schedules' || requestedSection === 'dashboard')) ||
    (requestedSection === 'hosts' && hostGroup === 'ECO ID');
  const includeBasHosts = includeAll || includeTitles ||
    (requestedSection === 'hosts' && hostGroup !== 'ECO ID');
  const dateKey = scheduleDate ? normalizeScheduleDate_(scheduleDate) : '';
  const monthKey = scheduleMonth ? normalizeScheduleMonth_(scheduleMonth) : '';
  const range = normalizeScheduleRange_(scheduleStartDate, scheduleEndDate, dateKey, monthKey);
  const result = { division: division };
  if (includeSchedules) {
    result.schedules = getScheduleSourcesForDivision_(division, null, dateKey, monthKey, range.start, range.end)
      .reduce((records, source) => records.concat(
        listScheduleRecordsFromSheet_(source, dateKey, monthKey, range.start, range.end, forceRefresh)
      ), []);
  }
  if (includeEquipment) result.equipment = adminListEquipmentRecords_(division);
  if (division === 'P&G') {
    if (includeBackgrounds) result.backgrounds = [];
    if (includeTitles) result.titles = [];
    if (includeEcoHosts) result.hostsEco = [];
    if (includeBasHosts) {
      result.hostsBas = readOnlyCpdIdAccess
        ? adminListRecordsFromSpreadsheet_(getAdminSpreadsheet_('CPD'), 'hosts', 'CPD ID')
        : [];
    }
    return result;
  }
  const needsCpdSpreadsheet = includeBackgrounds || includeTitles || includeEcoHosts || includeBasHosts;
  const spreadsheet = needsCpdSpreadsheet ? getAdminSpreadsheet_(division) : null;
  if (includeBackgrounds) result.backgrounds = adminListRecordsFromSpreadsheet_(spreadsheet, 'backgrounds', '');
  if (includeTitles) result.titles = adminListRecordsFromSpreadsheet_(spreadsheet, 'titles', '');
  if (includeEcoHosts) result.hostsEco = adminListRecordsFromSpreadsheet_(spreadsheet, 'hosts', 'ECO ID');
  if (includeBasHosts) result.hostsBas = adminListRecordsFromSpreadsheet_(spreadsheet, 'hosts', 'CPD ID');
  return result;
}

function listScheduleRecordsFromSheet_(source, scheduleDate, scheduleMonth, scheduleStartDate, scheduleEndDate, forceRefresh) {
  const sheet = source.sheet;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const columnIndexes = getScheduleColumnIndexes_(sheet, source.id);
  const width = Math.max(sheet.getLastColumn(), 20);
  const timeZone = sheet.getParent().getSpreadsheetTimeZone();
  const records = [];
  const appendRecord = function(row, rowOffset, rawDate, normalizedDate) {
    const values = {};
    Object.keys(columnIndexes).forEach(key => {
      values[key] = row[columnIndexes[key]] || '';
    });
    if (normalizedDate) {
      values.date = normalizedDate;
    } else if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      values.date = Utilities.formatDate(rawDate, timeZone, 'yyyy-MM-dd');
    }
    if (Object.keys(values).some(key => values[key] !== '')) {
      records.push({
        rowNumber: rowOffset + 2,
        sourceId: source.id,
        version: getScheduleRowVersion_(source.id, row),
        values: values
      });
    }
  };

  if (!scheduleDate && !scheduleMonth && !scheduleStartDate && !scheduleEndDate) {
    const range = sheet.getRange(2, 1, lastRow - 1, width);
    const displayRows = range.getDisplayValues();
    const rawRows = range.getValues();
    displayRows.forEach((row, index) => appendRecord(row, index, rawRows[index][columnIndexes.date]));
    return records;
  }

  const rangeStart = scheduleStartDate || scheduleDate || (scheduleMonth + '-01');
  const rangeEnd = scheduleEndDate || scheduleDate || (
    scheduleMonth
      ? scheduleMonth + '-' + String(new Date(Number(scheduleMonth.slice(0, 4)), Number(scheduleMonth.slice(5, 7)), 0).getDate()).padStart(2, '0')
      : rangeStart
  );
  const dateKeys = getScheduleDateIndex_(
    source,
    columnIndexes.date,
    lastRow,
    scheduleDate || rangeStart,
    timeZone,
    Boolean(forceRefresh)
  );
  const matchingOffsets = [];
  dateKeys.forEach((recordDate, index) => {
    if (recordDate && recordDate >= rangeStart && recordDate <= rangeEnd) {
      matchingOffsets.push(index);
    }
  });
  if (!matchingOffsets.length) return records;

  let cursor = 0;
  while (cursor < matchingOffsets.length) {
    const firstOffset = matchingOffsets[cursor];
    let lastOffset = firstOffset;
    cursor++;
    while (cursor < matchingOffsets.length && matchingOffsets[cursor] <= lastOffset + 21) {
      lastOffset = matchingOffsets[cursor];
      cursor++;
    }
    const rows = sheet.getRange(2 + firstOffset, 1, lastOffset - firstOffset + 1, width).getDisplayValues();
    rows.forEach((row, index) => {
      const rowOffset = firstOffset + index;
      const recordDate = dateKeys[rowOffset];
      if (recordDate && recordDate >= rangeStart && recordDate <= rangeEnd) {
        appendRecord(row, rowOffset, '', recordDate);
      }
    });
  }
  return records;
}

function getScheduleDateIndex_(source, dateColumnIndex, lastRow, fallbackDate, timeZone, forceRefresh) {
  const rowCount = lastRow - 1;
  const chunkSize = 2500;
  const chunkCount = Math.ceil(rowCount / chunkSize);
  const sheet = source.sheet;
  const sheetKey = sheet.getSheetId ? sheet.getSheetId() : source.id;
  const spreadsheet = sheet.getParent();
  const spreadsheetKey = spreadsheet.getId ? spreadsheet.getId() : source.id;
  const fallbackYear = String(fallbackDate || '').slice(0, 4);
  const keyPrefix = 'schedule-date-index:v1:' + spreadsheetKey + ':' + sheetKey + ':' + lastRow + ':' + fallbackYear + ':';
  const cache = CacheService.getScriptCache();
  const cacheKeys = [];
  for (let index = 0; index < chunkCount; index++) {
    cacheKeys.push(keyPrefix + index);
  }

  if (!forceRefresh) {
    const cachedChunks = {};
    try {
      for (let start = 0; start < cacheKeys.length; start += 100) {
        Object.assign(cachedChunks, cache.getAll(cacheKeys.slice(start, start + 100)) || {});
      }
    } catch (error) {
      console.warn('Unable to read schedule date index cache; rebuilding it.', error && error.message ? error.message : error);
    }
    if (cacheKeys.every(key => typeof cachedChunks[key] === 'string')) {
      const cachedDates = [];
      let validCache = true;
      try {
        cacheKeys.forEach((key, index) => {
          const chunk = JSON.parse(cachedChunks[key]);
          const expectedLength = Math.min(chunkSize, rowCount - index * chunkSize);
          if (!Array.isArray(chunk) || chunk.length !== expectedLength ||
            chunk.some(date => typeof date !== 'string')) {
            validCache = false;
            return;
          }
          cachedDates.push.apply(cachedDates, chunk);
        });
      } catch (error) {
        console.warn('Invalid schedule date index cache; rebuilding it.', error && error.message ? error.message : error);
        validCache = false;
      }
      if (validCache) return cachedDates;
      console.warn('Invalid schedule date index cache shape; rebuilding it.');
    }
  }

  const dateValues = sheet.getRange(2, dateColumnIndex + 1, rowCount, 1).getValues();
  const dateKeys = dateValues.map(row =>
    scheduleRecordDateKey_(row[0], row[0], fallbackDate, timeZone)
  );
  for (let start = 0; start < chunkCount; start += 100) {
    const cacheBatch = {};
    for (let index = start; index < Math.min(start + 100, chunkCount); index++) {
      cacheBatch[cacheKeys[index]] = JSON.stringify(dateKeys.slice(index * chunkSize, (index + 1) * chunkSize));
    }
    try {
      cache.putAll(cacheBatch, 21600);
    } catch (error) {
      console.warn('Unable to store schedule date index cache; schedule data will still be returned.', error && error.message ? error.message : error);
    }
  }
  return dateKeys;
}

function normalizeScheduleRange_(scheduleStartDate, scheduleEndDate, scheduleDate, scheduleMonth) {
  if (scheduleStartDate || scheduleEndDate) {
    if (!scheduleStartDate || !scheduleEndDate) {
      throw new Error('Phải truyền đủ ngày bắt đầu và ngày kết thúc của lịch.');
    }
    const start = normalizeScheduleDate_(scheduleStartDate);
    const end = normalizeScheduleDate_(scheduleEndDate);
    if (start > end) throw new Error('Khoảng ngày lịch không hợp lệ.');
    return { start: start, end: end };
  }
  if (scheduleDate) return { start: scheduleDate, end: scheduleDate };
  if (scheduleMonth) {
    const start = scheduleMonth + '-01';
    const lastDay = new Date(Number(scheduleMonth.slice(0, 4)), Number(scheduleMonth.slice(5, 7)), 0).getDate();
    return { start: start, end: scheduleMonth + '-' + String(lastDay).padStart(2, '0') };
  }
  return { start: '', end: '' };
}

function normalizeScheduleMonth_(value) {
  const match = String(value || '').trim().match(/^(\d{4})-(\d{2})$/);
  const month = match ? Number(match[2]) : 0;
  if (!match || month < 1 || month > 12) {
    throw new Error('Tháng lịch không hợp lệ. Dùng định dạng YYYY-MM.');
  }
  return match[1] + '-' + match[2];
}

function normalizeScheduleDate_(value) {
  const match = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error('Ngày lịch không hợp lệ. Dùng định dạng YYYY-MM-DD.');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    throw new Error('Ngày lịch không hợp lệ. Dùng định dạng YYYY-MM-DD.');
  }
  return match[1] + '-' + match[2] + '-' + match[3];
}

function scheduleRecordDateKey_(displayValue, rawValue, fallbackDate, timeZone) {
  if (rawValue instanceof Date && !isNaN(rawValue.getTime())) {
    return Utilities.formatDate(rawValue, timeZone, 'yyyy-MM-dd');
  }

  const text = String(displayValue || rawValue || '').trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const localized = text.match(/^(\d{1,2})[/. -](\d{1,2})(?:[/. -](\d{2,4}))?/);
  let year;
  let month;
  let day;
  if (iso) {
    year = Number(iso[1]);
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
    year = localized[3]
      ? Number(localized[3].length === 2 ? '20' + localized[3] : localized[3])
      : Number(fallbackDate.slice(0, 4));
  } else {
    return '';
  }

  const parsed = new Date(year, month - 1, day);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    return '';
  }
  return year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

function adminSaveRecord(token, section, hostGroup, record, division) {
  const requester = requireAdminDivisionAccess_(token, division);
  if (!record || typeof record !== 'object' || !record.values || typeof record.values !== 'object') {
    throw new Error('Dữ liệu gửi lên không hợp lệ.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (section === 'schedules') {
      saveScheduleRecord_(record, division);
    } else if (section === 'backgrounds') {
      const spreadsheet = getAdminSpreadsheet_(division);
      saveBackgroundRecord_(spreadsheet, record);
    } else if (section === 'titles') {
      const spreadsheet = getAdminSpreadsheet_(division);
      saveTitleRecord_(spreadsheet, record);
    } else if (section === 'hosts') {
      const operation = Number(record.rowNumber) >= 2 ? 'edit' : 'create';
      requireHostRecordMutationAccess_(requester, hostGroup, operation);
      const spreadsheet = getAdminSpreadsheet_(division);
      saveHostRecord_(spreadsheet, hostGroup, record);
    } else if (section === 'equipment') {
      if (hostGroup === 'THONG_SO') saveEquipmentSettingsRecord_(division, record);
      else saveEquipmentRecord_(division, record);
    } else {
      throw new Error('Loại dữ liệu không được hỗ trợ.');
    }
    writeAuditLog_('record-save', division, section, record.rowNumber || '', section + ' record updated', requester.username);
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function adminSaveScheduleRecords(token, records, division) {
  const requester = requireAdminDivisionAccess_(token, division);
  if (!Array.isArray(records) || !records.length) {
    throw new Error('Không có lịch nào cần upload.');
  }
  if (records.length > 500) {
    throw new Error('Mỗi lượt chỉ upload tối đa 500 phiên lịch.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sources = getScheduleSourcesForDivision_(division);
    const sourceById = Object.create(null);
    sources.forEach(function(source) { sourceById[source.id] = source.sheet; });
    const hostDirectoryCache = Object.create(null);
    const seen = Object.create(null);
    const updates = records.map(function(record) {
      if (!record || typeof record !== 'object') {
        throw new Error('Một bản ghi lịch trong lượt upload không hợp lệ.');
      }
      const sourceId = record.sourceId || 'mega';
      const rowNumber = Number(record.rowNumber);
      const key = sourceId + ':' + rowNumber;
      if (seen[key]) throw new Error('Lượt upload có bản ghi lịch bị lặp.');
      seen[key] = true;
      return prepareScheduleRecordUpdate_(record, division, sourceById, hostDirectoryCache);
    });
    const results = updates.map(function(update) {
      try {
        writeScheduleRowCells_(update.sheet, update.rowNumber, update.columns, update.values);
        return { sourceId: update.sourceId, rowNumber: update.rowNumber, success: true };
      } catch (error) {
        return {
          sourceId: update.sourceId,
          rowNumber: update.rowNumber,
          success: false,
          error: error && error.message ? error.message : String(error)
        };
      }
    });
    const successCount = results.filter(function(result) { return result.success; }).length;
    writeAuditLog_(
      'schedule-batch-upload',
      division,
      'schedules',
      successCount,
      'Uploaded ' + successCount + ' of ' + updates.length + ' schedule records',
      requester.username
    );
    return { success: successCount === updates.length, count: successCount, results: results };
  } finally {
    lock.releaseLock();
  }
}

function adminSaveDataBatch(token, mutations, division) {
  requireAdminDivisionAccess_(token, division);
  if (!Array.isArray(mutations) || !mutations.length) {
    throw new Error('Không có thay đổi nào cần upload.');
  }
  if (mutations.length > 500) {
    throw new Error('Mỗi lượt chỉ upload tối đa 500 thay đổi.');
  }
  const results = new Array(mutations.length);
  const scheduleIndexes = [];
  const scheduleRecords = [];
  mutations.forEach(function(mutation, index) {
    if (!mutation || typeof mutation !== 'object') {
      results[index] = {
        key: '',
        success: false,
        error: 'Một thay đổi trong lượt upload không hợp lệ.'
      };
      return;
    }
    if (['schedules', 'backgrounds', 'titles', 'hosts', 'equipment'].indexOf(mutation.section) === -1) {
      results[index] = {
        key: mutation.key || '',
        success: false,
        error: 'Loại dữ liệu không được hỗ trợ.'
      };
      return;
    }
    if (['save', 'create', 'delete'].indexOf(mutation.operation) === -1 ||
      (mutation.section === 'schedules' && mutation.operation !== 'save')) {
      results[index] = {
        key: mutation.key || '',
        success: false,
        error: 'Thao tác upload không hợp lệ.'
      };
      return;
    }
    if (mutation.section === 'schedules') {
      scheduleIndexes.push(index);
      scheduleRecords.push(mutation.record);
    }
  });
  if (scheduleRecords.length) {
    try {
      const scheduleResult = adminSaveScheduleRecords(token, scheduleRecords, division);
      scheduleIndexes.forEach(function(index, scheduleIndex) {
        const outcome = scheduleResult.results[scheduleIndex];
        results[index] = {
          key: mutations[index].key,
          success: outcome.success,
          error: outcome.error
        };
      });
    } catch (error) {
      scheduleIndexes.forEach(function(index) {
        results[index] = {
          key: mutations[index].key,
          success: false,
          error: error && error.message ? error.message : String(error)
        };
      });
    }
  }
  mutations.forEach(function(mutation, index) {
    if (results[index]) return;
    if (!mutation || typeof mutation !== 'object') return;
    try {
      if (mutation.operation === 'delete') {
        if (!mutation.record || typeof mutation.record !== 'object') {
          throw new Error('Bản ghi cần xóa không hợp lệ.');
        }
        adminDeleteRecord(
          token,
          mutation.section,
          mutation.hostGroup,
          mutation.record.rowNumber,
          mutation.record.version,
          division
        );
      } else if (mutation.operation === 'save' || mutation.operation === 'create') {
        adminSaveRecord(
          token,
          mutation.section,
          mutation.hostGroup,
          mutation.record,
          division
        );
      } else {
        throw new Error('Thao tác upload không hợp lệ.');
      }
      results[index] = { key: mutation.key, success: true };
    } catch (error) {
      results[index] = {
        key: mutation.key,
        success: false,
        error: error && error.message ? error.message : String(error)
      };
    }
  });
  return { results: results };
}

function adminListLibrary(token) {
  const requester = requireAdminAccess_(token);
  const sheet = getOrCreateLibrarySheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const columns = getLibraryColumns_(sheet);
  const rows = sheet.getRange(2, 1, lastRow - 1, columns.width).getDisplayValues();
  return rows.map(function(row, index) {
    const rowNumber = index + 2;
    const division = normalizeLibraryDivision_(row[columns.division - 1]);
    if (!division) return null;
    if (requester.role !== 'superadmin' &&
      ((requester.role === 'admincpd' && division !== 'CPD') ||
       (requester.role === 'adminpng' && division !== 'P&G'))) return null;
    return {
      id: columns.id ? String(row[columns.id - 1] || '') : 'LIB-' + rowNumber,
      rowNumber: rowNumber,
      version: makeRowVersion_(row),
      name: String(row[columns.name - 1] || ''),
      division: division,
      description: String(row[columns.description - 1] || ''),
      updated: String(row[columns.updated - 1] || ''),
      url: String(row[columns.url - 1] || '')
    };
  }).filter(Boolean);
}

function adminSaveLibrary(token, item) {
  const requester = requireAdminAccess_(token);
  if (!item || typeof item !== 'object') throw new Error('Thông tin thư viện không hợp lệ.');
  const name = cleanText_(item.name, 'Tên sheet').trim();
  if (!name) throw new Error('Tên sheet không được để trống.');
  if (name.length > 200) throw new Error('Tên sheet không được vượt quá 200 ký tự.');
  const division = normalizeLibraryDivision_(item.division);
  if (!division) throw new Error('Division thư viện không hợp lệ.');
  requireLibraryManagementAccess_(requester, division);
  const description = cleanText_(item.description, 'Mô tả').slice(0, 500);
  const url = cleanText_(item.url, 'Liên kết').slice(0, 2000);
  if (url && url.charAt(0) !== 'h') throw new Error('Liên kết thư viện phải là URL hợp lệ.');

  const sheet = getOrCreateLibrarySheet_();
  const columns = getLibraryColumns_(sheet);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    let rowNumber = Number(item.rowNumber);
    const now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy');
    if (item.rowNumber === undefined || item.rowNumber === null || item.rowNumber === '') {
      rowNumber = appendRowNumber_(sheet, 2);
      const values = new Array(columns.width).fill('');
      if (columns.id) values[columns.id - 1] = 'LIB-' + Utilities.getUuid();
      values[columns.division - 1] = division;
      values[columns.name - 1] = name;
      values[columns.description - 1] = description;
      values[columns.updated - 1] = now;
      values[columns.url - 1] = url;
      if (columns.status) values[columns.status - 1] = 'active';
      sheet.getRange(rowNumber, 1, 1, columns.width).setValues([values]);
      writeAuditLog_('library-create', division, 'LIBRARY', rowNumber, name, requester.username);
    } else {
      if (!Number.isInteger(rowNumber) || rowNumber < 2 || rowNumber > sheet.getLastRow()) {
        throw new Error('Sheet thư viện không còn tồn tại.');
      }
      const currentRow = sheet.getRange(rowNumber, 1, 1, columns.width).getDisplayValues()[0];
      if (!item.version || makeRowVersion_(currentRow) !== item.version) {
        throw new Error('Mục thư viện đã thay đổi. Hãy tải lại rồi thử lại.');
      }
      requireLibraryManagementAccess_(requester, normalizeLibraryDivision_(currentRow[columns.division - 1]));
      currentRow[columns.division - 1] = division;
      currentRow[columns.name - 1] = name;
      currentRow[columns.description - 1] = description;
      currentRow[columns.updated - 1] = now;
      currentRow[columns.url - 1] = url;
      if (columns.status) currentRow[columns.status - 1] = 'active';
      sheet.getRange(rowNumber, 1, 1, columns.width).setValues([currentRow]);
      writeAuditLog_('library-update', division, 'LIBRARY', rowNumber, name, requester.username);
    }
  } finally {
    lock.releaseLock();
  }
}

function adminDeleteLibrary(token, item) {
  const requester = requireAdminAccess_(token);
  if (!item || typeof item !== 'object') throw new Error('Mục thư viện không hợp lệ.');
  const rowNumber = Number(item.rowNumber);
  if (!Number.isInteger(rowNumber) || rowNumber < 2) throw new Error('Dòng thư viện không hợp lệ.');
  const sheet = getOrCreateLibrarySheet_();
  const columns = getLibraryColumns_(sheet);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (rowNumber > sheet.getLastRow()) throw new Error('Mục thư viện không còn tồn tại.');
    const currentRow = sheet.getRange(rowNumber, 1, 1, columns.width).getDisplayValues()[0];
    if (!item.version || makeRowVersion_(currentRow) !== item.version) {
      throw new Error('Mục thư viện đã thay đổi. Hãy tải lại rồi thử lại.');
    }
    const name = String(currentRow[columns.name - 1] || '');
    const division = normalizeLibraryDivision_(currentRow[columns.division - 1]) || 'CPD';
    requireLibraryManagementAccess_(requester, division);
    sheet.deleteRow(rowNumber);
    writeAuditLog_('library-delete', division, 'LIBRARY', rowNumber, name, requester.username);
  } finally {
    lock.releaseLock();
  }
}

function getOrCreateLibrarySheet_() {
  const spreadsheet = SpreadsheetApp.openById(ADMIN_ACCOUNT_DIRECTORY_SPREADSHEET_ID);
  let sheet = spreadsheet.getSheetByName('LIBRARY');
  if (!sheet) {
    sheet = spreadsheet.insertSheet('LIBRARY');
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, 5).setValues([[
      'Division', 'Name', 'Description', 'Updated', 'URL'
    ]]);
  }
  return sheet;
}

function getLibraryColumns_(sheet) {
  const width = Math.max(sheet.getLastColumn(), 5);
  const headers = sheet.getRange(1, 1, 1, width).getDisplayValues()[0]
    .map(value => String(value || '').trim().toUpperCase());
  const findColumn = function(names) {
    const index = headers.findIndex(header => names.indexOf(header) !== -1);
    return index < 0 ? 0 : index + 1;
  };
  const columns = {
    width: width,
    id: findColumn(['ID']),
    division: findColumn(['DIVISION']),
    name: findColumn(['NAME', 'TÊN']),
    description: findColumn(['DESCRIPTION', 'MÔ TẢ']),
    updated: findColumn(['UPDATED', 'CẬP NHẬT']),
    url: findColumn(['URL', 'LINK', 'LIÊN KẾT']),
    status: findColumn(['STATUS', 'ACTIVE'])
  };
  if (!columns.division || !columns.name || !columns.description ||
    !columns.updated || !columns.url) {
    throw new Error('Header sheet LIBRARY cần có Division, Name, Description, Updated và URL.');
  }
  return columns;
}

function normalizeLibraryDivision_(value) {
  const division = String(value || '').trim().toUpperCase();
  return division === 'CPD' || division === 'P&G' ? division : '';
}

function requireLibraryManagementAccess_(requester, division) {
  const normalizedDivision = normalizeLibraryDivision_(division);
  if (requester.role === 'superadmin') return;
  if (requester.role === 'admincpd' && normalizedDivision === 'CPD') return;
  if (requester.role === 'adminpng' && normalizedDivision === 'P&G') return;
  throw new Error('Chỉ PIC của division hoặc Superadmin được quản lý tài liệu thư viện đó.');
}

function requireHostRecordMutationAccess_(requester, hostGroup, operation) {
  if (!isCpdIdHostGroup_(hostGroup)) return;
  if (requester.role === 'superadmin') return;
  if (requester.role === 'admincpd' && operation === 'edit') return;
  if (requester.role === 'admincpd') {
    throw new Error('PIC CPD chỉ được chỉnh sửa CPD ID; chỉ Superadmin được thêm hoặc xóa.');
  }
  if (operation === 'edit') {
    throw new Error('Chỉ PIC CPD hoặc Superadmin được chỉnh sửa CPD ID.');
  }
  throw new Error('Bạn chỉ có quyền xem CPD ID.');
}

function isCpdIdHostGroup_(hostGroup) {
  const normalizedGroup = String(hostGroup || '').trim().toUpperCase();
  return normalizedGroup === 'CPD ID' || normalizedGroup === 'BAS';
}

function adminDeleteRecord(token, section, hostGroup, rowNumber, version, division) {
  const requester = requireAdminDivisionAccess_(token, division);
  if (section === 'hosts') requireHostRecordMutationAccess_(requester, hostGroup, 'delete');
  if (section === 'schedules') {
    throw new Error('Không được xóa lịch đã import từ brand.');
  }
  if (section === 'backgrounds') {
    throw new Error('Background được tạo theo brand và không thể xóa riêng.');
  }
  if (section === 'titles') {
    throw new Error('Không được xóa title đã được cấu hình.');
  }
  const row = Number(rowNumber);
  const firstDataRow = 2;
  if (!Number.isInteger(row) || row < firstDataRow) {
    throw new Error('Dòng dữ liệu cần xóa không hợp lệ.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const spreadsheet = section === 'equipment'
      ? SpreadsheetApp.openById(ADMIN_ACCOUNT_DIRECTORY_SPREADSHEET_ID)
      : getAdminSpreadsheet_(division);
    const sheet = section === 'equipment'
      ? (hostGroup === 'THONG_SO' ? getEquipmentSettingsSheet_() : getEquipmentSheet_())
      : getSectionSheet_(spreadsheet, section, hostGroup, division);
    const hostConfig = section === 'hosts' ? getHostConfig_(spreadsheet, hostGroup) : null;
    const width = section === 'hosts' ? 2 : section === 'equipment'
      ? (hostGroup === 'THONG_SO' ? 36 : 26)
      : 20;
    const startColumn = hostConfig ? hostConfig.nameColumn : 1;
    verifyCurrentRow_(sheet, row, startColumn, width, version);
    if (section === 'equipment' &&
      normalizeEquipmentDivision_(sheet.getRange(row, 1).getDisplayValue()) !==
        normalizeEquipmentDivision_(division)) {
      throw new Error('Thiết bị không thuộc division đang làm việc.');
    }
    sheet.getRange(row, startColumn, 1, width).clearContent();
    writeAuditLog_('record-delete', division, section, row, section + ' record deleted', requester.username);
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function saveScheduleRecord_(record, division) {
  const update = prepareScheduleRecordUpdate_(record, division);
  writeScheduleRowCells_(update.sheet, update.rowNumber, update.columns, update.values);
}

function prepareScheduleRecordUpdate_(record, division, sourceById, hostDirectoryCache) {
  if (!record || typeof record !== 'object' || !record.values || typeof record.values !== 'object') {
    throw new Error('Dữ liệu gửi lên không hợp lệ.');
  }
  const sourceId = record.sourceId || 'mega';
  if (sourceId === 'web-data') {
    throw new Error('Nguồn lịch đã thay đổi. Hãy tải lại danh sách trước khi chỉnh sửa.');
  }
  const sheet = sourceById
    ? sourceById[sourceId]
    : getScheduleSheetBySource_(sourceId, division);
  if (!sheet) throw new Error('Nguồn lịch không hợp lệ hoặc không thuộc division đang làm việc.');
  const isCpdMonthlySource = isCpdMonthlyScheduleSource_(sourceId);
  const columnIndexes = getScheduleColumnIndexes_(sheet, sourceId);
  const width = Math.max(sheet.getLastColumn(), 20);
  const values = record.values;
  const editableFields = ['host', 'douHost', 'hostEco', 'room', 'status', 'isKeep'];
  if (record.rowNumber === undefined || record.rowNumber === null || record.rowNumber === '') {
    throw new Error('Không được tạo lịch thủ công; lịch được import từ brand.');
  }
  const listedRowNumber = Number(record.rowNumber);
  if (!Number.isInteger(listedRowNumber) || listedRowNumber < 2) {
    throw new Error('Bản ghi lịch không còn tồn tại. Hãy tải lại danh sách.');
  }
  const rowNumber = listedRowNumber;
  if (rowNumber > sheet.getLastRow()) {
    throw new Error('Bản ghi lịch không còn tồn tại. Hãy tải lại danh sách.');
  }
  const currentRow = sheet.getRange(rowNumber, 1, 1, width).getDisplayValues()[0];
  if (!record.version || getScheduleRowVersion_(sourceId, currentRow) !== record.version) {
    throw new Error('Lịch đã thay đổi ở nơi khác. Hãy tải lại rồi thử lại.');
  }
  const currentValues = {};
  Object.keys(columnIndexes).forEach(key => {
    currentValues[key] = currentRow[columnIndexes[key]] || '';
  });
  const rawDate = sheet.getRange(rowNumber, columnIndexes.date + 1).getValue();
  const scheduleTimeZone = sheet.getParent().getSpreadsheetTimeZone();
  currentValues.date = scheduleRecordDateKey_(
    currentRow[columnIndexes.date],
    rawDate,
    values.date,
    scheduleTimeZone
  ) || currentValues.date;
  validateRecordUpdate_(
    values,
    currentValues,
    editableFields,
    ['platform', 'brand', 'date', 'type', 'startTime', 'endTime', 'pic', 'kolLive', 'day', 'hour',
      'sourceHost', 'sourceEco', 'sourceDuoOp']
  );
  if (isCpdMonthlySource) {
    validateCpdMonthlyScheduleUpdate_(values, currentValues, sheet.getParent(), hostDirectoryCache);
  }

  const fieldsToWrite = editableFields.filter(key => Object.prototype.hasOwnProperty.call(values, key));
  const columns = fieldsToWrite.map(key => columnIndexes[key] + 1);
  if (isCpdMonthlySource && columns.some(column => column < 15 || column > 20)) {
    throw new Error('Lịch CPD chỉ được cập nhật trong phạm vi cột O:T.');
  }
  const updatedValues = fieldsToWrite.map(key => cleanText_(values[key], key));
  return { sourceId: sourceId, sheet: sheet, rowNumber: rowNumber, columns: columns, values: updatedValues };
}

function validateCpdMonthlyScheduleUpdate_(values, currentValues, spreadsheet, hostDirectoryCache) {
  const duoHost = String(values.douHost || '').trim().toUpperCase();
  if (duoHost !== '' && duoHost !== 'X') {
    throw new Error('DUO HOST chỉ nhận giá trị X hoặc để trống.');
  }
  const status = String(values.status || '').trim().toLowerCase();
  if (status !== '' && status !== 'cancel') {
    throw new Error('STATUS chỉ nhận cancel hoặc để trống.');
  }
  const isKeep = String(values.isKeep || '').trim();
  if (isKeep !== '' && isKeep !== '0' && isKeep !== '1') {
    throw new Error('KEEP chỉ nhận 0 hoặc 1.');
  }

  const pic = String(currentValues.pic || '').trim().toUpperCase();
  const hostKey = pic === 'ECO' ? 'hostEco' : 'host';
  const hostValue = cleanText_(values[hostKey], hostKey);
  const currentHostValue = String(currentValues[hostKey] || '');
  if (pic === 'ECO' &&
    String(values.host || '') !== String(currentValues.host || '')) {
    throw new Error('Với PIC ECO, tên host cần cập nhật ở cột HOST ECO.');
  }
  if (pic !== 'ECO' &&
    String(values.hostEco || '') !== String(currentValues.hostEco || '')) {
    throw new Error('Cột HOST ECO chỉ được cập nhật khi PIC là ECO.');
  }
  const hostChanged = hostValue !== currentHostValue;
  const sourceDuoOpTokens = String(currentValues.sourceDuoOp || '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
  const canBASSelectHost = ['DUO', 'F3', 'F4'].some(function(token) {
    return sourceDuoOpTokens.indexOf(token) !== -1;
  });
  if (pic === 'BAS' && duoHost === 'X' && sourceDuoOpTokens.indexOf('DUO') === -1) {
    throw new Error('PIC BAS chỉ được bật DUO HOST khi DUO/OP có DUO.');
  }
  if (pic === 'BAS' && hostChanged && !canBASSelectHost) {
    throw new Error('PIC BAS chỉ được chọn HOST khi DUO/OP có DUO, F3 hoặc F4.');
  }
  const hostParts = hostValue ? hostValue.split('|').map(function(value) { return value.trim(); }) : [];
  if (hostParts.some(function(value) { return !value; })) {
    throw new Error('Mỗi host trong cột HOST phải được chọn riêng, phân cách bằng dấu |.');
  }
  if (hostParts.length > 2) {
    throw new Error('DUO HOST cho phép tối đa hai host.');
  }
  if (duoHost === 'X' && hostParts.length === 2 &&
    hostParts[0].toLocaleLowerCase() === hostParts[1].toLocaleLowerCase()) {
    throw new Error('DUO HOST cần chọn hai host khác nhau.');
  }
  if (duoHost !== 'X' && hostParts.length > 1) {
    throw new Error('Muốn chọn hai host, hãy bật DUO HOST.');
  }

  if (hostChanged && hostParts.length) {
    if (pic === 'ECO') {
      const hostNames = getScheduleHostNames_(spreadsheet, 'ECO ID', hostDirectoryCache);
      if (hostParts.some(function(name) { return hostNames.indexOf(name) === -1; })) {
        throw new Error('HOST ECO phải có trong danh sách ECO ID.');
      }
    } else {
      const hostCodes = getScheduleHostCodes_(spreadsheet, 'ECO ID', hostDirectoryCache);
      if (hostParts.some(function(code) { return hostCodes.indexOf(code) === -1; })) {
        throw new Error('HOST chỉ được chọn mã host trong tab ECO ID.');
      }
    }
  }

  const allowedRooms = [
    'CPD LED', 'BAU PREMIUM', 'LED 70', 'LED 70BVC',
    'LED 130BVC', 'BAU', 'LED 110 T1', 'LED 50 T1'
  ];
  const room = String(values.room || '').trim();
  if (room && allowedRooms.indexOf(room) === -1 && room !== String(currentValues.room || '').trim()) {
    throw new Error('Phòng live không nằm trong danh sách lựa chọn được phép.');
  }
}

function getScheduleHostNames_(spreadsheet, hostGroup, cache) {
  const cacheKey = hostGroup + ':names';
  if (cache && Object.prototype.hasOwnProperty.call(cache, cacheKey)) return cache[cacheKey];
  const hostConfig = getHostConfig_(spreadsheet, hostGroup);
  const lastRow = hostConfig.sheet.getLastRow();
  if (lastRow < 2) return [];
  const names = hostConfig.sheet.getRange(2, hostConfig.nameColumn, lastRow - 1, 1)
    .getDisplayValues()
    .map(function(row) { return String(row[0] || '').trim(); })
    .filter(Boolean);
  if (cache) cache[cacheKey] = names;
  return names;
}

function getScheduleHostCodes_(spreadsheet, hostGroup, cache) {
  const cacheKey = hostGroup + ':codes';
  if (cache && Object.prototype.hasOwnProperty.call(cache, cacheKey)) return cache[cacheKey];
  const hostConfig = getHostConfig_(spreadsheet, hostGroup);
  const lastRow = hostConfig.sheet.getLastRow();
  if (lastRow < 2) return [];
  const codes = hostConfig.sheet.getRange(2, hostConfig.hostCodeColumn, lastRow - 1, 1)
    .getDisplayValues()
    .map(function(row) { return String(row[0] || '').trim(); })
    .filter(Boolean);
  if (cache) cache[cacheKey] = codes;
  return codes;
}

function getScheduleRowVersion_(sourceId, row) {
  return makeRowVersion_([sourceId, row]);
}

function getScheduleColumnIndexes_(sheet, sourceId) {
  if (isCpdMonthlyScheduleSource_(sourceId)) {
    return {
      platform: 0,
      brand: 1,
      date: 2,
      type: 3,
      day: 4,
      hour: 5,
      startTime: 6,
      endTime: 7,
      pic: 8,
      sourceHost: 9,
      sourceEco: 10,
      sourceDuoOp: 11,
      kolLive: 12,
      host: 14,
      douHost: 15,
      hostEco: 16,
      room: 17,
      status: 18,
      isKeep: 19
    };
  }
  const aliases = {
    platform: ['platform', 'sàn', 'sàn live', 'nền tảng'],
    brand: ['brand', 'tên brand', 'thương hiệu'],
    date: ['date', 'ngày', 'ngày live', 'ngày phát sóng', 'ngày chạy live'],
    type: ['type', 'loại lịch', 'loại', 'nguồn', 'source'],
    startTime: ['start time', 'starttime', 'time start', 'start', 'from', 'giờ bắt đầu', 'bắt đầu', 'giờ live'],
    endTime: ['end time', 'endtime', 'time end', 'end', 'to', 'giờ kết thúc', 'kết thúc'],
    pic: ['pic', 'người phụ trách', 'người quản lý', 'phụ trách'],
    host: ['host', 'mã host'],
    hostEco: ['host eco', 'hosteco', 'eco host', 'eco'],
    douHost: ['douhost', 'đa host', 'host phụ', 'duo op'],
    room: ['room', 'phòng', 'phòng live'],
    status: ['status', 'trạng thái'],
    isKeep: ['iskeep', 'is keep', 'keep'],
    kolLive: ['kol live', 'kol', 'người live'],
    day: ['day', 'ngày trong tuần'],
    hour: ['hour', 'giờ']
  };
  const indexes = Object.assign({}, ADMIN_SCHEDULE_COLUMNS);
  const lastColumn = sheet.getLastColumn();
  if (!lastColumn) return indexes;
  const headers = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0]
    .map(function(value) {
      return String(value || '').normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/gi, 'd')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    });
  Object.keys(aliases).forEach(function(key) {
    const matches = aliases[key].map(function(alias) {
      return alias.normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/gi, 'd')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    });
    const headerIndex = headers.findIndex(function(header) {
      return matches.indexOf(header) >= 0;
    });
    if (headerIndex >= 0) indexes[key] = headerIndex;
  });
  return indexes;
}

function saveBackgroundRecord_(spreadsheet, record) {
  if (record.rowNumber === undefined || record.rowNumber === null || record.rowNumber === '') {
    throw new Error('Background phải được tạo trong luồng khởi tạo brand, không thể thêm riêng.');
  }
  const sheet = requireSheet_(spreadsheet, 'BG');
  const values = record.values;
  const editableFields = ['type', 'link1', 'note1', 'link2', 'note2', 'sharedNote'];
  const rowNumber = getTargetRow_(sheet, record, 8);
  const row = sheet.getRange(rowNumber, 1, 1, 8).getDisplayValues()[0];
  const currentValues = {
    platform: row[0] || '',
    brand: row[1] || '',
    type: row[2] || '',
    link1: row[3] || '',
    note1: row[4] || '',
    link2: row[5] || '',
    note2: row[6] || '',
    sharedNote: row[7] || ''
  };
  validateRecordUpdate_(values, currentValues, editableFields, ['platform', 'brand']);
  const columns = {
    type: 3,
    link1: 4,
    note1: 5,
    link2: 6,
    note2: 7,
    sharedNote: 8
  };
  const fieldsToWrite = editableFields.filter(key => Object.prototype.hasOwnProperty.call(values, key));
  writeRowCells_(sheet, rowNumber, fieldsToWrite.map(key => columns[key]),
    fieldsToWrite.map(key => cleanText_(values[key], key)));
}

function saveTitleRecord_(spreadsheet, record) {
  if (record.rowNumber === undefined || record.rowNumber === null || record.rowNumber === '') {
    throw new Error('Không được tạo title mới; chỉ có thể chỉnh sửa title đã có.');
  }
  const sheet = requireSheet_(spreadsheet, 'TITLE');
  const values = record.values;
  validateRequired_(values, ['platform', 'brand', 'title', 'hostFlag', 'timeFlag', 'dateFlag']);
  ['hostFlag', 'timeFlag', 'dateFlag'].forEach(key => {
    if (!['0', '1'].includes(String(values[key]))) {
      throw new Error('Các tùy chọn tiền tố chỉ nhận giá trị 0 hoặc 1.');
    }
  });
  const rowNumber = getTargetRow_(sheet, record, 8, 1, 2);
  const row = sheet.getRange(rowNumber, 1, 1, 8).getDisplayValues()[0];
  const currentValues = {
    platform: row[0] || '',
    brand: row[1] || '',
    hostFlag: row[3] || '0',
    timeFlag: row[4] || '0',
    dateFlag: row[5] || '0',
    title: row[6] || ''
  };
  const updatedValues = {
    hostFlag: Object.prototype.hasOwnProperty.call(values, 'hostFlag') ? String(values.hostFlag) : currentValues.hostFlag,
    timeFlag: Object.prototype.hasOwnProperty.call(values, 'timeFlag') ? String(values.timeFlag) : currentValues.timeFlag,
    dateFlag: Object.prototype.hasOwnProperty.call(values, 'dateFlag') ? String(values.dateFlag) : currentValues.dateFlag,
    title: Object.prototype.hasOwnProperty.call(values, 'title') ? cleanText_(values.title, 'title') : currentValues.title
  };
  validateTitleRules_(spreadsheet, currentValues.platform, updatedValues);
  const editableFields = ['hostFlag', 'timeFlag', 'dateFlag', 'title'];
  validateRecordUpdate_(values, currentValues, editableFields, ['platform', 'brand']);
  const columns = { hostFlag: 4, timeFlag: 5, dateFlag: 6, title: 7 };
  const fieldsToWrite = editableFields.filter(key => Object.prototype.hasOwnProperty.call(values, key));
  writeRowCells_(sheet, rowNumber, fieldsToWrite.map(key => columns[key]),
    fieldsToWrite.map(key => key.endsWith('Flag') ? String(values[key]) : cleanText_(values[key], key)));
}

function validateTitleRules_(spreadsheet, platform, values) {
  const normalizedPlatform = String(platform || '').trim().toLowerCase();
  if (normalizedPlatform.indexOf('tiktok') >= 0 || normalizedPlatform === 'tts') {
    const lengths = [];
    if (values.hostFlag === '1') lengths.push(getMaxHostCodeLength_(spreadsheet));
    if (values.timeFlag === '1') lengths.push(2);
    if (values.dateFlag === '1') lengths.push(5);
    lengths.push(Array.from(String(values.title || '')).length);
    const composedLength = lengths.reduce(function(total, length) { return total + length; }, Math.max(0, lengths.length - 1));
    if (composedLength > 32) {
      throw new Error('Title TTS sau khi ghép vượt giới hạn 32 ký tự (đã tính mã host dài nhất).');
    }
  }
  if (normalizedPlatform.indexOf('shopee') >= 0 || normalizedPlatform === 'shp') {
    const normalizedTitle = ' ' + normalizeTitleForPolicy_(values.title) + ' ';
    const blockedTerm = SHOPEE_TITLE_BLOCKED_TERMS.find(function(term) {
      const normalizedTerm = normalizeTitleForPolicy_(term);
      return normalizedTerm === 'ck'
        ? /(^|\s)ck(\s|$)/.test(normalizedTitle)
        : normalizedTitle.indexOf(' ' + normalizedTerm + ' ') >= 0;
    });
    if (blockedTerm) {
      throw new Error('Title Shopee có cụm từ cần tránh: "' + blockedTerm + '".');
    }
  }
}

function getMaxHostCodeLength_(spreadsheet) {
  const sheetColumns = [
    { name: 'ECO ID', column: 4 },
    { name: 'CPD ID', column: 3 }
  ];
  let maxLength = 0;
  sheetColumns.forEach(function(config) {
    const sheet = spreadsheet.getSheetByName(config.name);
    if (!sheet || sheet.getLastRow() < 2) return;
    const codes = sheet.getRange(2, config.column, sheet.getLastRow() - 1, 1).getDisplayValues();
    codes.forEach(function(row) {
      maxLength = Math.max(maxLength, Array.from(String(row[0] || '')).length);
    });
  });
  if (!maxLength) {
    throw new Error('Không thể kiểm tra ghép mã host: chưa có mã host trong ECO ID hoặc CPD ID.');
  }
  return maxLength;
}

function normalizeTitleForPolicy_(value) {
  return String(value || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();
}

function saveHostRecord_(spreadsheet, hostGroup, record) {
  const hostConfig = getHostConfig_(spreadsheet, hostGroup);
  const values = record.values;
  validateRequired_(values, ['name', 'hostCode']);
  const rowNumber = getTargetRow_(hostConfig.sheet, record, 2, hostConfig.nameColumn);
  const row = [
    cleanText_(values.name, 'name'),
    cleanText_(values.hostCode, 'hostCode')
  ];
  writeRowCells_(hostConfig.sheet, rowNumber, [hostConfig.nameColumn, hostConfig.hostCodeColumn], row);
}

function saveEquipmentRecord_(division, record) {
  const sheet = getEquipmentSheet_();
  const values = record.values;
  validateRequired_(values, ['room']);
  const rowNumber = getTargetRow_(sheet, record, 26, 1, 2);
  if (record.rowNumber !== undefined && record.rowNumber !== null && record.rowNumber !== '' &&
    normalizeEquipmentDivision_(sheet.getRange(rowNumber, 1).getDisplayValue()) !==
      normalizeEquipmentDivision_(division)) {
    throw new Error('Thiết bị không thuộc division đang làm việc.');
  }
  const row = [
    normalizeEquipmentDivision_(division),
    cleanText_(values.room, 'Room'),
    cleanText_(values.live, 'Live'),
    cleanText_(values.anydesk, 'ANYDESK'),
    cleanText_(values.ip, 'IP'),
    cleanText_(values.cam, 'CAM'),
    cleanText_(values.lens, 'LENS'),
    cleanText_(values.dummy, 'DUMMY'),
    cleanText_(values.dummyCup, 'CỐC DUMMY'),
    cleanText_(values.pc, 'PC'),
    cleanText_(values.wifiCard, 'CARD WIFI'),
    cleanText_(values.window, 'WINDOW'),
    cleanText_(values.ringLight, 'ĐÈN RING'),
    cleanText_(values.softbox, 'ĐÈN SOFTBOX'),
    cleanText_(values.blackStand, 'CHÂN ĐEN'),
    cleanText_(values.inoxStand, 'CHÂN INOX'),
    cleanText_(values.camStand, 'CHÂN CAM'),
    cleanText_(values.cStand, 'CHÂN C STAND'),
    cleanText_(values.backdrop, 'PHÔNG'),
    cleanText_(values.mic, 'MIC'),
    cleanText_(values.mouse, 'CHUỘT'),
    cleanText_(values.keyboard, 'BÀN PHÍM'),
    cleanText_(values.capture, 'CAM LINK/EZ CAP'),
    cleanText_(values.hdmiCable, 'DÂY HDMI'),
    cleanText_(values.micHdmiCable, 'DÂY MICRO- HDMI'),
    cleanText_(values.note, 'Note')
  ];
  writeRowCells_(sheet, rowNumber, Array.from({ length: 26 }, function(_, index) { return index + 1; }), row);
}

function saveEquipmentSettingsRecord_(division, record) {
  const sheet = getEquipmentSettingsSheet_();
  const values = record.values;
  validateRequired_(values, ['room']);
  const rowNumber = getTargetRow_(sheet, record, 36, 1, 2);
  if (record.rowNumber !== undefined && record.rowNumber !== null && record.rowNumber !== '' &&
    normalizeEquipmentDivision_(sheet.getRange(rowNumber, 1).getDisplayValue()) !==
      normalizeEquipmentDivision_(division)) {
    throw new Error('Thông số không thuộc division đang làm việc.');
  }
  const row = [
    normalizeEquipmentDivision_(division),
    cleanText_(values.room, 'ROOM'),
    cleanText_(values.live, 'LIVE'),
    cleanText_(values.cam1Resolution, 'CAM 1 RESOLUTION'),
    cleanText_(values.cam1Fps, 'CAM 1 FPS'),
    cleanText_(values.cam1Wb, 'CAM 1 WB'),
    cleanText_(values.cam1TempFilter, 'CAM 1 C.Temp/Filter'),
    cleanText_(values.cam1Iso, 'CAM 1 ISO'),
    cleanText_(values.cam1Shutter, 'CAM 1 SHUTTER SPEED'),
    cleanText_(values.cam1Profile, 'CAM 1 PROFILE'),
    cleanText_(values.cam1BlackLevel, 'CAM 1 BLACK LEVEL'),
    cleanText_(values.cam1Gamma, 'CAM 1 GAMMA'),
    cleanText_(values.cam1ColorMode, 'CAM 1 COLOR MODE'),
    cleanText_(values.cam1Saturation, 'CAM 1 SATURATION'),
    cleanText_(values.cam2Resolution, 'CAM 2 RESOLUTION'),
    cleanText_(values.cam2Wb, 'CAM 2 WB'),
    cleanText_(values.cam2TempFilter, 'CAM 2 C.Temp/Filter'),
    cleanText_(values.cam2Iso, 'CAM 2 ISO'),
    cleanText_(values.cam2Shutter, 'CAM 2 SHUTTER SPEED'),
    cleanText_(values.cam2Profile, 'CAM 2 PROFILE'),
    cleanText_(values.cam2BlackLevel, 'CAM 2 BLACK LEVEL'),
    cleanText_(values.cam2Gamma, 'CAM 2 GAMMA'),
    cleanText_(values.cam2ColorMode, 'CAM 2 COLOR MODE'),
    cleanText_(values.cam2Fps, 'CAM 2 FPS'),
    cleanText_(values.cam2Saturation, 'CAM 2 SATURATION'),
    cleanText_(values.leftLight, 'ĐÈN TRÁI'),
    cleanText_(values.leftLightWb, 'WB ĐÈN TRÁI'),
    cleanText_(values.rightLight, 'ĐÈN PHẢI'),
    cleanText_(values.rightLightWb, 'WB ĐÈN PHẢI'),
    cleanText_(values.ringLight, 'ĐÈN RING'),
    cleanText_(values.videoEncoder, 'VIDEO ENCODER'),
    cleanText_(values.bitrate, 'BITRATE'),
    cleanText_(values.obsBase, 'OBS RESOLUTION (BASE)'),
    cleanText_(values.obsOutput, 'OBS RESOLUTION (OUTPUT)'),
    cleanText_(values.commonFps, 'COMMON FPS VALUE'),
    cleanText_(values.note, 'NOTE')
  ];
  writeRowCells_(sheet, rowNumber, Array.from({ length: 36 }, function(_, index) { return index + 1; }), row);
}

function normalizeEquipmentDivision_(value) {
  const normalized = String(value || '').trim().toUpperCase();
  return normalized === 'P&G' || normalized === 'PNG' ? 'PNG' : normalized;
}

function getTargetRow_(sheet, record, width, startColumn, firstDataRow) {
  if (record.rowNumber === undefined || record.rowNumber === null || record.rowNumber === '') {
    return appendRowNumber_(sheet, firstDataRow || 2);
  }
  const rowNumber = Number(record.rowNumber);
  if (!Number.isInteger(rowNumber) || rowNumber < (firstDataRow || 2) || rowNumber > sheet.getLastRow()) {
    throw new Error('Bản ghi không còn tồn tại. Hãy tải lại danh sách.');
  }
  verifyCurrentRow_(sheet, rowNumber, startColumn || 1, width, record.version);
  return rowNumber;
}

function verifyCurrentRow_(sheet, rowNumber, startColumn, width, expectedVersion) {
  if (!expectedVersion) {
    throw new Error('Thiếu phiên bản dữ liệu. Hãy tải lại danh sách trước khi lưu.');
  }
  const currentRow = sheet.getRange(rowNumber, startColumn, 1, width).getDisplayValues()[0];
  if (makeRowVersion_(currentRow) !== expectedVersion) {
    throw new Error('Bản ghi đã được thay đổi ở nơi khác. Hãy tải lại rồi thử lại.');
  }
}

function writeRowCells_(sheet, rowNumber, columns, values) {
  const targetRow = rowNumber || appendRowNumber_(sheet);
  columns.forEach((column, index) => {
    const value = cleanText_(values[index] || '', 'dữ liệu');
    sheet.getRange(targetRow, column).setNumberFormat('@');
    sheet.getRange(targetRow, column).setValue(value);
  });
}

function writeScheduleRowCells_(sheet, rowNumber, columns, values) {
  let start = 0;
  while (start < columns.length) {
    let end = start + 1;
    while (end < columns.length && columns[end] === columns[end - 1] + 1) end++;
    const range = sheet.getRange(rowNumber, columns[start], 1, end - start);
    range.setNumberFormat('@');
    range.setValues([values.slice(start, end)]);
    start = end;
  }
}

function appendRowNumber_(sheet, firstDataRow) {
  const rowNumber = Math.max(firstDataRow || 2, sheet.getLastRow() + 1);
  if (rowNumber > sheet.getMaxRows()) sheet.insertRowAfter(sheet.getMaxRows());
  return rowNumber;
}

function getSectionSheet_(spreadsheet, section, hostGroup, division) {
  if (section === 'schedules') throw new Error('Không được xóa lịch đã import từ brand.');
  if (section === 'backgrounds') return requireSheet_(spreadsheet, 'BG');
  if (section === 'titles') return requireSheet_(spreadsheet, 'TITLE');
  if (section === 'hosts') return getHostConfig_(spreadsheet, hostGroup).sheet;
  throw new Error('Loại dữ liệu không được hỗ trợ.');
}

function getScheduleSheetBySource_(sourceId, division) {
  const source = getScheduleSourcesForDivision_(division).find(item => item.id === sourceId);
  if (!source) throw new Error('Nguồn lịch không hợp lệ hoặc không thuộc division đang làm việc.');
  return source.sheet;
}

function isCpdMonthlyScheduleSource_(sourceId) {
  return /^T(?:0?[1-9]|1[0-2])\.\d{4}$/.test(String(sourceId || '').trim());
}

function getScheduleSourcesForDivision_(division, cpdSpreadsheet, scheduleDate, scheduleMonth, scheduleStartDate, scheduleEndDate) {
  const normalizedDivision = String(division || '').trim().toUpperCase();
  if (normalizedDivision !== 'CPD' && normalizedDivision !== 'P&G') {
    throw new Error('Phải chọn division CPD hoặc P&G trước khi truy cập dữ liệu.');
  }
  const sources = [];
  if (normalizedDivision === 'CPD') {
    const spreadsheet = cpdSpreadsheet || SpreadsheetApp.openById(FORCE_SHADOW_ADMIN_SPREADSHEET_ID);
    const availableMonthlySheets = spreadsheet.getSheets()
      .filter(function(sheet) { return isCpdMonthlyScheduleSource_(sheet.getName()); });
    if (!availableMonthlySheets.length) {
      const availableSheets = spreadsheet.getSheets()
        .map(function(sheet) { return sheet.getName(); })
        .slice(0, 20)
        .join(', ');
      throw new Error(
        'Không tìm thấy sheet lịch CPD theo mẫu tên T{tháng}.{năm}, ví dụ T12.2026. ' +
        'Các tab trong workbook: ' + (availableSheets || '(không có tab)')
      );
    }
    const scheduleSourceWindow = scheduleDate || scheduleMonth || scheduleStartDate || scheduleEndDate
      ? getScheduleSourceWindow_(
        scheduleStartDate || scheduleDate || (scheduleMonth + '-01'),
        scheduleEndDate || scheduleDate || (scheduleMonth ? scheduleMonth + '-' + String(new Date(Number(scheduleMonth.slice(0, 4)), Number(scheduleMonth.slice(5, 7)), 0).getDate()).padStart(2, '0') : scheduleStartDate)
      )
      : null;
    const monthlySheets = availableMonthlySheets
      .filter(function(sheet) {
        return !scheduleSourceWindow ||
          scheduleSourceWindow.has(getScheduleSourceMonthKey_(sheet.getName()));
      })
      .sort(function(left, right) {
        const leftMatch = left.getName().trim().match(/^T(\d{1,2})\.(\d{4})$/);
        const rightMatch = right.getName().trim().match(/^T(\d{1,2})\.(\d{4})$/);
        const leftDate = Number(leftMatch[2]) * 12 + Number(leftMatch[1]);
        const rightDate = Number(rightMatch[2]) * 12 + Number(rightMatch[1]);
        return leftDate - rightDate;
      });
    monthlySheets.forEach(function(sheet) {
      sources.push({ id: sheet.getName().trim(), sheet: sheet });
    });
  } else {
    const megaSpreadsheet = SpreadsheetApp.openById(ADMIN_MEGA_SCHEDULE_SPREADSHEET_ID);
    sources.push({
      id: 'mega',
      sheet: requireSheet_(megaSpreadsheet, ADMIN_MEGA_SCHEDULE_SHEET_NAME)
    });
  }
  return sources;
}

function getScheduleSourceWindow_(scheduleStartDate, scheduleEndDate) {
  const startYear = Number(scheduleStartDate.slice(0, 4));
  const startMonth = Number(scheduleStartDate.slice(5, 7));
  const endYear = Number(scheduleEndDate.slice(0, 4));
  const endMonth = Number(scheduleEndDate.slice(5, 7));
  const firstMonth = new Date(startYear, startMonth - 1 - 2, 1);
  const lastMonth = new Date(endYear, endMonth - 1, 1);
  const monthKeys = new Set();
  for (let sourceMonth = firstMonth; sourceMonth <= lastMonth; sourceMonth = new Date(sourceMonth.getFullYear(), sourceMonth.getMonth() + 1, 1)) {
    monthKeys.add(
      sourceMonth.getFullYear() + '-' + String(sourceMonth.getMonth() + 1).padStart(2, '0')
    );
  }
  return monthKeys;
}

function getScheduleSourceMonthKey_(sourceName) {
  const match = String(sourceName || '').trim().match(/^T(\d{1,2})\.(\d{4})$/);
  if (!match) return '';
  return match[2] + '-' + String(Number(match[1])).padStart(2, '0');
}

function getHostConfig_(spreadsheet, hostGroup) {
  if (hostGroup === 'ECO ID') {
    return {
      sheet: requireSheet_(spreadsheet, 'ECO ID'),
      nameColumn: 3,
      hostCodeColumn: 4
    };
  }
  if (hostGroup === 'BAS' || hostGroup === 'CPD ID') {
    return {
      sheet: requireSheet_(spreadsheet, 'CPD ID'),
      nameColumn: 2,
      hostCodeColumn: 3
    };
  }
  throw new Error('Danh sách mã host không hợp lệ.');
}

function getAdminSpreadsheet_(division) {
  const normalizedDivision = String(division || '').trim().toUpperCase();
  if (!normalizedDivision) throw new Error('Phải chọn division CPD hoặc P&G trước khi truy cập dữ liệu.');
  if (normalizedDivision === 'P&G') {
    throw new Error('Title, Background và mã host hiện chỉ được cấu hình cho CPD.');
  }
  if (normalizedDivision !== 'CPD') throw new Error('Division không hợp lệ. Chọn CPD hoặc P&G.');
  return SpreadsheetApp.openById(FORCE_SHADOW_ADMIN_SPREADSHEET_ID);
}

function requireSheet_(spreadsheet, name) {
  const sheet = spreadsheet.getSheetByName(name);
  if (!sheet) throw new Error('Không tìm thấy sheet "' + name + '".');
  return sheet;
}

function validateRequired_(values, keys) {
  keys.forEach(key => {
    if (!String(values[key] === undefined || values[key] === null ? '' : values[key]).trim()) {
      throw new Error('Vui lòng nhập đầy đủ thông tin bắt buộc.');
    }
  });
}

function cleanText_(value, fieldName) {
  const text = String(value === undefined || value === null ? '' : value).trim();
  if (text.charAt(0) === '=') {
    throw new Error('Trường "' + fieldName + '" không được bắt đầu bằng dấu =.');
  }
  return text;
}

function makeRowVersion_(row) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(row),
    Utilities.Charset.UTF_8
  );
  return Utilities.base64Encode(bytes);
}

function validateRecordUpdate_(values, currentValues, editableFields, immutableFields) {
  const allowedFields = editableFields.concat(immutableFields);
  const suppliedFields = Object.keys(values);
  const invalidFields = suppliedFields.filter(key => allowedFields.indexOf(key) === -1);
  if (invalidFields.length) {
    throw new Error('Có trường không hợp lệ: ' + invalidFields.join(', '));
  }
  const changedImmutableFields = immutableFields.filter(key =>
    Object.prototype.hasOwnProperty.call(values, key) &&
    String(values[key] === undefined || values[key] === null ? '' : values[key]) !== currentValues[key]
  );
  if (changedImmutableFields.length) {
    throw new Error('Không được chỉnh sửa trường: ' + changedImmutableFields.join(', '));
  }
  if (!editableFields.some(key => Object.prototype.hasOwnProperty.call(values, key))) {
    throw new Error('Không có trường nào được phép chỉnh sửa.');
  }
  editableFields.forEach(key => {
    if (Object.prototype.hasOwnProperty.call(values, key) && values[key] === null) {
      throw new Error('Giá trị trường "' + key + '" không hợp lệ.');
    }
  });
}
