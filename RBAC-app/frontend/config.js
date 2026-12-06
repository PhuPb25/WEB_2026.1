// Đổi API_BASE ở đây khi trỏ đến một Backend được triển khai riêng hoặc mock server.
const API_BASE = ["localhost", "127.0.0.1"].includes(location.hostname) && location.port === "5500"
  ? `${location.protocol}//${location.hostname}:3001/api/v1`
  : `${location.origin}/api/v1`;
