const { useCallback, useEffect, useRef, useState } = React;
const roleLabel = { users: "Người dùng", roles: "Vai trò", permissions: "Danh mục quyền" };
const statusLabel = { active: "Hoạt động", locked: "Đã khóa" };
const pageSizes = [5, 10, 20];

function SectionTitle({ title, description, children }) {
  return <div className="section-title">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {children}
  </div>;
}

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true">R</span>
    <span>Quản lý truy cập</span>
  </div>;
}

function Notice({ children, type = "error" }) {
  return children ? <div className={`notice ${type}`} role={type === "error" ? "alert" : "status"}>{children}</div> : null;
}

function Field({ label, error, children }) {
  const id = React.useId();
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    {React.cloneElement(children, { id, "aria-invalid": Boolean(error), "aria-describedby": error ? `${id}-error` : undefined })}
    {error && <small id={`${id}-error`} className="field-error">{error}</small>}
  </div>;
}

function Modal({ title, busy, onClose, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);
  return <dialog ref={dialog} aria-label={title} onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <div className="modal-heading">
      <h2>{title}</h2>
      <button className="icon-button" type="button" aria-label="Đóng" disabled={busy} onClick={onClose}>×</button>
    </div>
    {children}
  </dialog>;
}

function ModalActions({ busy, onClose, label = "Lưu", danger = false }) {
  return <div className="modal-actions">
    <button type="button" className="button" disabled={busy} onClick={onClose}>Hủy</button>
    <button type="submit" className={`button ${danger ? "danger" : "primary"}`} disabled={busy}>
      {busy ? "Đang gửi…" : label}
    </button>
  </div>;
}

function Login({ onLogin, sessionMessage }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onLogin(form.email.trim().toLowerCase(), form.password);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return <main className="login-layout">
    <section className="login-aside">
      <Brand />
      <div>
        <h1>Quản lý người dùng và phân quyền</h1>
        <p>Tra cứu tài khoản, quản lý vai trò và kiểm tra quyền truy cập.</p>
      </div>
    </section>
    <section className="login-main">
      <form onSubmit={submit} className="login-form">
        <h2>Đăng nhập</h2>
        <Notice>{error || sessionMessage}</Notice>
        <Field label="Email"><input type="email" required autoComplete="username" value={form.email}
          onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
        <Field label="Mật khẩu"><input type="password" required autoComplete="current-password" value={form.password}
          onChange={(event) => setForm({ ...form, password: event.target.value })} /></Field>
        <button className="button primary" type="submit" disabled={busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</button>
      </form>
    </section>
  </main>;
}

function App() {
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
  const [tab, setTab] = useState("users");
  const [notice, setNotice] = useState(null);
  const [sessionMessage, setSessionMessage] = useState("");
  const refresh = useRef(null);

  const notify = useCallback((message, type = "success") => setNotice({ message, type }), []);
  const reloadMe = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    refresh.current?.abort();
    const controller = new AbortController();
    refresh.current = controller;
    try {
      const { data } = await api.get("/me", { signal: controller.signal });
      if (token === getToken() && !controller.signal.aborted) setMe(data);
    } catch (error) {
      if (!axios.isCancel(error) && error.status !== 401) throw error;
    }
  }, []);

  useEffect(() => {
    const expired = () => {
      refresh.current?.abort();
      setMe(null);
      setNotice(null);
      setSessionMessage("Phiên đăng nhập đã hết hạn.");
    };
    async function syncPermissions() {
      try { await reloadMe(); } catch (error) { notify(error.message, "error"); }
    }
    async function restoreSession() {
      try {
        await reloadMe();
      } catch (error) {
        clearToken();
        setSessionMessage(error.message);
      } finally {
        setLoading(false);
      }
    }
    window.addEventListener("rbac:expired", expired);
    window.addEventListener("rbac:permissions-changed", syncPermissions);
    void restoreSession();
    return () => {
      refresh.current?.abort();
      window.removeEventListener("rbac:expired", expired);
      window.removeEventListener("rbac:permissions-changed", syncPermissions);
    };
  }, [reloadMe, notify]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(id);
  }, [notice]);

  async function login(email, password) {
    setSessionMessage("");
    const { data } = await api.post("/auth/tokens", { grantType: "password", email, password });
    sessionStorage.setItem(TOKEN_KEY, data.accessToken);
    try {
      await reloadMe();
      setTab("users");
    } catch (error) {
      clearToken();
      throw error;
    }
  }

  function logout() {
    refresh.current?.abort();
    clearToken();
    setMe(null);
    setNotice(null);
    setSessionMessage("");
  }

  if (loading) return <p className="startup" role="status">Đang kiểm tra phiên đăng nhập…</p>;
  if (!me) return <Login onLogin={login} sessionMessage={sessionMessage} />;

  const permissions = new Set(me.permissions);
  const tabs = [
    { id: "users", label: "Người dùng", allowed: permissions.has("users:read") },
    { id: "roles", label: "Vai trò", allowed: permissions.has("roles:read") },
    { id: "profile", label: "Hồ sơ của tôi", allowed: true },
  ].filter(({ allowed }) => allowed);
  const currentTab = tabs.some(({ id }) => id === tab) ? tab : tabs[0].id;

  return <div className="workspace">
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Điều hướng chính">
        {tabs.map(({ id, label }) => <button key={id} type="button" aria-current={id === currentTab ? "page" : undefined}
          onClick={() => setTab(id)}>{label}</button>)}
      </nav>
    </aside>
    <div className="workspace-main">
      <header className="account">
        <div className="account-avatar" aria-hidden="true">{me.fullName.trim().split(/\s+/).at(-1)[0].toUpperCase()}</div>
        <div className="account-identity"><strong>{me.fullName}</strong><span>{me.email}</span></div>
        <div className="account-roles"><Badges roles={me.roles} /></div>
        <button className="button" type="button" onClick={logout}>Đăng xuất</button>
      </header>
      <main className="content">
        {currentTab === "users" && <UsersPage me={me} permissions={permissions} notify={notify} reloadMe={reloadMe} />}
        {currentTab === "roles" && <RolesPage permissions={permissions} notify={notify} reloadMe={reloadMe} />}
        {currentTab === "profile" && <Profile me={me} />}
      </main>
    </div>
    {notice && <div className="toast"><Notice type={notice.type}>{notice.message}</Notice></div>}
  </div>;
}

function Profile({ me }) {
  return <>
    <SectionTitle title="Hồ sơ của tôi" description="Thông tin tài khoản, vai trò và quyền hiệu lực." />
    <section className="surface profile">
      <dl>
        <dt>Họ tên</dt><dd>{me.fullName}</dd>
        <dt>Email</dt><dd>{me.email}</dd>
        <dt>Số điện thoại</dt><dd>{me.phone || "Chưa cung cấp"}</dd>
        <dt>Vai trò</dt><dd><Badges roles={me.roles} /></dd>
      </dl>
      <h2>Quyền hiệu lực</h2>
      {me.permissions.length
        ? <div className="badge-list">{me.permissions.map((code) => <code className="badge" key={code}>{code}</code>)}</div>
        : <p className="muted">Tài khoản chưa có quyền hiệu lực.</p>}
    </section>
  </>;
}

function Badges({ roles }) {
  return <div className="badge-list">{roles.map((role) => <span key={role.id} className="badge">{role.name}</span>)}</div>;
}

function useFilters() {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  useEffect(() => {
    const normalized = input.trim();
    const next = normalized.length >= 2 ? normalized : "";
    if (next === query) return;
    const timer = setTimeout(() => {
      setQuery(next);
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [input, query]);
  return { input, setInput, query, page, setPage, limit, setLimit };
}

function useListing(path, filters, params) {
  const { page, limit, setPage } = filters;
  const query = new URLSearchParams({ page, limit, ...params }).toString();
  const [state, setState] = useState({ data: [], meta: null, loading: true, error: "" });
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setState((previous) => ({ ...previous, loading: true, error: "" }));
      try {
        const { data: result } = await api.get(`${path}?${query}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, result.meta.totalPages);
        if (page > lastPage) setPage(lastPage);
        else setState({ ...result, loading: false, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) setState({ data: [], meta: null, loading: false, error: error.message });
      }
    }
    void load();
    return () => controller.abort();
  }, [path, query, revision, page, setPage]);
  return { ...state, refresh };
}

function Search({ filters, placeholder }) {
  return <label className="field search">
    <span>Tìm kiếm</span>
    <input type="search" value={filters.input} placeholder={placeholder} onChange={(event) => filters.setInput(event.target.value)} />
  </label>;
}

function Pager({ filters, listing }) {
  const { page, setPage, limit, setLimit } = filters;
  const total = listing.meta?.totalItems ?? 0;
  const lastPage = Math.max(1, listing.meta?.totalPages ?? 1);
  return <div className="pager">
    <label className="page-size"><span>Dòng mỗi trang</span><select value={limit} onChange={(event) => {
      setLimit(Number(event.target.value));
      setPage(1);
    }}>{pageSizes.map((size) => <option key={size}>{size}</option>)}</select></label>
    <span className="muted" aria-live="polite">Tổng {total}</span>
    <div className="pager-controls">
      <button className="button" disabled={page <= 1 || listing.loading} onClick={() => setPage(page - 1)}>Trước</button>
      <span className="muted">Trang {page}/{lastPage}</span>
      <button className="button" disabled={page >= lastPage || listing.loading} onClick={() => setPage(page + 1)}>Sau</button>
    </div>
  </div>;
}

function useCatalog(allowed, path, loadRoles = false) {
  const [state, setState] = useState({ data: [], loading: allowed, error: "" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    async function load() {
      setState((previous) => ({ ...previous, loading: true, error: "" }));
      try {
        const data = loadRoles
          ? await listAllRoles(controller.signal)
          : (await api.get(path, { signal: controller.signal })).data.data;
        if (!controller.signal.aborted) setState({ data, loading: false, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) setState({ data: [], loading: false, error: error.message });
      }
    }
    void load();
    return () => controller.abort();
  }, [allowed, path, loadRoles, revision]);
  const current = allowed ? state : { data: [], loading: false, error: "" };
  return { ...current, refresh: () => setRevision((value) => value + 1) };
}

function ListingMessage({ listing, empty, columns }) {
  if (listing.data.length && !listing.error) return null;
  return <tr><td colSpan={columns} className="table-message">
    {listing.loading ? "Đang tải…" : listing.error
      ? <><Notice>{listing.error}</Notice><button className="button" onClick={listing.refresh}>Thử lại</button></>
      : empty}
  </td></tr>;
}

function UsersPage({ me, permissions, notify, reloadMe }) {
  const filters = useFilters();
  const [status, setStatus] = useState("");
  const [roleId, setRoleId] = useState("");
  const [sort, setSort] = useState("-createdAt");
  const [dialog, setDialog] = useState(null);
  const canReadRoles = permissions.has("roles:read");
  const canAssign = canReadRoles && permissions.has("roles:assign");
  const roles = useCatalog(canReadRoles, "/roles", true);
  const listing = useListing("/users", filters, {
    sort, ...(filters.query && { q: filters.query }), ...(status && { status }),
    ...(canReadRoles && roleId && { roleId }),
  });

  function selectFilter(setValue, value) {
    setValue(value);
    filters.setPage(1);
  }

  async function complete(message, userId) {
    listing.refresh();
    setDialog(null);
    notify(message);
    if (me.id === userId) {
      try { await reloadMe(); } catch (error) { notify(error.message, "error"); }
    }
  }

  return <>
    <SectionTitle title="Người dùng" description="Tìm kiếm tài khoản, cập nhật thông tin và quản lý vai trò.">
      {permissions.has("users:create") && <button className="button primary" onClick={() => setDialog({ type: "create" })}>+ Thêm người dùng</button>}
    </SectionTitle>
    <section className="surface">
      <div className="filters">
        <Search filters={filters} placeholder="Họ tên hoặc email" />
        <Field label="Trạng thái"><select value={status} onChange={(event) => selectFilter(setStatus, event.target.value)}>
          <option value="">Tất cả</option><option value="active">Hoạt động</option><option value="locked">Đã khóa</option>
        </select></Field>
        {canReadRoles && <Field label="Vai trò"><select disabled={roles.loading} value={roleId}
          onChange={(event) => selectFilter(setRoleId, event.target.value)}>
          <option value="">Tất cả</option>
          {roles.data.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
        </select></Field>}
        <Field label="Sắp xếp"><select value={sort} onChange={(event) => selectFilter(setSort, event.target.value)}>
          <option value="-createdAt">Mới nhất</option><option value="fullName">Họ tên A–Z</option>
          <option value="email">Email A–Z</option><option value="-lastLoginAt">Đăng nhập gần nhất</option>
        </select></Field>
      </div>
      {roles.error && <div className="surface-alert"><Notice>{roles.error}</Notice><button className="button" onClick={roles.refresh}>Tải lại vai trò</button></div>}
      <div className="table-scroll" aria-busy={listing.loading}>
        <table>
          <thead><tr><th scope="col">STT</th><th scope="col">Họ tên</th><th scope="col">Email</th>
            <th scope="col">Vai trò</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead>
          <tbody>
            <ListingMessage listing={listing} empty="Không tìm thấy người dùng phù hợp." columns={6} />
            {listing.data.map((user, index) => {
              const own = me.id === user.id;
              return <tr key={user.id}>
                <td className="muted">{((listing.meta?.page ?? filters.page) - 1) * filters.limit + index + 1}</td>
                <th scope="row">{user.fullName}{own && <span className="muted"> (bạn)</span>}</th>
                <td>{user.email}</td><td><Badges roles={user.roles} /></td>
                <td><span className={`status ${user.status}`}>{statusLabel[user.status]}</span></td>
                <td><div className="row-actions">
                  {permissions.has("users:update") && <>
                    <button className="button small" onClick={() => setDialog({ type: "edit", user })}>Sửa</button>
                    <button className="button small" disabled={own || listing.loading}
                      onClick={() => setDialog({ type: "status", user })}>{user.status === "locked" ? "Mở khóa" : "Khóa"}</button>
                  </>}
                  {canAssign && <button className="button small" disabled={roles.loading || Boolean(roles.error)}
                    onClick={() => setDialog({ type: "assign", user })}>Vai trò</button>}
                  {permissions.has("users:delete") && <button className="button small text-danger" disabled={own || listing.loading}
                    onClick={() => setDialog({ type: "delete", user })}>Xóa</button>}
                </div></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <Pager filters={filters} listing={listing} />
    </section>
    {["create", "edit"].includes(dialog?.type) && <UserModal user={dialog.user} roles={roles.data}
      canAssign={canAssign} permissions={permissions} onClose={() => setDialog(null)} onComplete={complete} refresh={listing.refresh} />}
    {dialog?.type === "assign" && <AssignmentModal user={dialog.user} own={me.id === dialog.user.id}
      roles={roles.data} permissions={permissions} onClose={() => setDialog(null)}
      onComplete={complete} refresh={listing.refresh} />}
    {["status", "delete"].includes(dialog?.type) && <UserAction dialog={dialog} onClose={() => setDialog(null)}
      onComplete={complete} refresh={listing.refresh} />}
  </>;
}

function apiErrors(error) {
  const fields = Object.fromEntries(error.details?.map(({ field, message }) => [field, message]) ?? []);
  if (error.code === "EMAIL_ALREADY_EXISTS") fields.email = error.message;
  return { fields, message: Object.keys(fields).length ? "" : error.message };
}

function RoleOptions({ roles, selected, onToggle, permissions, own = false, original = new Set() }) {
  return <fieldset className="option-group">
    <legend>Vai trò</legend>
    {roles.length ? roles.map((role) => {
      const exceeds = role.permissions.some((permission) => !permissions.has(permission));
      const disabled = exceeds || (own && original.has(role.id));
      return <label className="check-option" key={role.id}>
        <input type="checkbox" checked={selected.has(role.id)} disabled={disabled} onChange={() => onToggle(role.id)} />
        <span>{role.name} <small>{role.permissions.length} quyền
          {exceeds ? " · Vượt quá quyền của bạn" : disabled ? " · Vai trò hiện tại của bạn" : ""}</small></span>
      </label>;
    }) : <p className="muted">Chưa có vai trò khả dụng.</p>}
  </fieldset>;
}

function toggleSet(set, value) {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

function UserModal({ user, roles, canAssign, permissions, onClose, onComplete, refresh }) {
  const initial = { email: user?.email ?? "", fullName: user?.fullName ?? "", phone: user?.phone ?? "", password: "" };
  const [form, setForm] = useState(initial);
  const [selected, setSelected] = useState(new Set());
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState("");
  const [busy, setBusy] = useState(false);

  function change(event) {
    const { name, value } = event.target;
    setForm({ ...form, [name]: value });
    setErrors({ ...errors, [name]: "" });
  }

  async function save(event) {
    event.preventDefault();
    const data = { email: form.email.trim().toLowerCase(), fullName: form.fullName.trim(), phone: form.phone.trim() || null };
    const problems = {};
    if (!/^\S+@\S+\.\S+$/.test(data.email)) problems.email = "Nhập email hợp lệ.";
    if (data.fullName.length < 2 || data.fullName.length > 100) problems.fullName = "Nhập họ tên từ 2 đến 100 ký tự.";
    if (data.phone && !/^\+[1-9]\d{7,14}$/.test(data.phone)) problems.phone = "Dùng định dạng quốc tế, ví dụ +84912345678.";
    if (!user && !/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(form.password)) {
      problems.password = "Nhập ít nhất 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt.";
    } else if (!user && new TextEncoder().encode(form.password).length > 72) {
      problems.password = "Mật khẩu tối đa 72 byte.";
    }
    setErrors(problems);
    setGeneral("");
    if (Object.keys(problems).length) return;

    setBusy(true);
    try {
      if (user) {
        const changes = Object.fromEntries(Object.entries(data).filter(([field, value]) => value !== user[field]));
        if (Object.keys(changes).length) await api.patch(`/users/${user.id}`, changes);
        await onComplete("Đã cập nhật người dùng.", user.id);
      } else {
        await api.post("/users", { ...data, password: form.password, ...(canAssign && { roleIds: [...selected] }) });
        await onComplete("Đã thêm người dùng.");
      }
    } catch (error) {
      const outcome = apiErrors(error);
      setErrors(outcome.fields);
      setGeneral(outcome.message);
      if (error.status === 404) refresh();
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={user ? "Sửa người dùng" : "Thêm người dùng"} busy={busy} onClose={onClose}>
    <form className="modal-form" onSubmit={save} noValidate>
      <Notice>{general}</Notice>
      <Field label="Email" error={errors.email}><input type="email" name="email" value={form.email} onChange={change} required /></Field>
      <Field label="Họ tên" error={errors.fullName}><input name="fullName" value={form.fullName} onChange={change} required /></Field>
      <Field label="Số điện thoại" error={errors.phone}><input type="tel" name="phone" value={form.phone} onChange={change} /></Field>
      {!user && <Field label="Mật khẩu" error={errors.password}><input type="password" name="password"
        autoComplete="new-password" value={form.password} onChange={change} required /></Field>}
      {!user && canAssign && <RoleOptions roles={roles} selected={selected} permissions={permissions}
        onToggle={(id) => setSelected(toggleSet(selected, id))} />}
      <Notice>{errors.roleIds}</Notice>
      <ModalActions busy={busy} onClose={onClose} />
    </form>
  </Modal>;
}

function AssignmentModal({ user, roles, permissions, own, onClose, onComplete, refresh }) {
  const [original, setOriginal] = useState(() => new Set(user.roles.map(({ id }) => id)));
  const [selected, setSelected] = useState(() => new Set(original));
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState([]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      const operations = [
        ...Array.from(selected).filter((id) => !original.has(id)).map((id) => ({ id, add: true })),
        ...Array.from(original).filter((id) => !selected.has(id)).map((id) => ({ id, add: false })),
      ];
      const results = await Promise.allSettled(operations.map(({ id, add }) => {
        const url = `/users/${user.id}/roles/${id}`;
        return add ? api.put(url) : api.delete(url);
      }));
      const persisted = new Set(original);
      const failures = [];
      results.forEach((result, index) => {
        const { id, add } = operations[index];
        if (result.status === "fulfilled") {
          if (add) persisted.add(id);
          else persisted.delete(id);
        } else {
          const name = roles.find((role) => role.id === id)?.name ?? id;
          failures.push(`${add ? "Gán" : "Gỡ"} ${name}: ${result.reason.message}`);
        }
      });
      if (failures.length) {
        setErrors(failures);
        setOriginal(persisted);
        refresh();
      } else {
        await onComplete("Đã cập nhật vai trò.", user.id);
      }
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={`Vai trò của ${user.fullName}`} busy={busy} onClose={onClose}>
    <form className="modal-form" onSubmit={save}>
      {errors.length > 0 && <Notice><ul>{errors.map((message) => <li key={message}>{message}</li>)}</ul></Notice>}
      <RoleOptions roles={roles} permissions={permissions} original={original} selected={selected} own={own}
        onToggle={(id) => setSelected(toggleSet(selected, id))} />
      <ModalActions busy={busy} onClose={onClose} />
    </form>
  </Modal>;
}

function ConfirmAction({ title, action, label, danger, onClose, onComplete, refresh }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function confirm(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await action();
      await onComplete();
    } catch (failure) {
      setError(failure.message);
      if (failure.status === 404) refresh();
    } finally {
      setBusy(false);
    }
  }
  return <Modal title={title} busy={busy} onClose={onClose}>
    <form className="modal-form" onSubmit={confirm}>
      <p>Bạn có chắc muốn thực hiện thao tác này?</p>
      <Notice>{error}</Notice>
      <ModalActions busy={busy} onClose={onClose} label={label} danger={danger} />
    </form>
  </Modal>;
}

function UserAction({ dialog, onClose, onComplete, refresh }) {
  const { type, user } = dialog;
  const remove = type === "delete";
  const unlocked = user.status === "locked";
  const title = remove ? "Xóa" : unlocked ? "Mở khóa" : "Khóa";
  return <ConfirmAction title={`${title} ${user.fullName}`} label={title} danger={remove || !unlocked}
    action={() => remove ? api.delete(`/users/${user.id}`) : api.patch(`/users/${user.id}`, { status: unlocked ? "active" : "locked" })}
    onClose={onClose} onComplete={() => onComplete(`Đã ${title.toLowerCase()} người dùng.`, user.id)} refresh={refresh} />;
}

function RolesPage({ permissions, notify, reloadMe }) {
  const filters = useFilters();
  const [dialog, setDialog] = useState(null);
  const canListPermissions = permissions.has("permissions:read");
  const catalog = useCatalog(canListPermissions, "/permissions");
  const listing = useListing("/roles", filters, filters.query ? { q: filters.query } : {});

  async function complete(message) {
    setDialog(null);
    listing.refresh();
    notify(message);
    try { await reloadMe(); } catch (error) { notify(error.message, "error"); }
  }

  return <>
    <SectionTitle title="Vai trò" description="Quản lý bộ quyền và xem số người dùng theo vai trò.">
      {permissions.has("roles:create") && <button className="button primary" onClick={() => setDialog({ type: "create" })}>+ Thêm vai trò</button>}
    </SectionTitle>
    <section className="surface">
      <div className="filters"><Search filters={filters} placeholder="Tên hoặc mã vai trò" /></div>
      <div className="table-scroll" aria-busy={listing.loading}>
        <table>
          <thead><tr><th scope="col">Tên vai trò</th><th scope="col">Mã</th><th scope="col">Số quyền</th>
            <th scope="col">Người dùng</th><th scope="col">Loại</th><th scope="col">Thao tác</th></tr></thead>
          <tbody>
            <ListingMessage listing={listing} empty="Không tìm thấy vai trò phù hợp." columns={6} />
            {listing.data.map((role) => <tr key={role.id}>
              <th scope="row"><span>{role.name}</span>{role.description && <small className="muted role-description">{role.description}</small>}</th>
              <td><code>{role.code}</code></td>
              <td>{role.permissions.length ? <details className="role-permissions">
                <summary>{role.permissions.length} quyền</summary>
                <div className="badge-list">{role.permissions.map((code) => <code className="badge" key={code}>{code}</code>)}</div>
              </details> : "0"}</td>
              <td>{role.userCount}</td>
              <td><span className={`badge ${role.isSystem ? "system" : ""}`}>{role.isSystem ? "Hệ thống" : "Tùy chỉnh"}</span></td>
              <td><div className="row-actions">
                {permissions.has("roles:update") && <button className="button small" onClick={() => setDialog({ type: "edit", role })}>Sửa</button>}
                {permissions.has("roles:delete") && !role.isSystem && <button className="button small text-danger"
                  onClick={() => setDialog({ type: "delete", role })}>Xóa</button>}
              </div></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <Pager filters={filters} listing={listing} />
    </section>
    {["create", "edit"].includes(dialog?.type) && <RoleModal role={dialog.role} permissions={permissions} catalog={catalog}
      canListPermissions={canListPermissions} onClose={() => setDialog(null)} onComplete={complete} refresh={listing.refresh} />}
    {dialog?.type === "delete" && <ConfirmAction title={`Xóa vai trò ${dialog.role.name}`} label="Xóa" danger
      action={() => api.delete(`/roles/${dialog.role.id}`)} onClose={() => setDialog(null)}
      onComplete={() => complete("Đã xóa vai trò.")} refresh={listing.refresh} />}
  </>;
}

function RoleModal({ role, permissions, catalog, canListPermissions, onClose, onComplete, refresh }) {
  const [form, setForm] = useState({ code: role?.code ?? "", name: role?.name ?? "", description: role?.description ?? "" });
  const [saved, setSaved] = useState(role);
  const [selected, setSelected] = useState(() => new Set(role?.permissions ?? []));
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState("");
  const [busy, setBusy] = useState(false);
  const groups = Object.groupBy(catalog.data, ({ resource }) => resource);

  function change(event) {
    const { name, value } = event.target;
    setForm({ ...form, [name]: value });
    setErrors({ ...errors, [name]: "" });
  }

  async function save(event) {
    event.preventDefault();
    const name = form.name.trim();
    const code = form.code.trim();
    const description = form.description.trim();
    const invalid = {};
    if (!role && !/^[a-z][a-z0-9-]{2,49}$/.test(code)) invalid.code = "Dùng 3–50 ký tự thường, số hoặc dấu gạch nối, bắt đầu bằng chữ.";
    if (name.length < 2 || name.length > 100) invalid.name = "Nhập tên vai trò từ 2 đến 100 ký tự.";
    setErrors(invalid);
    setGeneral("");
    if (Object.keys(invalid).length) return;

    const next = [...selected];
    setBusy(true);
    try {
      if (!role) {
        await api.post("/roles", { code, name, description, permissions: next });
      } else {
        const path = `/roles/${role.id}`;
        const changes = Object.fromEntries(Object.entries({ name, description }).filter(([key, value]) => value !== saved[key]));
        if (Object.keys(changes).length) {
          const { data } = await api.patch(path, changes);
          setSaved(data);
          refresh();
        }
        const differs = next.length !== saved.permissions.length || next.some((permission) => !saved.permissions.includes(permission));
        if (!role.isSystem && differs) await api.put(`${path}/permissions`, { permissions: next });
      }
      await onComplete(role ? "Đã cập nhật vai trò." : "Đã thêm vai trò.");
    } catch (error) {
      const outcome = apiErrors(error);
      if (error.code === "ROLE_CODE_EXISTS") outcome.fields.code = error.message;
      setErrors(outcome.fields);
      setGeneral(error.code === "ROLE_CODE_EXISTS" ? "" : outcome.message);
      if (error.status === 404) refresh();
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={role ? "Sửa vai trò" : "Thêm vai trò"} busy={busy} onClose={onClose}>
    <form className="modal-form" onSubmit={save} noValidate>
      <Notice>{general}</Notice>
      {!role && <Field label="Mã vai trò" error={errors.code}><input name="code" value={form.code} onChange={change} required /></Field>}
      <Field label="Tên vai trò" error={errors.name}><input name="name" value={form.name} onChange={change} required /></Field>
      <Field label="Mô tả" error={errors.description}><textarea name="description" value={form.description} onChange={change} rows="2" /></Field>
      {canListPermissions && catalog.loading && <p role="status" className="muted">Đang tải danh mục quyền…</p>}
      {canListPermissions && catalog.error && <><Notice>{catalog.error}</Notice><button type="button" className="button"
        disabled={busy} onClick={catalog.refresh}>Tải lại danh mục</button></>}
      {Object.entries(groups).map(([resource, items]) => <fieldset className="option-group" key={resource}>
        <legend>{roleLabel[resource] || resource}</legend>
        {items.map(({ code, description }) => <label className="check-option" key={code}>
          <input type="checkbox" checked={selected.has(code)} disabled={busy || role?.isSystem || !permissions.has(code)}
            onChange={() => setSelected(toggleSet(selected, code))} />
          <span><code>{code}</code><small>{description}</small></span>
        </label>)}
      </fieldset>)}
      <Notice>{errors.permissions}</Notice>
      <ModalActions busy={busy} onClose={onClose} />
    </form>
  </Modal>;
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
