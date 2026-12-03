import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Chart from 'chart.js/auto';
import logo from './assets/logo.jpeg';

const LOGO_URL = logo;

// ── Backend config (port 3000 = your server) ────────────
const API = (import.meta.env.VITE_API_URL || 'https://6f5c78eaead7-0af40897-3000.ws6.app').replace(/\/$/, '');
const POLL_MS = 5000; // every 5 sec auto refresh -> user login/register ayite admin ki vachestundi
const RES = ['skills', 'matches', 'resources', 'posts', 'reports', 'notifications'];
const EMPTY_DB = { users: [], skills: [], matches: [], resources: [], posts: [], reports: [], notifications: [] };
const DEFAULT_CATEGORIES = ['Frontend', 'Backend', 'Design', 'Data Science', 'Infrastructure', 'Mobile', 'Emerging Tech', 'DevOps', 'Marketing'];

const authHeaders = () => {
  let t = '';
  try { t = localStorage.getItem('token') || localStorage.getItem('adminToken') || ''; } catch { /* ignore */ }
  return t ? { Authorization: `Bearer ${t}` } : {};
};

async function api(method, path, body) {
  const res = await fetch(`${API}/api/admin${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) {
    let m = '';
    try { m = (await res.json()).message; } catch { /* ignore */ }
    throw new Error(m || `Server error ${res.status}`);
  }
  return res.json();
}

// ── Normalizers (MongoDB data -> UI data) ───────────────
const AV_COLORS = ['#82B3A7', '#6B9AC4', '#B8A9C9', '#E8916D', '#5B9B8B', '#D4766E', '#0EA5E9', '#D946EF', '#65A30D', '#0891B2'];
const colorFor = (s) => AV_COLORS[[...String(s || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % AV_COLORS.length];

const normUser = (u) => {
  const email = u.email || '';
  const id = u._id || u.id;
  const toNames = (arr) => (arr || []).map(s => (typeof s === 'string' ? s : s?.name)).filter(Boolean);
  return {
    id,
    name: u.name || u.fullName || u.username || email.split('@')[0] || 'Unknown',
    email,
    status: u.status || (u.isActive === false ? 'inactive' : 'active'),
    verified: !!(u.verified || u.isVerified),
    skills: toNames(u.skills || u.skillsOffered),
    interests: toNames(u.interests || u.skillsWanted),
    createdAt: u.createdAt || null,
    joined: (u.createdAt || '').slice(0, 10),
    lastLogin: u.lastLogin || null,
    color: colorFor(id || email)
  };
};
const normRec = (r) => ({ ...r, id: r._id || r.id, date: (r.createdAt || '').slice(0, 10) });

// ── Helpers ─────────────────────────────────────────────
const timeAgo = (iso) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  return `${Math.floor(s / 86400)} day ago`;
};
const lastMonths = (n) => {
  const out = []; const d = new Date(); d.setDate(1);
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({ key: `${x.getFullYear()}-${x.getMonth()}`, label: x.toLocaleString('en', { month: 'short' }) });
  }
  return out;
};
const monthKey = (s) => { const d = new Date(s); return isNaN(d) ? null : `${d.getFullYear()}-${d.getMonth()}`; };
const countByMonth = (items, months, pred = () => true) => months.map(m => items.filter(i => pred(i) && monthKey(i.createdAt) === m.key).length);
const isToday = (iso) => iso && new Date(iso).toDateString() === new Date().toDateString();
const today = () => new Date().toISOString().split('T')[0];

// ── Style constants (same as before) ────────────────────
const PAGE_BG = 'linear-gradient(135deg, #E2F1E7 0%, #E8EFFA 40%, #EFE8FA 70%, #F5E8EF 100%)';
const GLASS = { backgroundColor: 'rgba(255, 255, 255, 0.65)', backdropFilter: 'blur(16px)', border: '1px solid rgba(255, 255, 255, 0.8)', boxShadow: '0 8px 32px 0 rgba(31, 38, 135, 0.05)' };
const C = {
  primary: '#82B3A7', primaryDark: '#5B9B8B', primaryDeep: '#1B4D43',
  accent: '#6B9AC4', accentPurple: '#B8A9C9', accentOrange: '#E8916D', accentRed: '#D4766E',
  text: '#0F172A', textMid: '#1E293B', textSoft: '#475569', textMuted: '#64748B',
  border: '#CBD5E1', borderLight: '#E2E8F0', bg: '#FFFFFF',
  greenBg: '#D4EBE6', redBg: '#FEE2E2', yellowBg: '#FEF3C7', blueBg: '#DBEAFE', purpleBg: '#F3E8FF'
};
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const inputStyle = { width: '100%', padding: '10px 14px', borderRadius: '10px', border: `1px solid ${C.border}`, backgroundColor: '#FFF', color: C.textMid, fontSize: '13px', boxSizing: 'border-box' };
const labelStyle = { display: 'block', fontSize: '12px', fontWeight: '700', color: C.textSoft, marginBottom: '5px' };

const badgeStyle = (type) => {
  const map = {
    active: { bg: C.greenBg, color: '#166534' }, approved: { bg: C.greenBg, color: '#166534' },
    completed: { bg: C.greenBg, color: '#166534' }, sent: { bg: C.greenBg, color: '#166534' },
    pending: { bg: C.yellowBg, color: '#92400E' }, reviewed: { bg: C.yellowBg, color: '#92400E' },
    inactive: { bg: '#F5F5F4', color: '#57534E' }, dismissed: { bg: '#F5F5F4', color: '#57534E' },
    suspended: { bg: C.redBg, color: '#991B1B' }, reported: { bg: C.redBg, color: '#991B1B' },
    featured: { bg: C.purpleBg, color: '#6B21A8' }
  };
  const s = map[type] || { bg: '#F5F5F4', color: '#57534E' };
  return { display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '700', backgroundColor: s.bg, color: s.color, whiteSpace: 'nowrap', marginRight: '4px' };
};

const ADMIN_NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: '📊' },
  { id: 'users', label: 'User Management', icon: '👥' },
  { id: 'skills', label: 'Skills Management', icon: '💻' },
  { id: 'matches', label: 'Match Management', icon: '🤝' },
  { id: 'learning', label: 'Learning Management', icon: '📚' },
  { id: 'community', label: 'Community', icon: '💬' },
  { id: 'reports', label: 'Reports & Moderation', icon: '🚨' },
  { id: 'analytics', label: 'Analytics', icon: '📈' },
  { id: 'notifications', label: 'Notifications', icon: '🔔' },
  { id: 'settings', label: 'Settings', icon: '⚙️' }
];

// ══════════════════════════════════════════════════════
// Reusable UI (OUTSIDE main component -> inputs focus lose avvadu, charts reset avvavu)
// ══════════════════════════════════════════════════════
const StatCard = ({ label, value, icon, delta, bg }) => (
  <div style={{ ...GLASS, borderRadius: '18px', padding: '20px 22px' }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
      <div style={{ width: '40px', height: '40px', borderRadius: '12px', backgroundColor: bg || C.greenBg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px' }}>{icon}</div>
      {delta && <span style={{ fontSize: '11px', fontWeight: '700', color: '#166534' }}>{delta}</span>}
    </div>
    <p style={{ fontSize: '26px', fontWeight: '900', color: C.text, margin: 0, fontFamily: FONT }}>{value}</p>
    <p style={{ fontSize: '12px', color: C.textMuted, margin: '4px 0 0 0' }}>{label}</p>
  </div>
);

const SectionHeader = ({ title, children }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', marginBottom: '20px' }}>
    <h2 style={{ fontSize: '22px', fontWeight: '900', color: C.text, margin: 0 }}>{title}</h2>
    <div style={{ flex: 1 }} />
    {children}
  </div>
);

const FilterInput = ({ placeholder, value, onChange }) => (
  <div style={{ position: 'relative', flex: 1, minWidth: '180px' }}>
    <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', fontSize: '13px' }}>🔍</span>
    <input type="text" placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} style={{ ...inputStyle, borderRadius: '12px', paddingLeft: '36px' }} />
  </div>
);

const FilterSelect = ({ value, onChange, options }) => (
  <select value={value} onChange={e => onChange(e.target.value)} style={{ padding: '10px 14px', borderRadius: '12px', border: `1px solid ${C.border}`, backgroundColor: '#FFF', color: C.textMid, fontSize: '13px', minWidth: '140px', cursor: 'pointer' }}>
    {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);

const ActionBtn = ({ onClick, icon, color, title }) => (
  <button onClick={onClick} title={title} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 6px', borderRadius: '6px', fontSize: '13px', color: color || C.textMuted }}>{icon}</button>
);

const PrimaryBtn = ({ onClick, children, style }) => (
  <button onClick={onClick} style={{ backgroundColor: C.primary, color: '#FFF', border: 'none', padding: '10px 18px', borderRadius: '12px', fontWeight: '700', fontSize: '13px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', ...style }}>{children}</button>
);

const GhostBtn = ({ onClick, children }) => (
  <button onClick={onClick} style={{ backgroundColor: 'transparent', border: `1px solid ${C.border}`, color: C.textSoft, padding: '10px 18px', borderRadius: '12px', fontWeight: '700', fontSize: '13px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>{children}</button>
);

const thStyle = { padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: '700', color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', backgroundColor: 'rgba(130,179,167,0.06)', borderBottom: `1px solid ${C.borderLight}` };
const tdStyle = { padding: '12px 16px', borderBottom: `1px solid ${C.borderLight}`, fontSize: '13px', verticalAlign: 'middle' };

// Generic table: heads = column names, rows = data, cells(row) -> array of nodes, actions(row) -> node
const DataTable = ({ heads, rows, cells, actions, emptyText = 'No data yet' }) => (
  <div style={{ ...GLASS, borderRadius: '18px', overflow: 'hidden' }}>
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>{heads.map(h => <th key={h} style={thStyle}>{h}</th>)}{actions && <th style={thStyle}>Actions</th>}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={heads.length + 1} style={{ ...tdStyle, textAlign: 'center', color: C.textMuted, padding: '40px' }}>{emptyText}</td></tr>}
          {rows.map(r => (
            <tr key={r.id}>
              {cells(r).map((c, i) => <td key={i} style={tdStyle}>{c}</td>)}
              {actions && <td style={tdStyle}><div style={{ display: 'flex', gap: '4px' }}>{actions(r)}</div></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

const ChartBox = ({ title, canvasId, refs, empty, height = 260 }) => (
  <div style={{ ...GLASS, borderRadius: '18px', padding: '20px' }}>
    <h4 style={{ fontSize: '15px', fontWeight: '800', color: C.text, marginBottom: '14px' }}>{title}</h4>
    <div style={{ height: `${height}px`, position: 'relative' }}>
      <canvas ref={el => { if (el) refs.current[canvasId] = el; }} id={canvasId} style={{ display: empty ? 'none' : 'block' }} />
      {empty && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.textMuted, fontSize: '13px' }}>No data yet</div>}
    </div>
  </div>
);

const ToggleSwitch = ({ defaultChecked, onChange }) => {
  const [checked, setChecked] = useState(!!defaultChecked);
  return (
    <div onClick={() => { setChecked(!checked); if (onChange) onChange(!checked); }} style={{ width: '40px', height: '22px', borderRadius: '11px', backgroundColor: checked ? C.primary : '#CBD5E1', cursor: 'pointer', position: 'relative', transition: 'all 0.2s', flexShrink: 0 }}>
      <div style={{ width: '18px', height: '18px', borderRadius: '50%', backgroundColor: '#FFF', position: 'absolute', top: '2px', left: checked ? '20px' : '2px', transition: 'all 0.2s' }} />
    </div>
  );
};

const Field = ({ label, children }) => (<div style={{ marginBottom: '14px' }}><label style={labelStyle}>{label}</label>{children}</div>);

const FormModal = ({ title, fields, onSave, onClose }) => {
  const [vals, setVals] = useState(() => Object.fromEntries(fields.map(f => [f.name, f.value || (f.type === 'select' ? f.options[0] : '')])));
  const set = (k, v) => setVals(p => ({ ...p, [k]: v }));
  return (
    <div>
      <h3 style={{ fontSize: '18px', fontWeight: '800', color: C.text, marginBottom: '16px' }}>{title}</h3>
      {fields.map(f => (
        <Field key={f.name} label={f.label}>
          {f.type === 'select'
            ? <select value={vals[f.name]} onChange={e => set(f.name, e.target.value)} style={inputStyle}>{f.options.map(o => <option key={o} value={o}>{o}</option>)}</select>
            : f.type === 'textarea'
              ? <textarea value={vals[f.name]} onChange={e => set(f.name, e.target.value)} rows="4" placeholder={f.placeholder || ''} style={inputStyle} />
              : <input type={f.type || 'text'} value={vals[f.name]} onChange={e => set(f.name, e.target.value)} placeholder={f.placeholder || ''} style={inputStyle} />}
        </Field>
      ))}
      <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '8px' }}>
        <GhostBtn onClick={onClose}>Cancel</GhostBtn>
        <PrimaryBtn onClick={() => { onSave(vals); onClose(); }}>Save</PrimaryBtn>
      </div>
    </div>
  );
};

const ConfirmModal = ({ title, message, onConfirm, onClose, label = 'Confirm' }) => (
  <div>
    <h3 style={{ fontSize: '18px', fontWeight: '800', color: C.text, marginBottom: '8px' }}>{title}</h3>
    <p style={{ fontSize: '14px', color: C.textSoft, marginBottom: '24px' }}>{message}</p>
    <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
      <GhostBtn onClick={onClose}>Cancel</GhostBtn>
      <button onClick={() => { onConfirm(); onClose(); }} style={{ backgroundColor: C.accentRed, color: '#FFF', border: 'none', padding: '10px 18px', borderRadius: '12px', fontWeight: '700', fontSize: '13px', cursor: 'pointer' }}>{label}</button>
    </div>
  </div>
);

// ══════════════════════════════════════════════════════
// MAIN COMPONENT
// ══════════════════════════════════════════════════════
export default function AdminDashboard({ onLogout, adminUser }) {
  const admin = adminUser || { name: 'SkillSwap Admin', email: 'admin@skillswap.com' };
  const [activePage, setActivePage] = useState('dashboard');
  const [db, setDb] = useState(EMPTY_DB);
  const [error, setError] = useState('');
  const [toasts, setToasts] = useState([]);
  const [modal, setModal] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categories, setCategories] = useState(() => {
    try { return JSON.parse(localStorage.getItem('skillswap_admin_categories')) || DEFAULT_CATEGORIES; } catch { return DEFAULT_CATEGORIES; }
  });

  const [userFilters, setUserFilters] = useState({ search: '', status: '', skill: '' });
  const [skillFilters, setSkillFilters] = useState({ search: '', category: '', status: '' });
  const [matchFilters, setMatchFilters] = useState({ search: '', status: '' });
  const [resFilters, setResFilters] = useState({ search: '', status: '' });
  const [postFilters, setPostFilters] = useState({ search: '', category: '' });
  const [reportFilters, setReportFilters] = useState({ type: '', status: '' });
  const [notifForm, setNotifForm] = useState({ title: '', message: '', type: 'announcement', recipient: 'all' });

  const chartRefs = useRef({});
  const chartInstances = useRef({});

  const showToast = useCallback((msg, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3000);
  }, []);

  // ── Load REAL data from backend ───────────────────────
  const load = useCallback(async () => {
    const [ur, ...rest] = await Promise.allSettled([api('GET', '/users'), ...RES.map(r => api('GET', `/${r}`))]);
    if (ur.status === 'fulfilled') setError('');
    else setError(`Cannot load users from backend (${ur.reason?.message}). Check server is running at ${API} and /api/admin/users exists.`);

    setDb(prev => {
      const next = { ...prev };
      if (ur.status === 'fulfilled') {
        const arr = Array.isArray(ur.value) ? ur.value : (ur.value.users || []);
        next.users = arr.map(normUser);
      }
      RES.forEach((k, i) => {
        const r = rest[i];
        if (r.status === 'fulfilled') {
          const arr = Array.isArray(r.value) ? r.value : (r.value[k] || []);
          next[k] = arr.map(normRec);
        }
      });
      return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
    });
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  // Run API action -> refresh -> toast
  const act = async (fn, okMsg, type = 'success') => {
    try { await fn(); await load(); showToast(okMsg, type); } catch (e) { showToast(e.message, 'error'); }
  };

  const confirmAction = (title, message, onConfirm, label) =>
    setModal(<ConfirmModal title={title} message={message} onConfirm={onConfirm} onClose={() => setModal(null)} label={label} />);
  const formModal = (title, fields, onSave) =>
    setModal(<FormModal title={title} fields={fields} onSave={onSave} onClose={() => setModal(null)} />);

  const saveCategories = (list) => {
    setCategories(list);
    try { localStorage.setItem('skillswap_admin_categories', JSON.stringify(list)); } catch { /* ignore */ }
    showToast('Categories updated');
  };
  const editCategories = () => formModal('Manage Categories', [{ name: 'cats', label: 'Categories (one per line)', type: 'textarea', value: categories.join('\n') }],
    (d) => saveCategories(d.cats.split('\n').map(c => c.trim()).filter(Boolean)));

  // ── Derived real numbers ──────────────────────────────
  const skillUsers = (name) => db.users.filter(u => u.skills.some(s => s.toLowerCase() === name.toLowerCase())).length;
  const activity = useMemo(() => {
    const items = [];
    db.users.forEach(u => {
      if (u.createdAt) items.push({ at: u.createdAt, text: `New user ${u.name} registered`, color: '#B8A9C9' });
      if (u.lastLogin) items.push({ at: u.lastLogin, text: `${u.name} logged in`, color: '#82B3A7' });
    });
    db.skills.forEach(s => s.createdAt && items.push({ at: s.createdAt, text: `Skill "${s.name}" ${s.status === 'pending' ? 'submitted for approval' : 'added'}`, color: '#E8916D' }));
    db.matches.forEach(m => m.createdAt && items.push({ at: m.createdAt, text: `${m.learner} requested a match with ${m.teacher}`, color: '#5B9B8B' }));
    db.resources.forEach(r => r.createdAt && items.push({ at: r.createdAt, text: `New resource "${r.title}"`, color: '#6B9AC4' }));
    db.reports.forEach(r => r.createdAt && items.push({ at: r.createdAt, text: `New report on ${r.target}`, color: '#D4766E' }));
    return items.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 10);
  }, [db]);

  // ── Charts ────────────────────────────────────────────
  const destroyCharts = useCallback(() => {
    Object.values(chartInstances.current).forEach(i => i && i.destroy());
    chartInstances.current = {};
  }, []);

  const makeChart = (id, type, data, opts = {}) => {
    const canvas = chartRefs.current[id];
    if (!canvas || !canvas.isConnected) return;
    chartInstances.current[id] = new Chart(canvas, {
      type, data,
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { font: { family: FONT, size: 11 }, usePointStyle: true, pointStyle: 'circle' } }, tooltip: { backgroundColor: '#1E293B', cornerRadius: 8, padding: 10 } },
        ...opts
      }
    });
  };
  const axes = { scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#F5F5F4' } }, x: { grid: { display: false } } } };

  const months6 = useMemo(() => lastMonths(6), []);
  const catCount = useMemo(() => { const c = {}; db.skills.forEach(s => { if (s.category) c[s.category] = (c[s.category] || 0) + 1; }); return c; }, [db.skills]);
  const popularSkills = useMemo(() => db.skills.map(s => ({ name: s.name, n: skillUsers(s.name) })).sort((a, b) => b.n - a.n).slice(0, 6).filter(s => s.n > 0), [db]); // eslint-disable-line
  const matchCount = (st) => db.matches.filter(m => m.status === st).length;
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const perWeekday = (items) => weekdays.map((_, d) => items.filter(i => i.createdAt && new Date(i.createdAt).getDay() === d).length);

  useEffect(() => {
    destroyCharts();
    const t = setTimeout(() => {
      const labels = months6.map(m => m.label);
      if (activePage === 'dashboard') {
        if (db.users.length) makeChart('dashUserChart', 'line', { labels, datasets: [{ label: 'New Users', data: countByMonth(db.users, months6), borderColor: C.primary, backgroundColor: 'rgba(130,179,167,0.1)', fill: true, tension: 0.4, pointRadius: 4, pointBackgroundColor: C.primary }] }, axes);
        if (Object.keys(catCount).length) makeChart('dashSkillChart', 'doughnut', { labels: Object.keys(catCount), datasets: [{ data: Object.values(catCount), backgroundColor: AV_COLORS, borderWidth: 0 }] }, { cutout: '65%', plugins: { legend: { position: 'bottom' } } });
        if (db.matches.length) makeChart('dashMatchChart', 'bar', { labels, datasets: [
          { label: 'Pending', data: countByMonth(db.matches, months6, m => m.status === 'pending'), backgroundColor: '#FBBF24', borderRadius: 6 },
          { label: 'Active', data: countByMonth(db.matches, months6, m => m.status === 'active'), backgroundColor: C.primary, borderRadius: 6 },
          { label: 'Completed', data: countByMonth(db.matches, months6, m => m.status === 'completed'), backgroundColor: C.accent, borderRadius: 6 }] },
        { scales: { y: { ...axes.scales.y, stacked: true }, x: { stacked: true, grid: { display: false } } } });
      }
      if (activePage === 'analytics') {
        if (db.users.length) {
          const reg = countByMonth(db.users, months6);
          const act = countByMonth(db.users, months6, u => u.status === 'active');
          makeChart('anaRegChart', 'line', { labels, datasets: [
            { label: 'Registrations', data: reg, borderColor: C.primary, backgroundColor: 'rgba(130,179,167,0.08)', fill: true, tension: 0.4, pointRadius: 5, pointBackgroundColor: C.primary },
            { label: 'Active Users', data: act, borderColor: C.accent, backgroundColor: 'rgba(107,154,196,0.08)', fill: true, tension: 0.4, pointRadius: 5, pointBackgroundColor: C.accent }] }, axes);
        }
        if (popularSkills.length) makeChart('anaPopChart', 'bar', { labels: popularSkills.map(s => s.name), datasets: [{ label: 'Users', data: popularSkills.map(s => s.n), backgroundColor: AV_COLORS, borderRadius: 8 }] }, { ...axes, indexAxis: 'y' });
        if (db.matches.length) makeChart('anaMatchChart', 'doughnut', { labels: ['Pending', 'Active', 'Completed'], datasets: [{ data: [matchCount('pending'), matchCount('active'), matchCount('completed')], backgroundColor: ['#FBBF24', C.primary, C.accent], borderWidth: 0 }] }, { cutout: '65%', plugins: { legend: { position: 'bottom' } } });
        if (db.posts.length) makeChart('anaEngChart', 'line', { labels: weekdays, datasets: [
          { label: 'Posts', data: perWeekday(db.posts), borderColor: C.accentPurple, tension: 0.4, pointRadius: 4, pointBackgroundColor: C.accentPurple },
          { label: 'Comments', data: weekdays.map((_, d) => db.posts.filter(p => p.createdAt && new Date(p.createdAt).getDay() === d).reduce((a, p) => a + (Number(p.comments) || 0), 0)), borderColor: C.primaryDark, tension: 0.4, pointRadius: 4, pointBackgroundColor: C.primaryDark }] }, axes);
      }
    }, 80);
    return () => { clearTimeout(t); destroyCharts(); };
  }, [activePage, db]); // eslint-disable-line

  // ══════════════════════════════════════════════════════
  // PAGES
  // ══════════════════════════════════════════════════════
  const renderDashboard = () => {
    const now = new Date();
    const newThisMonth = db.users.filter(u => u.createdAt && new Date(u.createdAt).getMonth() === now.getMonth() && new Date(u.createdAt).getFullYear() === now.getFullYear()).length;
    const stats = [
      { label: 'Total Users', value: db.users.length, icon: '👥', delta: `+${newThisMonth} this month`, bg: C.greenBg },
      { label: 'Active Users', value: db.users.filter(u => u.status === 'active').length, icon: '✅', bg: C.blueBg },
      { label: 'Logged In Today', value: db.users.filter(u => isToday(u.lastLogin)).length, icon: '🔓', bg: C.yellowBg },
      { label: 'Total Skills', value: db.skills.length, icon: '💻', bg: C.purpleBg },
      { label: 'Total Matches', value: db.matches.length, icon: '🤝', bg: 'rgba(232,145,109,0.15)' },
      { label: 'Resources', value: db.resources.length, icon: '📚', bg: C.greenBg },
      { label: 'Posts', value: db.posts.length, icon: '💬', bg: C.blueBg },
      { label: 'Pending Reports', value: db.reports.filter(r => r.status === 'pending').length, icon: '🚨', bg: C.redBg }
    ];
    return (
      <div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '14px', marginBottom: '24px' }}>
          {stats.map(s => <StatCard key={s.label} {...s} />)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px', marginBottom: '20px' }}>
          <ChartBox title="User Growth" canvasId="dashUserChart" refs={chartRefs} empty={!db.users.length} />
          <ChartBox title="Skill Distribution" canvasId="dashSkillChart" refs={chartRefs} empty={!Object.keys(catCount).length} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          <div style={{ ...GLASS, borderRadius: '18px', padding: '20px' }}>
            <h4 style={{ fontSize: '15px', fontWeight: '800', color: C.text, marginBottom: '14px' }}>Recent Activity</h4>
            <div style={{ maxHeight: '280px', overflowY: 'auto' }}>
              {activity.length === 0 && <p style={{ color: C.textMuted, fontSize: '13px', textAlign: 'center', padding: '40px 0' }}>No activity yet</p>}
              {activity.map((a, i) => (
                <div key={i} style={{ display: 'flex', gap: '10px', padding: '10px 0', borderBottom: `1px solid ${C.borderLight}` }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: a.color, marginTop: '5px', flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: '13px', color: C.textMid, margin: 0 }}>{a.text}</p>
                    <p style={{ fontSize: '11px', color: C.textMuted, margin: '3px 0 0 0' }}>{timeAgo(a.at)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <ChartBox title="Match Activity" canvasId="dashMatchChart" refs={chartRefs} empty={!db.matches.length} />
        </div>
      </div>
    );
  };

  const renderUsers = () => {
    const f = userFilters;
    const filtered = db.users.filter(u => {
      const q = f.search.toLowerCase();
      if (q && !u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
      if (f.status && u.status !== f.status) return false;
      if (f.skill && !u.skills.includes(f.skill)) return false;
      return true;
    });
    const allSkills = [...new Set(db.users.flatMap(u => u.skills))];
    return (
      <div>
        <SectionHeader title="User Management" />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
          <FilterInput placeholder="Search users..." value={f.search} onChange={v => setUserFilters({ ...f, search: v })} />
          <FilterSelect value={f.status} onChange={v => setUserFilters({ ...f, status: v })} options={[{ value: '', label: 'All Status' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'suspended', label: 'Suspended' }]} />
          <FilterSelect value={f.skill} onChange={v => setUserFilters({ ...f, skill: v })} options={[{ value: '', label: 'All Skills' }, ...allSkills.map(s => ({ value: s, label: s }))]} />
        </div>
        <DataTable
          heads={['User', 'Email', 'Skills', 'Status', 'Verified', 'Joined', 'Last Login']}
          rows={filtered}
          emptyText="No users yet. Users register chesthe ikkada automatic ga vastharu."
          cells={u => [
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: u.color, color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: '800', flexShrink: 0 }}>{u.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}</div>
              <span style={{ fontWeight: '700' }}>{u.name}</span>
            </div>,
            <span style={{ color: C.textSoft }}>{u.email}</span>,
            <>{u.skills.slice(0, 2).map(s => <span key={s} style={badgeStyle('inactive')}>{s}</span>)}</>,
            <span style={badgeStyle(u.status)}>{u.status}</span>,
            u.verified ? '✅' : '❌',
            <span style={{ color: C.textMuted, fontSize: '12px' }}>{u.joined || '—'}</span>,
            <span style={{ color: C.textMuted, fontSize: '12px' }}>{u.lastLogin ? timeAgo(u.lastLogin) : 'Never'}</span>
          ]}
          actions={u => <>
            <ActionBtn title="Edit" icon="✏️" color={C.accent} onClick={() => formModal(`Edit: ${u.name}`, [
              { name: 'name', label: 'Name', value: u.name }, { name: 'email', label: 'Email', value: u.email, type: 'email' },
              { name: 'status', label: 'Status', value: u.status, type: 'select', options: ['active', 'inactive', 'suspended'] }
            ], d => act(() => api('PUT', `/users/${u.id}`, d), 'User updated'))} />
            {u.status === 'active'
              ? <ActionBtn title="Deactivate" icon="🚫" color={C.accentOrange} onClick={() => confirmAction('Deactivate User', `Deactivate ${u.name}?`, () => act(() => api('PUT', `/users/${u.id}`, { status: 'inactive' }), `${u.name} deactivated`))} />
              : <ActionBtn title="Activate" icon="✅" color="#166534" onClick={() => act(() => api('PUT', `/users/${u.id}`, { status: 'active' }), `${u.name} activated`)} />}
            {!u.verified && <ActionBtn title="Verify" icon="🛡️" color={C.accentPurple} onClick={() => act(() => api('PUT', `/users/${u.id}`, { verified: true }), `${u.name} verified`)} />}
            <ActionBtn title="Delete" icon="🗑️" color={C.accentRed} onClick={() => confirmAction('Delete User', `Permanently delete ${u.name}?`, () => act(() => api('DELETE', `/users/${u.id}`), `${u.name} deleted`, 'error'))} />
          </>}
        />
        <p style={{ fontSize: '12px', color: C.textMuted, marginTop: '10px' }}>Showing {filtered.length} of {db.users.length} users</p>
      </div>
    );
  };

  const renderSkills = () => {
    const f = skillFilters;
    const filtered = db.skills.filter(s => {
      if (f.search && !s.name.toLowerCase().includes(f.search.toLowerCase())) return false;
      if (f.category && s.category !== f.category) return false;
      if (f.status && s.status !== f.status) return false;
      return true;
    });
    return (
      <div>
        <SectionHeader title="Skills Management">
          <GhostBtn onClick={editCategories}>📁 Categories</GhostBtn>
          <PrimaryBtn onClick={() => formModal('Add Skill', [{ name: 'name', label: 'Skill Name', placeholder: 'e.g. Rust' }, { name: 'category', label: 'Category', type: 'select', options: categories }],
            d => { if (!d.name) return showToast('Name required', 'error'); act(() => api('POST', '/skills', { name: d.name, category: d.category, status: 'approved' }), 'Skill added'); })}>+ Add Skill</PrimaryBtn>
        </SectionHeader>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
          <FilterInput placeholder="Search skills..." value={f.search} onChange={v => setSkillFilters({ ...f, search: v })} />
          <FilterSelect value={f.category} onChange={v => setSkillFilters({ ...f, category: v })} options={[{ value: '', label: 'All Categories' }, ...categories.map(c => ({ value: c, label: c }))]} />
          <FilterSelect value={f.status} onChange={v => setSkillFilters({ ...f, status: v })} options={[{ value: '', label: 'All Status' }, { value: 'approved', label: 'Approved' }, { value: 'pending', label: 'Pending' }]} />
        </div>
        <DataTable
          heads={['Skill', 'Category', 'Status', 'Users', 'Submitted']}
          rows={filtered}
          cells={s => [<b>💻 {s.name}</b>, <span style={badgeStyle('inactive')}>{s.category}</span>, <span style={badgeStyle(s.status)}>{s.status}</span>, <b>{skillUsers(s.name)}</b>, <span style={{ color: C.textMuted, fontSize: '12px' }}>{s.date}</span>]}
          actions={s => <>
            {s.status === 'pending' && <>
              <ActionBtn icon="✅" color="#166534" onClick={() => act(() => api('PUT', `/skills/${s.id}`, { status: 'approved' }), `"${s.name}" approved`)} />
              <ActionBtn icon="❌" color={C.accentRed} onClick={() => confirmAction('Reject Skill', `Reject "${s.name}"?`, () => act(() => api('DELETE', `/skills/${s.id}`), `"${s.name}" rejected`, 'error'))} />
            </>}
            <ActionBtn icon="✏️" color={C.accent} onClick={() => formModal('Edit Skill', [{ name: 'name', label: 'Name', value: s.name }, { name: 'category', label: 'Category', value: s.category, type: 'select', options: categories }], d => act(() => api('PUT', `/skills/${s.id}`, d), 'Skill updated'))} />
            <ActionBtn icon="🗑️" color={C.accentRed} onClick={() => confirmAction('Delete Skill', `Delete "${s.name}"?`, () => act(() => api('DELETE', `/skills/${s.id}`), `"${s.name}" deleted`, 'error'))} />
          </>}
        />
      </div>
    );
  };

  const renderMatches = () => {
    const f = matchFilters;
    const filtered = db.matches.filter(m => {
      const q = f.search.toLowerCase();
      if (q && !(m.learner || '').toLowerCase().includes(q) && !(m.teacher || '').toLowerCase().includes(q)) return false;
      if (f.status && m.status !== f.status) return false;
      return true;
    });
    return (
      <div>
        <SectionHeader title="Match Management" />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
          <FilterInput placeholder="Search matches..." value={f.search} onChange={v => setMatchFilters({ ...f, search: v })} />
          <FilterSelect value={f.status} onChange={v => setMatchFilters({ ...f, status: v })} options={[{ value: '', label: 'All Status' }, { value: 'pending', label: 'Pending' }, { value: 'active', label: 'Active' }, { value: 'completed', label: 'Completed' }]} />
        </div>
        <DataTable
          heads={['Learner', 'Teacher', 'Skill Wanted', 'Skill Offered', 'Status', 'Date']}
          rows={filtered}
          cells={m => [<b>{m.learner}</b>, <b>{m.teacher}</b>, <span style={badgeStyle('featured')}>{m.skillWanted}</span>, <span style={badgeStyle('inactive')}>{m.skillOffered}</span>, <span style={badgeStyle(m.status)}>{m.status}</span>, <span style={{ color: C.textMuted, fontSize: '12px' }}>{m.date}</span>]}
          actions={m => <>
            {m.status === 'pending' && <ActionBtn icon="▶️" color="#166534" onClick={() => act(() => api('PUT', `/matches/${m.id}`, { status: 'active' }), 'Match activated')} />}
            {m.status === 'active' && <ActionBtn icon="✅" color={C.accent} onClick={() => act(() => api('PUT', `/matches/${m.id}`, { status: 'completed' }), 'Match completed')} />}
            <ActionBtn icon="🗑️" color={C.accentRed} onClick={() => confirmAction('Remove Match', 'Remove this match?', () => act(() => api('DELETE', `/matches/${m.id}`), 'Match removed', 'error'))} />
          </>}
        />
      </div>
    );
  };

  const RES_TYPES = ['Course', 'Tutorial', 'Video', 'Article'];
  const renderLearning = () => {
    const f = resFilters;
    const filtered = db.resources.filter(r => {
      if (f.search && !(r.title || '').toLowerCase().includes(f.search.toLowerCase())) return false;
      if (f.status && r.status !== f.status) return false;
      return true;
    });
    return (
      <div>
        <SectionHeader title="Learning Management">
          <PrimaryBtn onClick={() => formModal('Add Resource', [{ name: 'title', label: 'Title', placeholder: 'Resource title' }, { name: 'category', label: 'Category', type: 'select', options: categories }, { name: 'type', label: 'Type', type: 'select', options: RES_TYPES }],
            d => { if (!d.title) return showToast('Title required', 'error'); act(() => api('POST', '/resources', { ...d, status: 'approved', featured: false, author: 'Admin', views: 0 }), 'Resource added'); })}>+ Add Resource</PrimaryBtn>
        </SectionHeader>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
          <FilterInput placeholder="Search resources..." value={f.search} onChange={v => setResFilters({ ...f, search: v })} />
          <FilterSelect value={f.status} onChange={v => setResFilters({ ...f, status: v })} options={[{ value: '', label: 'All Status' }, { value: 'approved', label: 'Approved' }, { value: 'pending', label: 'Pending' }]} />
        </div>
        <DataTable
          heads={['Title', 'Category', 'Type', 'Author', 'Status', 'Featured', 'Views']}
          rows={filtered}
          cells={r => [<b>{r.title}</b>, <span style={badgeStyle('inactive')}>{r.category}</span>, <span style={badgeStyle('inactive')}>{r.type}</span>, <span style={{ color: C.textSoft }}>{r.author}</span>, <span style={badgeStyle(r.status)}>{r.status}</span>, r.featured ? '⭐' : '—', r.views || 0]}
          actions={r => <>
            {r.status === 'pending' && <ActionBtn icon="✅" color="#166534" onClick={() => act(() => api('PUT', `/resources/${r.id}`, { status: 'approved' }), 'Resource approved')} />}
            <ActionBtn icon="⭐" color={r.featured ? '#D97706' : C.textMuted} onClick={() => act(() => api('PUT', `/resources/${r.id}`, { featured: !r.featured }), r.featured ? 'Unfeatured' : 'Featured')} />
            <ActionBtn icon="✏️" color={C.accent} onClick={() => formModal('Edit Resource', [{ name: 'title', label: 'Title', value: r.title }, { name: 'category', label: 'Category', value: r.category, type: 'select', options: categories }, { name: 'type', label: 'Type', value: r.type, type: 'select', options: RES_TYPES }], d => act(() => api('PUT', `/resources/${r.id}`, d), 'Resource updated'))} />
            <ActionBtn icon="🗑️" color={C.accentRed} onClick={() => confirmAction('Delete Resource', 'Delete this resource?', () => act(() => api('DELETE', `/resources/${r.id}`), 'Resource deleted', 'error'))} />
          </>}
        />
      </div>
    );
  };

  const renderCommunity = () => {
    const f = postFilters;
    const filtered = db.posts.filter(p => {
      if (f.search && !(p.title || '').toLowerCase().includes(f.search.toLowerCase())) return false;
      if (f.category && p.category !== f.category) return false;
      return true;
    });
    return (
      <div>
        <SectionHeader title="Community Management" />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
          <FilterInput placeholder="Search posts..." value={f.search} onChange={v => setPostFilters({ ...f, search: v })} />
          <FilterSelect value={f.category} onChange={v => setPostFilters({ ...f, category: v })} options={[{ value: '', label: 'All Categories' }, ...categories.map(c => ({ value: c, label: c }))]} />
        </div>
        <DataTable
          heads={['Title', 'Category', 'Author', 'Comments', 'Status', 'Pinned', 'Date']}
          rows={filtered}
          cells={p => [<b>{p.pinned ? '📌 ' : ''}{p.title}</b>, <span style={badgeStyle('inactive')}>{p.category}</span>, <span style={{ color: C.textSoft }}>{p.author}</span>, p.comments || 0, <span style={badgeStyle(p.status || 'active')}>{p.status || 'active'}</span>, p.pinned ? '📌' : '—', <span style={{ color: C.textMuted, fontSize: '12px' }}>{p.date}</span>]}
          actions={p => <>
            <ActionBtn icon="📌" color={p.pinned ? '#D97706' : C.textMuted} onClick={() => act(() => api('PUT', `/posts/${p.id}`, { pinned: !p.pinned }), p.pinned ? 'Unpinned' : 'Pinned')} />
            <ActionBtn icon="🗑️" color={C.accentRed} onClick={() => confirmAction('Remove Post', 'Remove this post?', () => act(() => api('DELETE', `/posts/${p.id}`), 'Post removed', 'error'))} />
          </>}
        />
      </div>
    );
  };

  const renderReports = () => {
    const f = reportFilters;
    const filtered = db.reports.filter(r => (!f.type || r.type === f.type) && (!f.status || r.status === f.status));
    const cnt = (s) => db.reports.filter(r => r.status === s).length;
    const suspendRelated = (r) => {
      const u = db.users.find(x => x.name === r.target || x.email === r.target);
      return act(async () => {
        if (u) await api('PUT', `/users/${u.id}`, { status: 'suspended' });
        await api('PUT', `/reports/${r.id}`, { status: 'reviewed' });
      }, u ? `${u.name} suspended` : 'Report reviewed (user not found)');
    };
    return (
      <div>
        <SectionHeader title="Reports & Moderation" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '14px', marginBottom: '20px' }}>
          <StatCard label="Pending Reports" value={cnt('pending')} icon="🚨" bg={C.redBg} />
          <StatCard label="Reviewed" value={cnt('reviewed')} icon="⚠️" bg={C.yellowBg} />
          <StatCard label="Dismissed" value={cnt('dismissed')} icon="✅" bg={C.greenBg} />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
          <FilterSelect value={f.type} onChange={v => setReportFilters({ ...f, type: v })} options={[{ value: '', label: 'All Types' }, { value: 'User', label: 'User' }, { value: 'Post', label: 'Post' }, { value: 'Comment', label: 'Comment' }]} />
          <FilterSelect value={f.status} onChange={v => setReportFilters({ ...f, status: v })} options={[{ value: '', label: 'All Status' }, { value: 'pending', label: 'Pending' }, { value: 'reviewed', label: 'Reviewed' }, { value: 'dismissed', label: 'Dismissed' }]} />
        </div>
        <DataTable
          heads={['Type', 'Target', 'Reason', 'Reporter', 'Date', 'Status']}
          rows={filtered}
          cells={r => [<span style={badgeStyle(r.type === 'User' ? 'featured' : r.type === 'Post' ? 'inactive' : 'pending')}>{r.type}</span>, <b>{r.target}</b>, <span style={{ color: C.textSoft, fontSize: '12px' }}>{r.reason}</span>, <span style={{ color: C.textSoft }}>{r.reporter}</span>, <span style={{ color: C.textMuted, fontSize: '12px' }}>{r.date}</span>, <span style={badgeStyle(r.status)}>{r.status}</span>]}
          actions={r => r.status === 'pending' ? <>
            <ActionBtn icon="❌" color={C.textMuted} title="Dismiss" onClick={() => act(() => api('PUT', `/reports/${r.id}`, { status: 'dismissed' }), 'Report dismissed', 'info')} />
            <ActionBtn icon="⚠️" color={C.accentOrange} title="Warn" onClick={() => act(() => api('PUT', `/reports/${r.id}`, { status: 'reviewed' }), 'Report reviewed — warning issued')} />
            <ActionBtn icon="🚫" color={C.accentRed} title="Suspend" onClick={() => confirmAction('Suspend', `Suspend related account for "${r.target}"?`, () => suspendRelated(r))} />
          </> : <span style={{ fontSize: '11px', color: C.textMuted }}>Resolved</span>}
        />
      </div>
    );
  };

  const renderAnalytics = () => {
    const dau = db.users.filter(u => isToday(u.lastLogin)).length;
    const wau = db.users.filter(u => u.lastLogin && Date.now() - new Date(u.lastLogin) < 7 * 864e5).length;
    const mau = db.users.filter(u => u.lastLogin && Date.now() - new Date(u.lastLogin) < 30 * 864e5).length;
    const rate = db.matches.length ? `${Math.round(matchCount('completed') / db.matches.length * 100)}%` : '0%';
    return (
      <div>
        <SectionHeader title="Analytics" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginBottom: '24px' }}>
          <StatCard label="Daily Active Users" value={dau} icon="📅" bg={C.greenBg} />
          <StatCard label="Weekly Active Users" value={wau} icon="📊" bg={C.blueBg} />
          <StatCard label="Monthly Active Users" value={mau} icon="📈" bg={C.purpleBg} />
          <StatCard label="Match Success Rate" value={rate} icon="🤝" bg="rgba(232,145,109,0.15)" />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '20px' }}>
          <ChartBox title="User Registrations" canvasId="anaRegChart" refs={chartRefs} empty={!db.users.length} />
          <ChartBox title="Most Popular Skills" canvasId="anaPopChart" refs={chartRefs} empty={!popularSkills.length} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          <ChartBox title="Match Statistics" canvasId="anaMatchChart" refs={chartRefs} empty={!db.matches.length} />
          <ChartBox title="Community Engagement" canvasId="anaEngChart" refs={chartRefs} empty={!db.posts.length} />
        </div>
      </div>
    );
  };

  const sendNotif = (n) => act(() => api('POST', '/notifications', { title: n.title, message: n.message, type: n.type, sentTo: n.recipient || 'all' }), 'Notification sent');
  const renderNotifications = () => {
    const nf = notifForm;
    return (
      <div>
        <SectionHeader title="Notifications" />
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px' }}>
          <div>
            <div style={{ ...GLASS, borderRadius: '18px', padding: '24px', marginBottom: '20px' }}>
              <h4 style={{ fontSize: '15px', fontWeight: '800', color: C.text, marginBottom: '16px' }}>Send Notification</h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div><label style={labelStyle}>Recipient</label>
                  <select value={nf.recipient} onChange={e => setNotifForm({ ...nf, recipient: e.target.value })} style={inputStyle}><option value="all">All Users</option><option value="selected">Selected Users</option></select></div>
                <div><label style={labelStyle}>Type</label>
                  <select value={nf.type} onChange={e => setNotifForm({ ...nf, type: e.target.value })} style={inputStyle}><option value="announcement">Announcement</option><option value="alert">Platform Alert</option></select></div>
              </div>
              <Field label="Title"><input type="text" value={nf.title} onChange={e => setNotifForm({ ...nf, title: e.target.value })} placeholder="Notification title" style={inputStyle} /></Field>
              <Field label="Message"><textarea value={nf.message} onChange={e => setNotifForm({ ...nf, message: e.target.value })} rows="3" placeholder="Write your message..." style={inputStyle} /></Field>
              <PrimaryBtn onClick={() => {
                if (!nf.title || !nf.message) return showToast('Title and message required', 'error');
                sendNotif(nf); setNotifForm({ title: '', message: '', type: 'announcement', recipient: 'all' });
              }}>📤 Send Notification</PrimaryBtn>
            </div>
            <div style={{ ...GLASS, borderRadius: '18px', overflow: 'hidden' }}>
              <div style={{ padding: '16px 20px', borderBottom: `1px solid ${C.borderLight}` }}><h4 style={{ fontSize: '15px', fontWeight: '800', color: C.text, margin: 0 }}>Notification History</h4></div>
              {db.notifications.length === 0 && <p style={{ color: C.textMuted, fontSize: '13px', textAlign: 'center', padding: '30px' }}>No notifications sent yet</p>}
              {[...db.notifications].reverse().map(n => (
                <div key={n.id} style={{ padding: '14px 20px', borderBottom: `1px solid ${C.borderLight}`, display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: n.type === 'alert' ? C.redBg : C.greenBg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', flexShrink: 0 }}>{n.type === 'alert' ? '⚠️' : '📢'}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                      <p style={{ fontWeight: '700', fontSize: '13px', color: C.text, margin: 0 }}>{n.title}</p>
                      <span style={badgeStyle(n.type === 'alert' ? 'suspended' : 'active')}>{n.type}</span>
                    </div>
                    <p style={{ fontSize: '12px', color: C.textMuted, margin: 0 }}>{n.message}</p>
                    <p style={{ fontSize: '11px', color: C.textMuted, margin: '4px 0 0 0' }}>{n.date} · To: {n.sentTo}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div>
            <div style={{ ...GLASS, borderRadius: '18px', padding: '20px', marginBottom: '20px' }}>
              <h4 style={{ fontSize: '15px', fontWeight: '800', color: C.text, marginBottom: '14px' }}>Quick Announcements</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[{ icon: '🔧', label: 'Maintenance Notice', type: 'alert', title: 'Scheduled Maintenance', message: 'Platform maintenance scheduled. Service may be briefly unavailable.' },
                  { icon: '🚀', label: 'Feature Update', type: 'announcement', title: 'New Feature Released', message: 'Check out the latest features on SkillSwap!' },
                  { icon: '👋', label: 'Welcome New Users', type: 'announcement', title: 'Welcome to SkillSwap', message: 'Start exploring skills and connect with learners.' },
                  { icon: '🛡️', label: 'Policy Update', type: 'alert', title: 'Policy Update', message: 'Community guidelines have been updated. Please review.' }
                ].map(q => (
                  <button key={q.label} onClick={() => sendNotif(q)} style={{ background: 'none', border: `1px solid ${C.borderLight}`, padding: '10px 14px', borderRadius: '12px', cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: '8px', color: C.textMid, fontWeight: '600', fontSize: '13px' }}>
                    <span>{q.icon}</span> {q.label}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ ...GLASS, borderRadius: '18px', padding: '20px' }}>
              <h4 style={{ fontSize: '15px', fontWeight: '800', color: C.text, marginBottom: '12px' }}>Stats</h4>
              {[{ label: 'Total Sent', value: db.notifications.length }, { label: 'Announcements', value: db.notifications.filter(n => n.type === 'announcement').length }, { label: 'Alerts', value: db.notifications.filter(n => n.type === 'alert').length }].map(s => (
                <div key={s.label} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span style={{ fontSize: '13px', color: C.textMuted }}>{s.label}</span><b style={{ fontSize: '13px' }}>{s.value}</b>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const card = { ...GLASS, borderRadius: '18px', padding: '24px' };
  const h4s = { fontSize: '15px', fontWeight: '800', color: C.text, marginBottom: '16px' };
  const toggleRows = (rows, def) => rows.map((t, i) => (
    <div key={t.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
      <div><p style={{ fontWeight: '700', fontSize: '13px', margin: 0 }}>{t.label}</p>{t.desc && <p style={{ fontSize: '11px', color: C.textMuted, margin: '2px 0 0 0' }}>{t.desc}</p>}</div>
      <ToggleSwitch defaultChecked={def(i)} onChange={() => showToast('Setting updated')} />
    </div>
  ));
  const renderSettings = () => (
    <div>
      <SectionHeader title="Settings" />
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={card}>
            <h4 style={h4s}>Admin Profile</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field label="Full Name"><input type="text" defaultValue={admin.name} style={inputStyle} /></Field>
              <Field label="Email"><input type="email" defaultValue={admin.email} style={inputStyle} /></Field>
              <Field label="New Password"><input type="password" placeholder="New password" style={inputStyle} /></Field>
              <Field label="Confirm Password"><input type="password" placeholder="Confirm password" style={inputStyle} /></Field>
            </div>
            <PrimaryBtn onClick={() => showToast('Profile saved')}>💾 Save Profile</PrimaryBtn>
          </div>
          <div style={card}>
            <h4 style={h4s}>Platform Settings</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field label="Platform Name"><input type="text" defaultValue="SkillSwap" style={inputStyle} /></Field>
              <Field label="Support Email"><input type="email" defaultValue="support@skillswap.com" style={inputStyle} /></Field>
            </div>
            <Field label="Description"><textarea defaultValue="A peer-to-peer skill exchange and learning platform." rows="2" style={inputStyle} /></Field>
            <PrimaryBtn onClick={() => showToast('Platform settings saved')}>💾 Save Settings</PrimaryBtn>
          </div>
          <div style={card}>
            <h4 style={h4s}>Community Settings</h4>
            {toggleRows([{ label: 'Allow new posts', desc: 'Enable community posting' }, { label: 'Moderate new posts', desc: 'Require admin approval' }, { label: 'Allow comments', desc: 'Enable commenting on posts' }], i => i !== 1)}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={card}><h4 style={h4s}>Notification Settings</h4>{toggleRows([{ label: 'Email notifications' }, { label: 'Report alerts' }, { label: 'New user alerts' }], i => i < 2)}</div>
          <div style={card}><h4 style={h4s}>User Permissions</h4>{toggleRows([{ label: 'Allow skill submission' }, { label: 'Allow resource upload' }, { label: 'Allow direct messaging' }], () => true)}</div>
          <div style={card}>
            <h4 style={h4s}>Skill Categories</h4>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>{categories.map(c => <span key={c} style={badgeStyle('inactive')}>{c}</span>)}</div>
            <GhostBtn onClick={editCategories}>✏️ Edit Categories</GhostBtn>
          </div>
        </div>
      </div>
    </div>
  );

  const pages = { dashboard: renderDashboard, users: renderUsers, skills: renderSkills, matches: renderMatches, learning: renderLearning, community: renderCommunity, reports: renderReports, analytics: renderAnalytics, notifications: renderNotifications, settings: renderSettings };

  // ══════════════════════════════════════════════════════
  // MAIN RENDER
  // ══════════════════════════════════════════════════════
  return (
    <div style={{ minHeight: '100vh', fontFamily: FONT, background: PAGE_BG, color: '#1E293B', display: 'flex' }}>
      {modal && (
        <div onClick={() => setModal(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#FFF', borderRadius: '20px', padding: '28px', width: '100%', maxWidth: '480px', boxShadow: '0 20px 60px rgba(0,0,0,0.12)' }}>{modal}</div>
        </div>
      )}
      <div style={{ position: 'fixed', top: '80px', right: '24px', zIndex: 1100, display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {toasts.map(t => (
          <div key={t.id} style={{ padding: '12px 20px', borderRadius: '12px', fontSize: '13px', fontWeight: '600', boxShadow: '0 8px 24px rgba(0,0,0,0.1)', display: 'flex', alignItems: 'center', gap: '8px', backgroundColor: t.type === 'error' ? '#991B1B' : t.type === 'info' ? '#1E40AF' : C.primaryDeep, color: '#FFF' }}>
            <span>{t.type === 'error' ? '✕' : t.type === 'info' ? 'ℹ' : '✓'}</span><span>{t.msg}</span>
          </div>
        ))}
      </div>

      <aside style={{ width: '230px', backgroundColor: 'rgba(255, 255, 255, 0.4)', backdropFilter: 'blur(16px)', borderRight: '1px solid rgba(255, 255, 255, 0.7)', padding: '24px 16px', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
        <div style={{ fontSize: '20px', fontWeight: '800', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: '32px', height: '32px', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#FFF' }}><img src={LOGO_URL} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>
          <span>SkillSwap</span>
        </div>
        <span style={{ fontSize: '10px', fontWeight: '700', color: C.primary, backgroundColor: C.greenBg, padding: '3px 8px', borderRadius: '6px', marginBottom: '28px', display: 'inline-block', width: 'fit-content' }}>ADMIN</span>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
          {ADMIN_NAV.map(item => {
            const on = activePage === item.id;
            return (
              <button key={item.id} onClick={() => setActivePage(item.id)} style={{ textAlign: 'left', padding: '10px 16px', borderRadius: '14px', border: 'none', backgroundColor: on ? C.primary : 'transparent', color: on ? '#FFF' : C.textSoft, fontWeight: '700', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '15px' }}>{item.icon}</span><span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <button onClick={onLogout} style={{ textAlign: 'left', padding: '16px 16px 10px', borderRadius: '14px', border: 'none', backgroundColor: 'transparent', color: C.textSoft, fontWeight: '700', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', marginTop: '16px', borderTop: `1px solid ${C.borderLight}` }}>
          <span>🚪</span><span>Logout</span>
        </button>
      </aside>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: '100vh', minWidth: 0 }}>
        <header style={{ height: '60px', backgroundColor: 'rgba(255,255,255,0.5)', backdropFilter: 'blur(12px)', borderBottom: '1px solid rgba(255,255,255,0.7)', display: 'flex', alignItems: 'center', padding: '0 24px', gap: '14px', position: 'sticky', top: 0, zIndex: 30 }}>
          <h3 style={{ fontSize: '18px', fontWeight: '800', color: C.text, margin: 0 }}>{ADMIN_NAV.find(n => n.id === activePage)?.label}</h3>
          <div style={{ flex: 1 }} />
          <div style={{ position: 'relative' }}>
            <input type="text" placeholder="Search users + Enter" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { setUserFilters({ search: searchQuery, status: '', skill: '' }); setActivePage('users'); } }}
              style={{ padding: '8px 14px 8px 34px', borderRadius: '10px', border: `1px solid ${C.borderLight}`, backgroundColor: 'rgba(255,255,255,0.7)', color: C.textMid, fontSize: '13px', width: '200px' }} />
            <span style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', fontSize: '13px' }}>🔍</span>
          </div>
          <button onClick={() => setActivePage('notifications')} style={{ width: '36px', height: '36px', borderRadius: '10px', border: 'none', backgroundColor: 'rgba(130,179,167,0.1)', cursor: 'pointer', fontSize: '15px' }}>🔔</button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingLeft: '12px', borderLeft: `1px solid ${C.borderLight}` }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: C.primary, color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: '800' }}>{admin.name ? admin.name[0].toUpperCase() : 'A'}</div>
            <div><p style={{ fontSize: '12px', fontWeight: '700', margin: 0, color: C.textMid }}>{admin.name}</p><p style={{ fontSize: '10px', margin: 0, color: C.textMuted }}>{admin.email}</p></div>
          </div>
        </header>

        <main style={{ flex: 1, padding: '24px', overflowY: 'auto' }}>
          {error && <div style={{ background: C.redBg, color: '#991B1B', padding: '14px 18px', borderRadius: '12px', fontSize: '13px', fontWeight: '600', marginBottom: '18px' }}>{error}</div>}
          {(pages[activePage] || renderDashboard)()}
        </main>
      </div>
    </div>
  );
}
