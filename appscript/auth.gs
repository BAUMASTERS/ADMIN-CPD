function adminLogin(username, password, requestedDivision) {
  const normalizedUsername = normalizeUsername_(username);
  if (!normalizedUsername || !password) {
    return { success: false, message: 'Tên tài khoản hoặc mật khẩu không đúng.' };
  }

  const cache = CacheService.getScriptCache();
  const failureKey = 'login-fail:' + normalizedUsername;
  const loginLock = LockService.getScriptLock();
  loginLock.waitLock(5000);
  try {
    const failures = Number(cache.get(failureKey) || 0);
    if (failures >= ADMIN_LOGIN_LIMIT) {
      return { success: false, message: 'Đã thử đăng nhập quá nhiều lần. Hãy thử lại sau 15 phút.' };
    }
    cache.put(failureKey, String(failures + 1), ADMIN_LOGIN_WINDOW_SECONDS);
  } finally {
    loginLock.releaseLock();
  }

  const directoryUser = findAccountDirectoryUser_(normalizedUsername, true);
  if (!directoryUser || !directoryUser.active ||
    !constantTimeEquals_(password, directoryUser.password)) {
    return { success: false, message: 'Tên tài khoản hoặc mật khẩu không đúng.' };
  }

  cache.remove(failureKey);
  const token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put(token, JSON.stringify({
    username: directoryUser.username,
    role: directoryUser.role,
    passwordVersion: directoryUser.passwordVersion,
    issuedAt: Date.now()
  }), ADMIN_SESSION_SECONDS);
  cacheAccountAuthState_(directoryUser);
  return {
    success: true,
    token: token,
    username: directoryUser.username,
    role: directoryUser.role
  };
}

function adminLogout(token) {
  if (token) CacheService.getScriptCache().remove(String(token));
  return { success: true };
}

function adminListUsers(token) {
  const requester = requireAdminAccess_(token);
  if (requester.role !== 'superadmin') {
    return [{
      username: requester.username,
      name: requester.name || requester.username,
      role: requester.role,
      avatar: requester.avatar,
      active: true,
      provisioned: true
    }];
  }
  const sheet = getAccountDirectorySheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 2, lastRow - 1, 6).getDisplayValues();
  return rows.map(row => {
    const username = normalizeUsername_(row[0]);
    if (!username) return null;
    return {
      username: username,
      name: row[2] || username,
      role: normalizeDirectoryRole_(row[3]),
      avatar: row[4] || '',
      active: isDirectoryUserActive_(row[5]),
      provisioned: Boolean(row[1])
    };
  }).filter(Boolean);
}

function adminCreateUser(token, username, password) {
  requireAdminAccess_(token, 'superadmin');
  const account = findAccountDirectoryUser_(username);
  if (!account) throw new Error('Không tìm thấy user trong sheet LIST.');
  account.originalUsername = account.username;
  account.password = password;
  return adminSaveUser(token, account);
}

function adminSaveUser(token, account) {
  const requester = requireAdminAccess_(token, 'superadmin');
  if (!account || typeof account !== 'object') throw new Error('Thông tin tài khoản không hợp lệ.');
  const username = normalizeUsername_(account.username);
  validateUsername_(username);
  const password = account.password === undefined || account.password === null
    ? ''
    : String(account.password);
  if (password) validateNewUser_(username, password);
  const name = cleanAccountField_(account.name, 'Tên', 100, true);
  const avatar = cleanAccountField_(account.avatar, 'Avatar', 1000, false);
  const role = normalizeDirectoryRole_(account.role);
  const active = account.active !== false;
  const originalUsername = normalizeUsername_(account.originalUsername);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = getAccountDirectorySheet_();
    ensureAccountActiveColumn_(sheet);
    const existing = originalUsername ? findAccountDirectoryUser_(originalUsername, true) : null;
    const collision = findAccountDirectoryUser_(username);
    if (originalUsername && !existing) {
      throw new Error('Không tìm thấy tài khoản cần chỉnh sửa trong sheet LIST.');
    }
    if (collision && (!existing || collision.rowNumber !== existing.rowNumber)) {
      throw new Error('Tên tài khoản đã tồn tại.');
    }
    if (existing) {
      const currentPassword = existing.password;
      const nextPassword = password || currentPassword;
      if (existing.role === 'superadmin' && (!active || role !== 'superadmin')) {
        ensureAnotherActiveSuperadmin_(sheet, existing.rowNumber);
      }
      sheet.getRange(existing.rowNumber, 3).setNumberFormat('@');
      sheet.getRange(existing.rowNumber, 2, 1, 5).setValues([[
        username,
        nextPassword,
        name,
        role,
        avatar
      ]]);
      sheet.getRange(existing.rowNumber, 7).setValue(Boolean(active));
    } else {
      if (collision) throw new Error('Tên tài khoản đã tồn tại.');
      if (!password) throw new Error('Cần nhập mật khẩu cho tài khoản mới.');
      const rowNumber = Math.max(2, sheet.getLastRow() + 1);
      sheet.getRange(rowNumber, 3).setNumberFormat('@');
      sheet.getRange(rowNumber, 2, 1, 6).setValues([[
        username,
        password,
        name,
        role,
        avatar,
        Boolean(active)
      ]]);
    }
    const sessionInvalidated = Boolean(existing &&
      existing.username === requester.username &&
      (existing.username !== username || Boolean(password) || existing.role !== role || !active));
    if (sessionInvalidated) CacheService.getScriptCache().remove(String(token));
    CacheService.getScriptCache().remove(accountAuthCacheKey_(username));
    if (originalUsername && originalUsername !== username) {
      CacheService.getScriptCache().remove(accountAuthCacheKey_(originalUsername));
    }
    writeAuditLog_(
      existing ? 'account-update' : 'account-create',
      '',
      'LIST',
      existing ? existing.rowNumber : sheet.getLastRow(),
      username,
      requester.username
    );
    return { success: true, sessionInvalidated: sessionInvalidated };
  } finally {
    lock.releaseLock();
  }
}

function adminDeleteUser(token, username) {
  const requester = requireAdminAccess_(token, 'superadmin');
  const normalizedUsername = normalizeUsername_(username);
  if (!normalizedUsername) throw new Error('Tên tài khoản không hợp lệ.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = getAccountDirectorySheet_();
    const user = findAccountDirectoryUser_(normalizedUsername);
    if (!user) throw new Error('Không tìm thấy tài khoản trong sheet LIST.');
    if (user.role === 'superadmin' && user.active) {
      ensureAnotherActiveSuperadmin_(sheet, user.rowNumber);
    }
    sheet.deleteRow(user.rowNumber);
    CacheService.getScriptCache().remove(accountAuthCacheKey_(normalizedUsername));
    const sessionInvalidated = user.username === requester.username;
    if (sessionInvalidated) CacheService.getScriptCache().remove(String(token));
    writeAuditLog_('account-delete', '', 'LIST', user.rowNumber, normalizedUsername, requester.username);
    return { success: true, sessionInvalidated: sessionInvalidated };
  } finally {
    lock.releaseLock();
  }
}

function adminUpdateOwnProfile(token, profile) {
  const user = requireAdminAccess_(token);
  if (!profile || typeof profile !== 'object') throw new Error('Thông tin hồ sơ không hợp lệ.');
  if (Object.keys(profile).some(key => key !== 'password' && key !== 'avatar')) {
    throw new Error('Chỉ được thay đổi avatar và mật khẩu của chính mình.');
  }
  const avatar = cleanAccountField_(profile.avatar, 'Avatar', 1000, false);
  const password = profile.password === undefined || profile.password === null
    ? ''
    : String(profile.password);
  if (password) validateNewUser_(user.username, password);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const current = findAccountDirectoryUser_(user.username);
    if (!current) throw new Error('Không tìm thấy tài khoản trong sheet LIST.');
    const sheet = getAccountDirectorySheet_();
    sheet.getRange(current.rowNumber, 6).setValue(avatar);
    if (password) {
      sheet.getRange(current.rowNumber, 3).setNumberFormat('@');
      sheet.getRange(current.rowNumber, 3).setValue(password);
      CacheService.getScriptCache().remove(String(token));
    }
    CacheService.getScriptCache().remove(accountAuthCacheKey_(user.username));
    writeAuditLog_(
      password ? 'profile-password-update' : 'profile-avatar-update',
      '',
      'LIST',
      current.rowNumber,
      user.username,
      user.username
    );
    return { success: true, passwordChanged: Boolean(password) };
  } finally {
    lock.releaseLock();
  }
}

function adminSetUserActive(token, username, active) {
  const requester = requireAdminAccess_(token, 'superadmin');
  const normalizedUsername = normalizeUsername_(username);
  if (!normalizedUsername) throw new Error('Tên tài khoản không hợp lệ.');
  if (typeof active !== 'boolean') throw new Error('Trạng thái tài khoản không hợp lệ.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const directoryUser = findAccountDirectoryUser_(normalizedUsername);
    if (!directoryUser) throw new Error('Không tìm thấy tài khoản trong sheet LIST.');
    if (directoryUser.role === 'superadmin' && !active) {
      throw new Error('Không thể khóa tài khoản superadmin.');
    }
    const sheet = getAccountDirectorySheet_();
    ensureAccountActiveColumn_(sheet);
    sheet.getRange(directoryUser.rowNumber, 7).setValue(Boolean(active));
    CacheService.getScriptCache().remove(accountAuthCacheKey_(normalizedUsername));
    writeAuditLog_(
      active ? 'account-activate' : 'account-deactivate',
      '',
      'LIST',
      directoryUser.rowNumber,
      normalizedUsername,
      requester.username
    );
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function getAccountDirectorySheet_() {
  const spreadsheet = SpreadsheetApp.openById(ADMIN_ACCOUNT_DIRECTORY_SPREADSHEET_ID);
  return requireSheet_(spreadsheet, ADMIN_ACCOUNT_DIRECTORY_SHEET_NAME);
}

function findAccountDirectoryUser_(username, includePassword) {
  const sheet = getAccountDirectorySheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const rows = sheet.getRange(2, 2, lastRow - 1, 6).getDisplayValues();
  const normalizedUsername = normalizeUsername_(username);
  let matchedUser = null;
  for (let index = 0; index < rows.length; index++) {
    if (normalizeUsername_(rows[index][0]) !== normalizedUsername) continue;
    if (matchedUser) throw new Error('userid bị trùng trong sheet LIST.');
    const rowNumber = index + 2;
    const password = includePassword ? String(rows[index][1] || '') : '';
    matchedUser = {
      rowNumber: rowNumber,
      username: normalizedUsername,
      name: String(rows[index][2] || '').trim(),
      role: normalizeDirectoryRole_(rows[index][3]),
      avatar: String(rows[index][4] || '').trim(),
      active: isDirectoryUserActive_(rows[index][5]),
      password: password,
      passwordVersion: password ? makeRowVersion_([normalizedUsername, password]) : ''
    };
  }
  return matchedUser;
}

function isDirectoryUserActive_(value) {
  if (value === false) return false;
  const normalized = String(value === undefined || value === null ? '' : value)
    .trim().toLowerCase();
  return normalized !== 'false' && normalized !== '0' &&
    normalized !== 'inactive' && normalized !== 'no';
}

function ensureAccountActiveColumn_(sheet) {
  const header = String(sheet.getRange(1, 7).getDisplayValue() || '').trim().toLowerCase();
  if (!header) {
    sheet.getRange(1, 7).setValue('active');
  } else if (header !== 'active') {
    throw new Error('Cột G của LIST phải để trống hoặc có tiêu đề active.');
  }
}

function ensureAnotherActiveSuperadmin_(sheet, excludedRowNumber) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) throw new Error('Phải giữ lại ít nhất một superadmin đang hoạt động.');
  const rows = sheet.getRange(2, 2, lastRow - 1, 6).getDisplayValues();
  const anotherActiveSuperadmin = rows.some((row, index) =>
    index + 2 !== excludedRowNumber &&
    String(row[3] || '').trim().toLowerCase() === 'superadmin' &&
    isDirectoryUserActive_(row[5])
  );
  if (!anotherActiveSuperadmin) {
    throw new Error('Không thể xóa hoặc vô hiệu hóa superadmin cuối cùng đang hoạt động.');
  }
}

function normalizeDirectoryRole_(value) {
  const role = String(value || '').trim().toLowerCase();
  if (role === 'superadmin' || role === 'admincpd' || role === 'adminpng') return role;
  throw new Error('Role trong sheet LIST không hợp lệ.');
}

function validateNewUser_(username, password) {
  validateUsername_(username);
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new Error('Mật khẩu cần dài từ 12 đến 128 ký tự.');
  }
}

function validateUsername_(username) {
  if (!/^[a-z0-9._-]{3,40}$/.test(normalizeUsername_(username))) {
    throw new Error('Tên tài khoản cần dài 3–40 ký tự, chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.');
  }
}

function cleanAccountField_(value, fieldName, maxLength, required) {
  const text = cleanText_(value, fieldName);
  if (required && !text) throw new Error(fieldName + ' không được để trống.');
  if (text.length > maxLength) throw new Error(fieldName + ' không được vượt quá ' + maxLength + ' ký tự.');
  return text;
}

function normalizeUsername_(username) {
  return String(username || '').trim().toLowerCase();
}

function constantTimeEquals_(left, right) {
  const first = String(left || '');
  const second = String(right || '');
  let difference = first.length ^ second.length;
  const length = Math.max(first.length, second.length);
  for (let index = 0; index < length; index++) {
    difference |= (first.charCodeAt(index) || 0) ^ (second.charCodeAt(index) || 0);
  }
  return difference === 0;
}

function requireAdminAccess_(token, requiredRole) {
  const sessionValue = token
    ? CacheService.getScriptCache().get(String(token))
    : null;
  if (!sessionValue) throw new Error('Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.');

  let session;
  try {
    session = JSON.parse(sessionValue);
  } catch (error) {
    CacheService.getScriptCache().remove(String(token));
    throw new Error('Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.');
  }
  const cache = CacheService.getScriptCache();
  const issuedAt = Number(session.issuedAt);
  if (!Number.isFinite(issuedAt) || issuedAt <= 0) {
    session.issuedAt = Date.now();
  } else if (Date.now() - issuedAt >= ADMIN_SESSION_MAX_AGE_SECONDS * 1000) {
    cache.remove(String(token));
    throw new Error('Phiên đăng nhập đã hết thời lượng tối đa. Vui lòng đăng nhập lại.');
  }
  const username = normalizeUsername_(session.username);
  const authCacheKey = accountAuthCacheKey_(username);
  let directoryUser = cache.get(authCacheKey);
  try {
    directoryUser = directoryUser ? JSON.parse(directoryUser) : null;
  } catch (error) {
    cache.remove(authCacheKey);
    directoryUser = null;
  }
  if (!directoryUser) {
    const currentUser = findAccountDirectoryUser_(username, true);
    if (currentUser) {
      directoryUser = cacheAccountAuthState_(currentUser);
    }
  }
  if (!directoryUser || !directoryUser.active || !directoryUser.passwordVersion ||
    directoryUser.role !== session.role ||
    directoryUser.passwordVersion !== session.passwordVersion) {
    cache.remove(String(token));
    throw new Error('Tài khoản đã bị khóa hoặc thay đổi quyền. Vui lòng đăng nhập lại.');
  }
  if (requiredRole === 'superadmin' && directoryUser.role !== 'superadmin') {
    throw new Error('Bạn không có quyền thực hiện thao tác quản trị tài khoản.');
  }
  cache.put(String(token), JSON.stringify(session), ADMIN_SESSION_SECONDS);
  return {
    username: directoryUser.username,
    role: directoryUser.role,
    name: directoryUser.name,
    avatar: directoryUser.avatar,
    passwordVersion: directoryUser.passwordVersion
  };
}

function accountAuthCacheKey_(username) {
  return 'admin-auth-user:' + normalizeUsername_(username);
}

function cacheAccountAuthState_(directoryUser) {
  const authState = {
    username: directoryUser.username,
    role: directoryUser.role,
    name: directoryUser.name,
    avatar: directoryUser.avatar,
    active: directoryUser.active,
    passwordVersion: directoryUser.passwordVersion
  };
  CacheService.getScriptCache().put(
    accountAuthCacheKey_(directoryUser.username),
    JSON.stringify(authState),
    ADMIN_USER_AUTH_CACHE_SECONDS
  );
  return authState;
}

function requireAdminDivisionAccess_(token, division) {
  const user = requireAdminAccess_(token);
  const normalizedDivision = String(division || '').trim().toUpperCase();
  if (normalizedDivision !== 'CPD' && normalizedDivision !== 'P&G') {
    throw new Error('Phải chọn division CPD hoặc P&G trước khi truy cập dữ liệu.');
  }
  if (user.role === 'admincpd' && normalizedDivision !== 'CPD') {
    throw new Error('Tài khoản này chỉ có quyền truy cập division CPD.');
  }
  if (user.role === 'adminpng' && normalizedDivision !== 'P&G') {
    throw new Error('Tài khoản này chỉ có quyền truy cập division P&G.');
  }
  return user;
}

