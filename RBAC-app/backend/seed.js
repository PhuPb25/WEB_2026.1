require("dotenv").config({ quiet: true });
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");
const { connectDatabase, serializeMutation } = require("./utils/database");
const { passwordIssue } = require("./utils/validation");

const catalog = {
  "users:read": "Xem danh sách và chi tiết người dùng",
  "users:create": "Tạo người dùng",
  "users:update": "Cập nhật hoặc khóa người dùng",
  "users:delete": "Xóa mềm người dùng",
  "roles:read": "Xem vai trò và quyền",
  "roles:create": "Tạo vai trò",
  "roles:update": "Cập nhật vai trò và bộ quyền",
  "roles:delete": "Xóa vai trò",
  "roles:assign": "Gán và gỡ vai trò",
  "permissions:read": "Xem danh mục quyền",
};
const read = ["users:read", "roles:read", "permissions:read"];
const roleDefinitions = [
  ["super-admin", "Quản trị viên tối cao", Object.keys(catalog), true],
  ["user-manager", "Quản lý người dùng", [...read, "users:create", "users:update", "roles:assign"], true],
  ["auditor", "Kiểm toán viên", read, true],
  ["member", "Thành viên", [], true],
  ["tro-giang", "Trợ giảng", ["users:read", "roles:read"], false],
];

function demoUsers(env) {
  const password = (role) => {
    const variable = `SEED_${role}_PASSWORD`;
    const value = env[variable] || (env.NODE_ENV === "production" ? "" : env.SEED_DEMO_PASSWORD);
    if (passwordIssue(value)) throw new Error(`${variable} cần một mật khẩu mạnh, tối đa 72 byte.`);
    return value;
  };
  return [
    ["member-bao@example.test", "Lê Gia Bảo", ["member"], password("MEMBER")],
    ["member-ha@example.test", "Nguyễn Thu Hà", ["member"], password("MEMBER")],
    ["member-an@example.test", "Nguyễn Văn An", ["member", "tro-giang"], password("MEMBER")],
    ["member-linh@example.test", "Phạm Khánh Linh", ["member"], password("MEMBER")],
    ["member-nam@example.test", "Đỗ Hoàng Nam", ["member"], password("MEMBER")],
    ["member-mai@example.test", "Nguyễn Thanh Mai", ["member"], password("MEMBER")],
    ["member-trang@example.test", "Trần Huyền Trang", ["member"], password("MEMBER")],
    ["member@example.test", "Vũ Đức Minh", ["member"], password("MEMBER")],
    [env.SEED_AUDITOR_EMAIL || "auditor@example.test", env.SEED_AUDITOR_NAME || "Hoàng Kiểm An",
      ["auditor"], password("AUDITOR")],
    [env.SEED_MANAGER_EMAIL || "manager@example.test", env.SEED_MANAGER_NAME || "Phạm Minh Quân",
      ["user-manager"], password("MANAGER")],
    [env.SEED_ADMIN_EMAIL || "admin@example.test", env.SEED_ADMIN_NAME || "Quản trị viên demo",
      ["super-admin"], password("ADMIN")],
  ];
}

async function seed(env = process.env, { onlyEmpty = false } = {}) {
  if (onlyEmpty && await User.exists({})) return false;

  const users = demoUsers(env);
  const hashes = new Map();
  for (const [, , , plain] of users) {
    if (!hashes.has(plain)) hashes.set(plain, await bcrypt.hash(plain, 10));
  }

  return serializeMutation(async () => {
    if (onlyEmpty && await User.exists({})) return false;

    for (const [code, description] of Object.entries(catalog)) {
      const [resource, action] = code.split(":");
      await Permission.updateOne({ code }, { $setOnInsert: { resource, action, description } }, { upsert: true });
    }

    const roles = new Map();
    for (const [code, name, permissions, isSystem] of roleDefinitions) {
      const role = await Role.findOneAndUpdate(
        { code }, { $setOnInsert: { name, permissions, isSystem } },
        { upsert: true, returnDocument: "after", overwriteImmutable: true }
      );
      roles.set(code, role._id);
    }

    for (const [rawEmail, fullName, codes, plain] of users) {
      const email = rawEmail.trim().toLowerCase();
      if (await User.exists({ email })) continue;
      await User.create({
        email, fullName, roles: codes.map((code) => roles.get(code)), passwordHash: hashes.get(plain),
      });
    }
    return true;
  });
}

async function main() {
  const onlyEmpty = process.argv.includes("--once");
  try {
    await connectDatabase(process.env.MONGODB_URI, onlyEmpty || process.env.NODE_ENV === "production");
    const seeded = await seed(process.env, { onlyEmpty });
    console.log(seeded
      ? "Seed hoàn tất. Các tài khoản đã tồn tại được giữ nguyên."
      : "Cơ sở dữ liệu đã có người dùng. Bỏ qua khởi tạo.");
  } catch (error) {
    console.error("Seed thất bại.", error.name, error.code ?? "");
    if (error.message.startsWith("SEED_")) console.error(error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) void main();
module.exports = { seed };
