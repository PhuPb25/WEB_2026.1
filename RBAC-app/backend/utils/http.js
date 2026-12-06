class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

function fail(status, code, message, details) {
  throw new ApiError(status, code, message, details);
}

function detail(field, issue, message) {
  return { field, issue, message };
}

function validate(details, code = "VALIDATION_ERROR") {
  if (details.length) fail(400, code, "Dữ liệu đầu vào không hợp lệ.", details);
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  let response = error;
  if (error.type === "entity.parse.failed") {
    response = new ApiError(400, "MALFORMED_JSON", "Body không phải JSON hợp lệ.");
  } else if (error.type === "entity.too.large") {
    response = new ApiError(413, "REQUEST_TOO_LARGE", "Nội dung yêu cầu quá lớn.");
  } else if (error.name === "ValidationError") {
    const fields = Object.values(error.errors).map(({ path, kind }) =>
      detail(path, kind === "required" ? "REQUIRED" : "INVALID_VALUE", "Giá trị không hợp lệ."));
    response = new ApiError(400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", fields);
  } else if (error.code === 11000 && error.keyPattern?.email) {
    response = new ApiError(409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
  } else if (error.code === 11000 && error.keyPattern?.code) {
    response = new ApiError(409, "ROLE_CODE_EXISTS", "Mã vai trò đã được sử dụng.");
  } else if (!(error instanceof ApiError)) {
    console.error("Lỗi xử lý request", req.method, error.name, error.code ?? "");
    response = new ApiError(500, "INTERNAL_ERROR", "Máy chủ gặp lỗi khi xử lý yêu cầu.");
  }

  const { status, code, message, details } = response;
  res.status(status).json({ error: { code, message, ...(details?.length ? { details } : {}) } });
}

function isObjectId(value) {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseList(query, settings) {
  const errors = [];
  const filters = {};
  for (const key of Object.keys(query)) {
    if (!settings.allowed.includes(key)) {
      errors.push(detail(key, "FIELD_NOT_ALLOWED", "Tham số không được hỗ trợ."));
    }
  }

  function integer(key, fallback, max) {
    const raw = query[key];
    if (raw === undefined) return fallback;
    const value = typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(value) || value < 1 || value > max) {
      errors.push(detail(key, "INVALID_VALUE", `Giá trị phải là số nguyên từ 1 đến ${max}.`));
    }
    return value;
  }

  const limit = integer("limit", 10, 100);
  const page = integer("page", 1, Math.floor(Number.MAX_SAFE_INTEGER / 100));
  const order = query.sort ?? settings.defaultSort;
  const sort = {};
  for (const entry of typeof order === "string" ? order.split(",") : [""]) {
    const field = entry.replace(/^-/, "");
    if (!settings.sortFields.includes(field) || Object.hasOwn(sort, field)) {
      errors.push(detail("sort", "FIELD_NOT_SORTABLE", "Trường sắp xếp không hợp lệ hoặc bị lặp."));
    } else {
      sort[field] = entry.startsWith("-") ? -1 : 1;
    }
  }
  sort._id = 1;

  if (query.q !== undefined) {
    const q = typeof query.q === "string" ? query.q.trim() : "";
    if (q.length < 2) {
      errors.push(detail("q", "INVALID_VALUE", "Từ khóa phải có ít nhất 2 ký tự."));
    } else {
      const match = { $regex: escapeRegex(q), $options: "i" };
      filters.$or = settings.searchFields.map((field) => ({ [field]: match }));
    }
  }
  if (query.status !== undefined) {
    if (["active", "locked"].includes(query.status)) filters.status = query.status;
    else errors.push(detail("status", "INVALID_VALUE", "Dùng active hoặc locked."));
  }
  if (query.roleId !== undefined) {
    if (isObjectId(query.roleId)) filters.roles = query.roleId;
    else errors.push(detail("roleId", "INVALID_VALUE", "ID vai trò không hợp lệ."));
  }
  validate(errors, "INVALID_QUERY_PARAMETER");
  return { page, limit, skip: (page - 1) * limit, sort, filters };
}

function pageMeta(page, limit, totalItems) {
  return { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) };
}

function roleSummary(role) {
  return { id: String(role._id), code: role.code, name: role.name };
}

function userView(user) {
  return {
    id: String(user._id), email: user.email, fullName: user.fullName, phone: user.phone ?? null,
    status: user.status, roles: user.roles.map(roleSummary), lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt, updatedAt: user.updatedAt,
  };
}

function roleView(role, userCount) {
  return {
    ...roleSummary(role), description: role.description, isSystem: role.isSystem,
    permissions: role.permissions, userCount, createdAt: role.createdAt, updatedAt: role.updatedAt,
  };
}

function permissionView({ code, resource, action, description }) {
  return { code, resource, action, description };
}

module.exports = {
  fail, detail, validate, errorHandler, isObjectId, parseList, pageMeta,
  roleSummary, userView, roleView, permissionView,
};
