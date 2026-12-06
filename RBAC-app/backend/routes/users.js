const { Router } = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Role = require("../models/Role");
const { authorize, assertPermission } = require("../middleware/auth");
const {
  authorizedMutation, loadUser, loadRole, assertMayDelegate, assertNotSelf, guardLastSuperAdmin,
} = require("../utils/rbac");
const { fail, parseList, pageMeta, userView, roleSummary } = require("../utils/http");
const { userInput } = require("../utils/validation");

const router = Router();
const listing = {
  allowed: ["q", "status", "roleId", "sort", "page", "limit"],
  sortFields: ["fullName", "email", "createdAt", "lastLoginAt"],
  searchFields: ["fullName", "email"],
  defaultSort: "-createdAt",
};

router.get("/", authorize("users:read"), async (req, res) => {
  const { filters, page, limit, skip, sort } = parseList(req.query, listing);
  const filter = { status: { $ne: "deleted" }, ...filters };
  const [users, total] = await Promise.all([
    User.find(filter).sort(sort).skip(skip).limit(limit).populate("roles"),
    User.countDocuments(filter),
  ]);
  res.json({ data: users.map(userView), meta: pageMeta(page, limit, total) });
});

router.post("/", authorize("users:create"), async (req, res) => {
  const data = userInput(req.body, true);
  const roleIds = [...new Set((req.body.roleIds ?? []).map((id) => id.toLowerCase()))];
  const passwordHash = await bcrypt.hash(req.body.password, 10);

  const user = await authorizedMutation(req, "users:create", async () => {
    let roles;
    if (roleIds.length) {
      assertPermission(req, "roles:assign");
      roles = await Role.find({ _id: { $in: roleIds } });
      if (roles.length !== roleIds.length) fail(400, "ROLE_NOT_FOUND", "Một hoặc nhiều vai trò không tồn tại.");
      assertMayDelegate(roles.flatMap(({ permissions }) => permissions), req.permissions);
    } else {
      const member = await Role.findOne({ code: "member", isSystem: true });
      if (!member) throw new Error("Vai trò member chưa được seed.");
      roles = [member];
    }
    const created = await User.create({ ...data, passwordHash, roles: roles.map(({ _id }) => _id) });
    await created.populate("roles");
    return userView(created);
  });
  res.status(201).location(`${req.baseUrl}/${user.id}`).json(user);
});

router.get("/:userId", authorize("users:read"), async (req, res) => {
  res.json(userView(await loadUser(req.params.userId)));
});

router.patch("/:userId", authorize("users:update"), async (req, res) => {
  const data = userInput(req.body);
  const user = await authorizedMutation(req, "users:update", async () => {
    const target = await loadUser(req.params.userId);
    if (data.status === "locked") {
      assertNotSelf(req, target);
      await guardLastSuperAdmin(target);
    }
    target.set(data);
    await target.save();
    return userView(target);
  });
  res.json(user);
});

router.delete("/:userId", authorize("users:delete"), async (req, res) => {
  await authorizedMutation(req, "users:delete", async () => {
    const target = await loadUser(req.params.userId);
    assertNotSelf(req, target);
    await guardLastSuperAdmin(target);
    target.status = "deleted";
    await target.save();
  });
  res.status(204).end();
});

router.get("/:userId/roles", authorize("users:read"), async (req, res) => {
  const target = await loadUser(req.params.userId);
  const data = target.roles.map(roleSummary);
  res.json({ data, meta: { totalItems: data.length } });
});

router.get("/:userId/permissions", authorize("users:read"), async (req, res) => {
  const target = await loadUser(req.params.userId);
  const sources = new Map();
  for (const role of target.roles) {
    for (const code of role.permissions) {
      if (!sources.has(code)) sources.set(code, []);
      sources.get(code).push(roleSummary(role));
    }
  }
  const data = Array.from(sources.keys()).sort().map((code) => ({ code, roles: sources.get(code) }));
  res.json({ data, meta: { totalItems: data.length } });
});

router.put("/:userId/roles/:roleId", authorize("roles:assign"), async (req, res) => {
  await authorizedMutation(req, "roles:assign", async () => {
    const target = await loadUser(req.params.userId);
    const role = await loadRole(req.params.roleId);
    assertMayDelegate(role.permissions, req.permissions);
    if (!target.roles.some(({ id }) => id === role.id)) {
      await User.updateOne({ _id: target._id }, { $addToSet: { roles: role._id } });
    }
  });
  res.status(204).end();
});

router.delete("/:userId/roles/:roleId", authorize("roles:assign"), async (req, res) => {
  await authorizedMutation(req, "roles:assign", async () => {
    const target = await loadUser(req.params.userId);
    assertNotSelf(req, target);
    const role = await loadRole(req.params.roleId);
    assertMayDelegate(role.permissions, req.permissions);
    if (!target.roles.some(({ id }) => id === role.id)) return;
    if (role.code === "super-admin" && role.isSystem) await guardLastSuperAdmin(target);
    await User.updateOne({ _id: target._id }, { $pull: { roles: role._id } });
  });
  res.status(204).end();
});

module.exports = router;
