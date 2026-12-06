const Permission = require("../models/Permission");
const Role = require("../models/Role");
const User = require("../models/User");
const { assertPermission, loadActor } = require("../middleware/auth");
const { serializeMutation } = require("./database");
const { fail, detail, isObjectId } = require("./http");

async function authorizedMutation(req, permission, operation) {
  return serializeMutation(async () => {
    await loadActor(req);
    assertPermission(req, permission);
    return operation();
  });
}

async function loadUser(id) {
  const user = isObjectId(id)
    ? await User.findOne({ _id: id, status: { $ne: "deleted" } }).populate("roles")
    : null;
  if (!user) fail(404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
  return user;
}

async function loadRole(id) {
  const role = isObjectId(id) ? await Role.findById(id) : null;
  if (!role) fail(404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  return role;
}

function assertMayDelegate(permissions, actorPermissions) {
  const missing = [...new Set(permissions)].filter((permission) => !actorPermissions.has(permission));
  if (missing.length) {
    fail(403, "PRIVILEGE_ESCALATION", `Bạn thiếu các quyền cần thiết: ${missing.join(", ")}.`);
  }
}

function assertNotSelf(req, user) {
  if (String(user._id) === req.actorId) {
    fail(403, "SELF_ACTION_FORBIDDEN", "Bạn không thể thực hiện thao tác này trên tài khoản của mình.");
  }
}

async function guardLastSuperAdmin(user) {
  const adminRole = user.roles.find((role) => role.code === "super-admin" && role.isSystem);
  if (user.status !== "active" || !adminRole) return;

  const other = await User.exists({ _id: { $ne: user._id }, status: "active", roles: adminRole._id });
  if (!other) fail(409, "LAST_SUPER_ADMIN", "Hệ thống phải còn ít nhất một super-admin đang hoạt động.");
}

function assertCustomRole(role) {
  if (role.isSystem) fail(409, "SYSTEM_ROLE_PROTECTED", "Vai trò hệ thống được bảo vệ.");
}

async function checkPermissionCodes(codes) {
  const permissions = await Permission.find({ code: { $in: codes } }).select("code").lean();
  const known = new Set(permissions.map(({ code }) => code));
  const unknown = codes.filter((code) => !known.has(code));
  if (unknown.length) {
    fail(400, "PERMISSION_NOT_FOUND", "Danh mục không chứa một số mã quyền được gửi.",
      unknown.map((code) => detail("permissions", "NOT_FOUND", `Quyền '${code}' không tồn tại.`)));
  }
}

module.exports = {
  authorizedMutation, loadUser, loadRole, assertMayDelegate, assertNotSelf,
  guardLastSuperAdmin, assertCustomRole, checkPermissionCodes,
};
