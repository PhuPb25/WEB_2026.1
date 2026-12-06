const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { fail, isObjectId } = require("../utils/http");

function effectivePermissions(user) {
  return new Set(user.roles.flatMap(({ permissions }) => permissions));
}

async function loadActor(req) {
  const user = await User.findOne({ _id: req.actorId, status: "active" }).populate("roles");
  if (!user) fail(401, "INVALID_TOKEN", "Tài khoản không còn hoạt động.");

  req.actor = user;
  req.permissions = effectivePermissions(user);
}

async function authenticate(req, res, next) {
  const authorization = req.get("Authorization");
  if (!authorization) fail(401, "UNAUTHENTICATED", "Vui lòng đăng nhập.");

  const match = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!match) fail(401, "INVALID_TOKEN", "Authorization Bearer không hợp lệ.");

  let payload;
  try {
    payload = jwt.verify(match[1], req.app.locals.config.jwtSecret, { algorithms: ["HS256"] });
  } catch (error) {
    if (error.name === "TokenExpiredError") fail(401, "TOKEN_EXPIRED", "Phiên đăng nhập đã hết hạn.");
    fail(401, "INVALID_TOKEN", "Token không hợp lệ.");
  }
  if (!isObjectId(payload.sub)) fail(401, "INVALID_TOKEN", "Token không hợp lệ.");

  req.actorId = payload.sub;
  await loadActor(req);
  next();
}

function assertPermission(req, permission) {
  if (!req.permissions.has(permission)) {
    fail(403, "FORBIDDEN", `Bạn cần quyền ${permission} để thực hiện thao tác này.`);
  }
}

function requirePermission(permission) {
  return (req, res, next) => {
    assertPermission(req, permission);
    next();
  };
}

function authorize(permission) {
  return [authenticate, requirePermission(permission)];
}

module.exports = { authenticate, authorize, assertPermission, loadActor, effectivePermissions };
