const { Router } = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { authenticate } = require("../middleware/auth");
const { detail, fail, validate, userView } = require("../utils/http");
const { allowBody } = require("../utils/validation");

const router = Router();
const TIMING_HASH = "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

router.post("/auth/tokens", async (req, res) => {
  const errors = allowBody(req.body, ["grantType", "email", "password"]);
  const { grantType, email, password } = req.body;
  if (grantType !== "password") errors.push(detail("grantType", "INVALID_VALUE", "Dùng grantType password."));
  if (typeof email !== "string" || !email.trim()) errors.push(detail("email", "REQUIRED", "Vui lòng nhập email."));
  if (typeof password !== "string" || !password) errors.push(detail("password", "REQUIRED", "Vui lòng nhập mật khẩu."));
  validate(errors);

  const user = await User.findOne({ email: email.trim().toLowerCase(), status: { $ne: "deleted" } })
    .select("+passwordHash");
  const passwordCorrect = Buffer.byteLength(password, "utf8") <= 72 &&
    await bcrypt.compare(password, user?.passwordHash ?? TIMING_HASH);
  if (!user || !passwordCorrect) fail(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
  if (user.status === "locked") fail(403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");

  const login = await User.updateOne({ _id: user._id, status: "active" }, { $set: { lastLoginAt: new Date() } });
  if (!login.matchedCount) fail(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");

  const { jwtSecret, tokenTtl } = req.app.locals.config;
  const accessToken = jwt.sign({}, jwtSecret, { algorithm: "HS256", subject: String(user._id), expiresIn: tokenTtl });
  res.json({ tokenType: "Bearer", accessToken, expiresIn: tokenTtl });
});

router.get("/me", authenticate, (req, res) => {
  res.json({ ...userView(req.actor), permissions: Array.from(req.permissions).sort() });
});

module.exports = router;
