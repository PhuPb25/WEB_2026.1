require("dotenv").config({ quiet: true });
const path = require("node:path");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const roleRoutes = require("./routes/roles");
const permissionRoutes = require("./routes/permissions");
const { errorHandler, fail } = require("./utils/http");
const { connectDatabase } = require("./utils/database");

function readConfig(env) {
  const jwtSecret = env.JWT_SECRET || "";
  const tokenTtl = Number(env.ACCESS_TOKEN_TTL ?? "3600");
  const port = Number(env.PORT ?? "3001");
  const production = env.NODE_ENV === "production";
  if (Buffer.byteLength(jwtSecret, "utf8") < 32) throw new Error("JWT_SECRET cần tối thiểu 32 byte.");
  if (!Number.isSafeInteger(tokenTtl) || tokenTtl < 1) throw new Error("ACCESS_TOKEN_TTL phải là số giây nguyên dương.");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT không hợp lệ.");
  return {
    port, jwtSecret, tokenTtl, production, mongoUri: env.MONGODB_URI,
    host: env.HOST || (production ? "0.0.0.0" : "127.0.0.1"),
    corsOrigins: new Set((env.CORS_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean)),
  };
}

function createApp(config) {
  const app = express();
  app.disable("x-powered-by");
  app.locals.config = config;
  app.get("/healthz", (req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ status: ready ? "ok" : "unavailable" });
  });

  const api = express.Router();
  api.use(cors({
    origin: (origin, callback) => callback(null, Boolean(origin && config.corsOrigins.has(origin))),
    allowedHeaders: ["Authorization", "Content-Type"],
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    exposedHeaders: ["Location"],
  }));
  api.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  api.use(express.json({ limit: "64kb", strict: false }));
  api.use(authRoutes);
  api.use("/users", userRoutes);
  api.use("/roles", roleRoutes);
  api.use("/permissions", permissionRoutes);
  api.use(() => fail(404, "ENDPOINT_NOT_FOUND", "Không tìm thấy endpoint."));
  app.use("/api/v1", api);

  app.use(express.static(path.join(__dirname, "../frontend")));
  app.use(() => fail(404, "ENDPOINT_NOT_FOUND", "Không tìm thấy endpoint."));
  app.use(errorHandler);
  return app;
}

async function main() {
  const config = readConfig(process.env);
  await connectDatabase(config.mongoUri, config.production);
  const server = createApp(config).listen(config.port, config.host, () => {
    console.log(`RBAC đang chạy tại http://${config.host}:${config.port}`);
  });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      server.close(async () => {
        await mongoose.disconnect();
      });
    });
  }
}

async function start() {
  try {
    await main();
  } catch (error) {
    console.error("Không thể khởi động Backend.", error.message);
    await mongoose.disconnect();
    process.exitCode = 1;
  }
}

if (require.main === module) void start();
module.exports = { createApp, readConfig };
