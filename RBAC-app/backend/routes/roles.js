const { Router } = require("express");
const Permission = require("../models/Permission");
const Role = require("../models/Role");
const User = require("../models/User");
const { authorize } = require("../middleware/auth");
const { authorizedMutation, loadRole, assertMayDelegate, assertCustomRole, checkPermissionCodes } = require("../utils/rbac");
const { fail, parseList, pageMeta, roleView, permissionView } = require("../utils/http");
const { roleInput, replacementPermissions } = require("../utils/validation");

const router = Router();
const listing = {
  allowed: ["q", "page", "limit", "sort"],
  sortFields: ["name", "code", "createdAt"],
  searchFields: ["name", "code"],
  defaultSort: "name",
};

async function countUsers(roleId) {
  return User.countDocuments({ roles: roleId, status: { $ne: "deleted" } });
}

router.get("/", authorize("roles:read"), async (req, res) => {
  const { filters, page, limit, skip, sort } = parseList(req.query, listing);
  const [roles, total] = await Promise.all([
    Role.find(filters).sort(sort).skip(skip).limit(limit),
    Role.countDocuments(filters),
  ]);
  const data = await Promise.all(roles.map(async (role) => roleView(role, await countUsers(role._id))));
  res.json({ data, meta: pageMeta(page, limit, total) });
});

router.post("/", authorize("roles:create"), async (req, res) => {
  const data = roleInput(req.body, true);
  const role = await authorizedMutation(req, "roles:create", async () => {
    await checkPermissionCodes(data.permissions);
    assertMayDelegate(data.permissions, req.permissions);
    return roleView(await Role.create(data), 0);
  });
  res.status(201).location(`${req.baseUrl}/${role.id}`).json(role);
});

router.get("/:roleId", authorize("roles:read"), async (req, res) => {
  const role = await loadRole(req.params.roleId);
  res.json(roleView(role, await countUsers(role._id)));
});

router.patch("/:roleId", authorize("roles:update"), async (req, res) => {
  const data = roleInput(req.body);
  const view = await authorizedMutation(req, "roles:update", async () => {
    const role = await loadRole(req.params.roleId);
    role.set(data);
    await role.save();
    return roleView(role, await countUsers(role._id));
  });
  res.json(view);
});

router.delete("/:roleId", authorize("roles:delete"), async (req, res) => {
  await authorizedMutation(req, "roles:delete", async () => {
    const role = await loadRole(req.params.roleId);
    assertCustomRole(role);
    if (await countUsers(role._id)) fail(409, "ROLE_IN_USE", "Vai trò vẫn đang được gán cho người dùng.");
    await role.deleteOne();
  });
  res.status(204).end();
});

router.get("/:roleId/permissions", authorize("roles:read"), async (req, res) => {
  const role = await loadRole(req.params.roleId);
  const permissions = await Permission.find({ code: { $in: role.permissions } }).sort({ resource: 1, code: 1 });
  const data = permissions.map(permissionView);
  res.json({ data, meta: { totalItems: data.length } });
});

router.put("/:roleId/permissions", authorize("roles:update"), async (req, res) => {
  const permissions = replacementPermissions(req.body);
  const view = await authorizedMutation(req, "roles:update", async () => {
    const role = await loadRole(req.params.roleId);
    assertCustomRole(role);
    await checkPermissionCodes(permissions);
    const previous = new Set(role.permissions);
    const next = new Set(permissions);
    const added = permissions.filter((permission) => !previous.has(permission));
    const removed = role.permissions.filter((permission) => !next.has(permission));
    assertMayDelegate([...added, ...removed], req.permissions);
    role.permissions = permissions;
    await role.save();
    return roleView(role, await countUsers(role._id));
  });
  res.json(view);
});

module.exports = router;
