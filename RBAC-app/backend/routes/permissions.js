const { Router } = require("express");
const Permission = require("../models/Permission");
const { authorize } = require("../middleware/auth");
const { detail, validate, permissionView } = require("../utils/http");

const router = Router();

router.get("/", authorize("permissions:read"), async (req, res) => {
  const { resource } = req.query;
  if (resource !== undefined && (typeof resource !== "string" || !resource.trim())) {
    validate([detail("resource", "INVALID_VALUE", "Tên tài nguyên phải là chuỗi khác rỗng.")], "INVALID_QUERY_PARAMETER");
  }
  const filter = resource === undefined ? {} : { resource: resource.trim() };
  const permissions = await Permission.find(filter).sort({ resource: 1, code: 1 });
  const data = permissions.map(permissionView);
  res.json({ data, meta: { totalItems: data.length } });
});

module.exports = router;
