import React, { useState, useEffect, useContext, useMemo, useCallback } from 'react';
import Toast from '../components/Toast';
import PasswordInput from '../components/PasswordInput';
import ErrorPopup from '../components/ErrorPopup';
import { textOnly } from '../utils/inputFilters';
import { apiRequest } from '../utils/api';
import { AuthContext } from '../context/AuthContext';
import { NAV_GROUPS } from '../components/AdminSidebar';

const ROLE_COLORS = {
  SUPER_ADMIN: { bg: '#fef3c7', fg: '#92400e' },
  ADMIN: { bg: '#fef3c7', fg: '#92400e' },
  HR_ADMIN: { bg: '#e0e7ff', fg: '#3730a3' },
  HR_USER: { bg: '#e0f2fe', fg: '#075985' },
  COMMITTEE_MEMBER: { bg: '#dcfce7', fg: '#166534' }
};
const STATUS_COLORS = {
  ACTIVE: { bg: '#dcfce7', fg: '#166534' },
  INACTIVE: { bg: '#f1f5f9', fg: '#475569' },
  SUSPENDED: { bg: '#fee2e2', fg: '#991b1b' }
};

const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateTime = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function Badge({ colors, children }) {
  return <span className="ap-pill" style={{ background: colors.bg, color: colors.fg }}>{children}</span>;
}

function AdminUsers() {
  const { user: me, can } = useContext(AuthContext);
  const canManage = can('users.manage');

  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [catalog, setCatalog] = useState({ roles: [], permissions: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState(null); // user being edited
  const [detail, setDetail] = useState(null);   // { user, activity }
  const [secret, setSecret] = useState(null);   // { email, password } shown once after a reset

  const flash = (msg) => { setSuccess(msg); setError(''); };
  const fail = (err, fallback) => { setError(err?.message || fallback); setSuccess(''); };

  const loadUsers = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      if (statusFilter) params.set('status', statusFilter);
      setUsers((await apiRequest(`/admin/users?${params}`)) || []);
    } catch (err) {
      fail(err, 'Failed to load staff accounts.');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter]);

  const loadCatalog = useCallback(async () => {
    try { setCatalog(await apiRequest('/admin/rbac/roles')); } catch (err) { fail(err, 'Failed to load roles.'); }
  }, []);

  useEffect(() => {
    const t = setTimeout(loadUsers, 250);
    return () => clearTimeout(t);
  }, [loadUsers]);
  useEffect(() => { loadCatalog(); }, [loadCatalog]);

  const roleLabel = useMemo(() => Object.fromEntries(catalog.roles.map((r) => [r.key, r.label])), [catalog]);
  const assignable = catalog.roles.filter((r) => r.assignable);

  async function act(fn, okMsg, failMsg) {
    try {
      const result = await fn();
      flash(okMsg(result));
      await Promise.all([loadUsers(), loadCatalog()]);
      return result;
    } catch (err) {
      fail(err, failMsg);
      return null;
    }
  }

  const setStatus = (u, status) => {
    if (status !== 'ACTIVE' && !window.confirm(`${status === 'SUSPENDED' ? 'Suspend' : 'Deactivate'} ${u.admin?.name || u.email}? They will be signed out of the portal immediately.`)) return;
    act(() => apiRequest(`/admin/users/${u.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
      () => `Account ${status.toLowerCase()}.`, 'Failed to update status.');
  };

  const changeRole = (u, role) => {
    if (role === u.role) return;
    if (!window.confirm(`Change ${u.admin?.name || u.email} from ${roleLabel[u.role] || u.role} to ${roleLabel[role]}? Their access changes immediately.`)) return;
    act(() => apiRequest(`/admin/users/${u.id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
      () => `Role changed to ${roleLabel[role]}.`, 'Failed to change role.');
  };

  const resetPassword = async (u) => {
    if (!window.confirm(`Generate a new password for ${u.email}? The old password stops working immediately.`)) return;
    const res = await act(() => apiRequest(`/admin/users/${u.id}/reset-password`, { method: 'POST', body: JSON.stringify({}) }),
      () => 'Password reset.', 'Failed to reset password.');
    if (res?.temporaryPassword) setSecret({ email: u.email, password: res.temporaryPassword });
  };

  const deleteAccount = async (u) => {
    const typed = window.prompt(`PERMANENTLY delete ${u.admin?.name || u.email}? This cannot be undone (an audit entry is kept).

Type the email ${u.email} to confirm:`);
    if (typed === null) return;
    await act(() => apiRequest(`/admin/users/${u.id}`, { method: 'DELETE', body: JSON.stringify({ confirmEmail: typed }) }),
      (r) => r?.message || 'Account deleted.', 'Failed to delete account.');
  };

  const resetTwoFactor = async (u) => {
    if (!window.confirm(`Turn off two-factor authentication for ${u.email}? They will have to set it up again at next sign-in.`)) return;
    await act(() => apiRequest(`/admin/users/${u.id}/reset-2fa`, { method: 'POST', body: JSON.stringify({}) }),
      () => `Two-factor authentication was reset for ${u.email}.`, 'Failed to reset two-factor authentication.');
  };

  const openDetail = async (u) => {
    setDetail({ user: u, activity: null });
    try {
      const activity = await apiRequest(`/admin/users/${u.id}/activity`);
      setDetail({ user: u, activity });
    } catch { setDetail({ user: u, activity: { lastLogin: null, recent: [] } }); }
  };

  const legacyCount = users.filter((u) => u.role === 'ADMIN').length;

  return (
    <div>
      <div className="ap-head">
        <div>
          <h2>Users &amp; Roles</h2>
          <p>Control who can sign in to the HR console and exactly what each role is allowed to do.</p>
        </div>
        {canManage && tab === 'users' && (
          <button className="ap-btn solid" onClick={() => setCreateOpen(true)}>+ Add staff account</button>
        )}
      </div>

      <ErrorPopup message={error} onClose={() => setError('')} />
      <Toast message={success} onClose={() => setSuccess('')} />
      {!canManage && <div className="ap-alert" style={{ background: '#f1f5f9', color: '#475569' }}>You can view staff accounts, but only a Super Administrator can change them.</div>}
      {canManage && legacyCount > 0 && (
        <div className="ap-alert" style={{ background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a' }}>
          {legacyCount} account{legacyCount > 1 ? 's use' : ' uses'} the legacy &ldquo;Administrator&rdquo; role. It has full Super Administrator rights &mdash; re-assign {legacyCount > 1 ? 'them' : 'it'} to a specific role below.
        </div>
      )}

      <div className="ap-tabs">
        <button className={`ap-tab${tab === 'users' ? ' active' : ''}`} onClick={() => setTab('users')}>Staff accounts ({users.length})</button>
        <button className={`ap-tab${tab === 'roles' ? ' active' : ''}`} onClick={() => setTab('roles')}>Roles &amp; permissions</button>
      </div>

      {tab === 'users' && (
        <>
          <div className="ap-toolbar">
            <input type="text" placeholder="Search name or email…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ flex: 1, maxWidth: 320 }} />
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">All roles</option>
              {catalog.roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </div>

          <div className="ap-card" style={{ padding: 8 }}>
            <div className="ap-table-wrap">
              <table>
                <thead>
                  <tr><th>User</th><th>Role</th><th>Status</th><th>Created</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
                </thead>
                <tbody>
                  {loading && <tr><td colSpan={5} style={{ color: '#64748b' }}>Loading…</td></tr>}
                  {!loading && users.length === 0 && <tr><td colSpan={5} style={{ color: '#64748b' }}>No staff accounts match these filters.</td></tr>}
                  {users.map((u) => {
                    const isMe = u.id === me?.id;
                    return (
                      <tr key={u.id}>
                        <td>
                          <button onClick={() => openDetail(u)} style={{ all: 'unset', cursor: 'pointer' }}>
                            <div style={{ fontWeight: 700 }}>{u.admin?.name || 'Staff account'}{u.admin?.tag && <span className="ap-pill" style={{ marginLeft: 8, background: '#ede9fe', color: '#5b21b6' }}>{u.admin.tag}</span>}{isMe && <span className="ap-pill" style={{ marginLeft: 8 }}>You</span>}</div>
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{u.email}</div>
                          </button>
                          <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            <span className="ap-pill" style={u.totpEnabled ? { background: '#d1fae5', color: '#065f46' } : { background: '#f1f5f9', color: '#64748b' }}>2FA {u.totpEnabled ? 'on' : 'off'}</span>
                            {u.mustChangePassword && <span className="ap-pill" style={{ background: '#fef3c7', color: '#92400e' }}>Temporary password</span>}
                          </div>
                        </td>
                        <td>
                          {canManage && !isMe ? (
                            <select value={u.role} onChange={(e) => changeRole(u, e.target.value)} style={{ padding: '6px 10px', fontSize: '0.8rem' }}>
                              {u.role === 'ADMIN' && <option value="ADMIN" disabled>Administrator (legacy)</option>}
                              {assignable.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                            </select>
                          ) : (
                            <Badge colors={ROLE_COLORS[u.role] || ROLE_COLORS.HR_USER}>{roleLabel[u.role] || u.role}</Badge>
                          )}
                        </td>
                        <td><Badge colors={STATUS_COLORS[u.status] || STATUS_COLORS.ACTIVE}>{u.status}</Badge></td>
                        <td style={{ color: '#64748b' }}>{fmtDate(u.createdAt)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button className="ap-btn sm ghost" onClick={() => openDetail(u)}>Details</button>
                          {canManage && (
                            <>
                              {' '}<button className="ap-btn sm ghost" onClick={() => setEditing(u)}>Edit</button>
                              {' '}<button className="ap-btn sm ghost" onClick={() => resetPassword(u)}>Reset password</button>
                              {u.totpEnabled && <>{' '}<button className="ap-btn sm ghost" onClick={() => resetTwoFactor(u)}>Reset 2FA</button></>}
                              {!isMe && (u.status === 'ACTIVE'
                                ? <>{' '}<button className="ap-btn sm danger" onClick={() => setStatus(u, 'INACTIVE')}>Deactivate</button></>
                                : <>{' '}<button className="ap-btn sm solid" onClick={() => setStatus(u, 'ACTIVE')}>Reactivate</button></>)}
                              {!isMe && u.status === 'ACTIVE' && <>{' '}<button className="ap-btn sm danger" onClick={() => setStatus(u, 'SUSPENDED')}>Suspend</button></>}
                              {!isMe && <>{' '}<button className="ap-btn sm danger" onClick={() => deleteAccount(u)}>Delete</button></>}
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'roles' && <RolesTab catalog={catalog} />}

      {createOpen && (
        <CreateModal
          roles={assignable}
          permissionCatalog={catalog.permissions}
          onClose={() => setCreateOpen(false)}
          onCreate={async (form) => {
            const ok = await act(() => apiRequest('/admin/users', { method: 'POST', body: JSON.stringify(form) }),
              () => 'Staff account created.', 'Failed to create account.');
            if (ok) setCreateOpen(false);
          }}
        />
      )}

      {editing && (
        <EditModal
          user={editing}
          onClose={() => setEditing(null)}
          onSave={async (form) => {
            const ok = await act(() => apiRequest(`/admin/users/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) }),
              () => 'Account updated.', 'Failed to update account.');
            if (ok) setEditing(null);
          }}
        />
      )}

      {detail && <DetailModal detail={detail} roleLabel={roleLabel} onClose={() => setDetail(null)} />}

      {secret && (
        <div className="ap-modal-bg" onClick={() => setSecret(null)}>
          <div className="ap-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Temporary password</h3>
            <p style={{ color: '#64748b', fontSize: '0.88rem' }}>Share this with <b>{secret.email}</b> over a secure channel. It is shown only once.</p>
            <code style={{ display: 'block', padding: 14, background: '#f1f5f9', borderRadius: 12, fontSize: '1.05rem', letterSpacing: 1, userSelect: 'all' }}>{secret.password}</code>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button className="ap-btn" onClick={() => navigator.clipboard?.writeText(secret.password)}>Copy</button>
              <button className="ap-btn solid" onClick={() => setSecret(null)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RolesTab({ catalog }) {
  const groups = useMemo(() => {
    const map = new Map();
    catalog.permissions.forEach((p) => { if (!map.has(p.group)) map.set(p.group, []); map.get(p.group).push(p); });
    return [...map.entries()];
  }, [catalog]);
  const roles = catalog.roles.filter((r) => !r.legacy);

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 14, marginBottom: 20 }}>
        {roles.map((r) => (
          <div key={r.key} className="ap-card">
            <Badge colors={ROLE_COLORS[r.key] || ROLE_COLORS.HR_USER}>{r.label}</Badge>
            <p style={{ fontSize: '0.84rem', color: '#475569', margin: '12px 0' }}>{r.description}</p>
            <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700 }}>{r.activeUsers} active · {r.permissions.length} permissions</div>
          </div>
        ))}
      </div>

      <div className="ap-card" style={{ padding: 8 }}>
        <div className="ap-table-wrap">
          <table className="ap-matrix">
            <thead>
              <tr><th>Permission</th>{roles.map((r) => <th key={r.key}>{r.label}</th>)}</tr>
            </thead>
            <tbody>
              {groups.map(([group, perms]) => (
                <React.Fragment key={group}>
                  <tr><td colSpan={roles.length + 1} style={{ background: '#f5f6fa', fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: 0.6, color: '#64748b' }}>{group}</td></tr>
                  {perms.map((p) => (
                    <tr key={p.key}>
                      <td>{p.label}</td>
                      {roles.map((r) => (
                        <td key={r.key}>{r.permissions.includes(p.key) ? <span className="ap-yes">✓</span> : <span className="ap-no">—</span>}</td>
                      ))}
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

// What a role can open in the admin panel and do there, taken from the same matrix the server enforces.
function AccessPreview({ role, permissionCatalog }) {
  const [showAll, setShowAll] = useState(false);
  if (!role) return null;
  const held = new Set(role.permissions);
  const groups = NAV_GROUPS
    .map((g) => ({ title: g.title, items: g.items.filter((i) => held.has(i.perm) && (!i.roles || i.roles.includes(role.key))) }))
    .filter((g) => g.items.length);
  const total = NAV_GROUPS.reduce((n, g) => n + g.items.length, 0);
  const count = groups.reduce((n, g) => n + g.items.length, 0);
  const byGroup = {};
  (permissionCatalog || []).forEach((p) => { (byGroup[p.group] = byGroup[p.group] || []).push(p); });

  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: '12px 14px', margin: '4px 0 16px', background: '#f8fafc' }}>
      <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.6, color: '#64748b', marginBottom: 8 }}>
        Admin panel access &mdash; {count} of {total} modules
      </div>
      {groups.length === 0 && <div className="ap-hint">No admin-panel modules. This role only sees its own workspace.</div>}
      {groups.map((g) => (
        <div key={g.title} style={{ marginBottom: 6 }}>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700, marginBottom: 3 }}>{g.title}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {g.items.map((i) => <span key={i.path} className="ap-pill" style={{ background: '#e0e7ff', color: '#3730a3' }}>{i.label}</span>)}
          </div>
        </div>
      ))}
      <button type="button" className="ap-btn sm ghost" style={{ marginTop: 6 }} onClick={() => setShowAll(!showAll)}>
        {showAll ? 'Hide' : 'Show'} detailed permissions ({role.permissions.length} of {(permissionCatalog || []).length})
      </button>
      {showAll && (
        <div style={{ marginTop: 8, maxHeight: 190, overflowY: 'auto', fontSize: '0.82rem' }}>
          {Object.entries(byGroup).map(([group, perms]) => (
            <div key={group} style={{ marginBottom: 6 }}>
              <div style={{ fontWeight: 800, color: '#475569' }}>{group}</div>
              {perms.map((p) => (
                <div key={p.key} style={{ color: held.has(p.key) ? '#065f46' : '#94a3b8', textDecoration: held.has(p.key) ? 'none' : 'line-through' }}>
                  {held.has(p.key) ? '✓' : '✕'} {p.label}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CreateModal({ roles, permissionCatalog, onClose, onCreate }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'HR_USER' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const chosen = roles.find((r) => r.key === form.role);

  const generate = () => {
    const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!@#$%&*'];
    const all = sets.join('');
    const rand = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
    const chars = sets.map((s) => s[rand(s.length)]);
    while (chars.length < 14) chars.push(all[rand(all.length)]);
    chars.sort(() => rand(3) - 1);
    setForm({ ...form, password: chars.join('') });
  };

  return (
    <div className="ap-modal-bg" onClick={onClose}>
      <form className="ap-modal" onClick={(e) => e.stopPropagation()} onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onCreate(form); setBusy(false); }}>
        <h3>Add staff account</h3>
        <div className="ap-field"><label>Full name</label><input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: textOnly(e.target.value) })} required placeholder="Dr. Rajesh Sharma" /></div>
        <div className="ap-field"><label>Email</label><input type="email" value={form.email} onChange={set('email')} required placeholder="name@dypiu.ac.in" /></div>
        <div className="ap-field">
          <label>Role</label>
          <select value={form.role} onChange={set('role')}>{roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
          {chosen && <div className="ap-hint">{chosen.description}</div>}
        </div>
        <AccessPreview role={chosen} permissionCatalog={permissionCatalog} />
        <div className="ap-field">
          <label>Temporary password</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <PasswordInput value={form.password} onChange={set('password')} required placeholder="Min 10 chars, upper, lower, number, symbol" />
            <button type="button" className="ap-btn ghost" onClick={generate}>Generate</button>
          </div>
          <div className="ap-hint">Note it down before saving &mdash; it is not shown again.</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="ap-btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="ap-btn solid" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        </div>
      </form>
    </div>
  );
}

function EditModal({ user, onClose, onSave }) {
  const [form, setForm] = useState({ name: user.admin?.name || '', email: user.email });
  return (
    <div className="ap-modal-bg" onClick={onClose}>
      <form className="ap-modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
        <h3>Edit account</h3>
        <div className="ap-field"><label>Full name</label><input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: textOnly(e.target.value) })} required /></div>
        <div className="ap-field"><label>Email</label><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="ap-btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="ap-btn solid">Save</button>
        </div>
      </form>
    </div>
  );
}

function DetailModal({ detail, roleLabel, onClose }) {
  const { user, activity } = detail;
  return (
    <div className="ap-modal-bg" onClick={onClose}>
      <div className="ap-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{user.admin?.name || user.email}</h3>
        <div style={{ fontSize: '0.86rem', color: '#475569', lineHeight: 1.9 }}>
          <div><b>Email:</b> {user.email}</div>
          <div><b>Role:</b> {roleLabel[user.role] || user.role}</div>
          <div><b>Status:</b> {user.status}</div>
          <div><b>Created:</b> {fmtDate(user.createdAt)}</div>
          <div><b>Last sign-in:</b> {activity ? (activity.lastLogin ? `${fmtDateTime(activity.lastLogin.at)}${activity.lastLogin.ip ? ` from ${activity.lastLogin.ip}` : ''}` : 'Never') : 'Loading…'}</div>
        </div>
        <div style={{ margin: '16px 0 8px', fontWeight: 800, fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: 0.6, color: '#64748b' }}>Recent activity</div>
        {activity?.recent?.length ? (
          <div style={{ maxHeight: 240, overflowY: 'auto' }}>
            {activity.recent.map((r) => (
              <div key={r.id} style={{ padding: '8px 0', borderBottom: '1px solid #e8eaf0', fontSize: '0.8rem' }}>
                <div style={{ fontWeight: 700 }}>{r.summary || r.action.replace(/_/g, ' ').toLowerCase()}</div>
                <div style={{ color: '#94a3b8' }}>{fmtDateTime(r.createdAt)} · {r.outcome}</div>
              </div>
            ))}
          </div>
        ) : <div style={{ color: '#94a3b8', fontSize: '0.84rem' }}>{activity ? 'No recorded activity.' : 'Loading…'}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="ap-btn solid" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export default AdminUsers;
