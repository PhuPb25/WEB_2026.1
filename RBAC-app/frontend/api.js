const TOKEN_KEY = "rbac_token";
const api = axios.create({ baseURL: API_BASE, timeout: 12000 });

function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token && config.url !== "/auth/tokens") config.headers.set("Authorization", `Bearer ${token}`);
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (axios.isCancel(error)) throw error;
    const status = error.response?.status;
    const url = error.config?.url;
    const sentToken = error.config?.headers?.get("Authorization");
    const currentToken = getToken();
    const sameSession = !sentToken || sentToken === `Bearer ${currentToken}`;
    if (status === 401 && url !== "/auth/tokens" && sameSession) {
      clearToken();
      window.dispatchEvent(new Event("rbac:expired"));
    }
    if (status === 403 && url !== "/auth/tokens" && url !== "/me" && sameSession) {
      window.dispatchEvent(new Event("rbac:permissions-changed"));
    }
    const body = error.response?.data?.error;
    throw Object.assign(new Error(body?.message || (status
      ? "Máy chủ trả về lỗi."
      : "Không kết nối được máy chủ. Vui lòng thử lại.")), {
      status, code: body?.code, details: body?.details ?? [],
    });
  }
);

async function listAllRoles(signal) {
  const params = { page: 1, limit: 100, sort: "name" };
  const { data } = await api.get("/roles", { signal, params });
  const roles = [...data.data];
  for (let page = 2; page <= data.meta.totalPages; page += 1) {
    const response = await api.get("/roles", { signal, params: { ...params, page } });
    roles.push(...response.data.data);
  }
  return roles;
}
