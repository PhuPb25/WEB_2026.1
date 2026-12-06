const { detail, validate, isObjectId } = require("./http");

const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const ROLE_CODE_RE = /^[a-z][a-z0-9-]{2,49}$/;

function allowBody(body, fields) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    validate([detail("body", "INVALID_TYPE", "Body phải là một đối tượng JSON.")]);
  }
  return Object.keys(body).filter((key) => !fields.includes(key))
    .map((key) => detail(key, "FIELD_NOT_ALLOWED", "Trường này không được phép."));
}

function passwordIssue(password) {
  if (typeof password !== "string" || password.length === 0) {
    return detail("password", "REQUIRED", "Vui lòng nhập mật khẩu.");
  }
  if (!PASSWORD_RE.test(password)) {
    return detail("password", "WEAK_PASSWORD", "Mật khẩu cần ít nhất 8 ký tự, có chữ hoa, số và ký tự đặc biệt.");
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    return detail("password", "TOO_LONG", "Mật khẩu vượt quá giới hạn 72 byte của bcrypt.");
  }
}

function textField(body, result, errors, field, { required = false, min = 0, max = Infinity, regex, lower = false } = {}) {
  if (!required && !Object.hasOwn(body, field)) return;
  const value = typeof body[field] === "string" ? body[field].trim() : null;
  if (required && (body[field] === undefined || value === "")) {
    errors.push(detail(field, "REQUIRED", "Vui lòng nhập trường này."));
  } else if (value === null || value.length < min || value.length > max || (regex && !regex.test(value))) {
    errors.push(detail(field, "INVALID_VALUE", "Giá trị không đúng định dạng hoặc độ dài."));
  } else {
    result[field] = lower ? value.toLowerCase() : value;
  }
}

function userInput(body, create = false) {
  const allowed = create ? ["email", "fullName", "phone", "password", "roleIds"] : ["email", "fullName", "phone", "status"];
  const errors = allowBody(body, allowed);
  const result = {};
  textField(body, result, errors, "email", { required: create, regex: EMAIL_RE, lower: true });
  textField(body, result, errors, "fullName", { required: create, min: 2, max: 100 });
  if (Object.hasOwn(body, "phone")) {
    if (body.phone === null || (typeof body.phone === "string" && !body.phone.trim())) result.phone = null;
    else textField(body, result, errors, "phone", { regex: PHONE_RE });
  }
  if (create) {
    const issue = passwordIssue(body.password);
    if (issue) errors.push(issue);
    if (Object.hasOwn(body, "roleIds") && (!Array.isArray(body.roleIds) || !body.roleIds.every(isObjectId))) {
      errors.push(detail("roleIds", "INVALID_TYPE", "roleIds phải là mảng ObjectId hợp lệ."));
    }
  } else if (Object.hasOwn(body, "status")) {
    if (["active", "locked"].includes(body.status)) result.status = body.status;
    else errors.push(detail("status", "INVALID_VALUE", "Dùng active hoặc locked."));
  }
  validate(errors);
  return result;
}

function permissionInput(permissions, errors) {
  if (!Array.isArray(permissions) || !permissions.every((value) => typeof value === "string")) {
    errors.push(detail("permissions", "INVALID_TYPE", "permissions phải là mảng mã quyền."));
    return [];
  }
  return [...new Set(permissions)];
}

function roleInput(body, create = false) {
  const errors = allowBody(body, create ? ["code", "name", "description", "permissions"] : ["name", "description"]);
  const result = {};
  textField(body, result, errors, "name", { required: create, min: 2, max: 100 });
  textField(body, result, errors, "description");
  if (create) {
    textField(body, result, errors, "code", { required: true, regex: ROLE_CODE_RE });
    result.permissions = permissionInput(body.permissions, errors);
  }
  validate(errors);
  return result;
}

function replacementPermissions(body) {
  const errors = allowBody(body, ["permissions"]);
  const permissions = permissionInput(body.permissions, errors);
  validate(errors);
  return permissions;
}

module.exports = { allowBody, passwordIssue, userInput, roleInput, replacementPermissions };
