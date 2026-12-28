'use strict';
/* Giao diện hệ thống ORDER Quán MIN (bố cục theo bản quan-min-order.html), mọi dữ liệu đi qua API */

/* ====================== HẰNG SỐ & TIỆN ÍCH ====================== */
const SIZES = { S: 'Nhỏ', M: 'Vừa', L: 'Lớn' };
const NOTE_PRESETS = ['Giảm đá', 'Giảm ngọt', 'Ít đá', 'Không đá', 'Không đường', 'Nhiều sữa', 'Mang về'];
const DENOMS = [500000, 200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000];
const BANKS = [['970436', 'Vietcombank'], ['970415', 'VietinBank'], ['970418', 'BIDV'], ['970405', 'Agribank'], ['970407', 'Techcombank'], ['970422', 'MB Bank'],
  ['970416', 'ACB'], ['970432', 'VPBank'], ['970423', 'TPBank'], ['970403', 'Sacombank'], ['970441', 'VIB'], ['970443', 'SHB']];
const ACTIONS = { HuyMonDaKhoa: 'Hủy món đã khóa', SuaMonDaKhoa: 'Sửa món đã khóa', HuyOrder: 'Hủy order', SuaHoaDon: 'Sửa hóa đơn', HuyHoaDon: 'Hủy hóa đơn',
  CapQuyen: 'Cấp quyền', ThuHoiQuyen: 'Thu hồi quyền', KhoaTaiKhoan: 'Khóa tài khoản', MoKhoaTaiKhoan: 'Mở khóa tài khoản', TaoTaiKhoan: 'Tạo tài khoản', SuaTaiKhoan: 'Sửa tài khoản' };
const DEMO = [['quanly', 'Admin@123', 'Quản lý Quán MIN', 'QuanLy'], ['nhanvien1', 'Nv@123', 'Nhân viên 1', 'NhanVien'], ['nhanvien2', 'Nv@123', 'Nhân viên 2', 'NhanVien']];

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => Math.round(n || 0).toLocaleString('vi-VN') + 'đ';
const k = n => (n / 1000).toLocaleString('vi-VN') + 'k';
const pad = n => String(n).padStart(2, '0');
const fmtDT = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const fmtTime = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtDay = key => { const [y, m, d] = key.split('-'); return `${d}/${m}/${y}`; };
const val = id => { const el = document.getElementById(id); return el ? el.value : ''; };
const uid = () => Math.random().toString(36).slice(2, 10);
const lineUnit = l => l.unit + (l.toppings || []).reduce((s, t) => s + t.price, 0);
const draftTotal = l => lineUnit(l) * l.qty;
const initials = n => String(n || '?').split(' ').filter(Boolean).slice(-2).map(w => w[0]).join('').toUpperCase();
const minsAgo = t => { const m = Math.max(0, Math.round((Date.now() - new Date(t)) / 60000)); return m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ ${m % 60} phút`; };
const ss = (key, v) => { try { if (v === undefined) return sessionStorage.getItem(key); if (v === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, v); } catch (e) { return null; } };
const bankName = bin => (BANKS.find(b => b[0] === bin) || [bin, 'Ngân hàng'])[1];

const U = {
  token: null, me: null, view: 'tables', tableId: null, drafts: {}, cat: 'all', q: '',
  pick: null, pay: null, edit: null, confirm: null, loginMsg: '',
  invQ: '', invDate: '', invStatus: 'all', revDate: dayKey(Date.now()), adminTab: 'menu',
  tables: [], menu: [], toppings: [], order: null, invoices: [], settings: null
};
const isMgr = () => U.me && U.me.role === 'QuanLy';
const canEditLocked = () => isMgr() || (U.me && (U.me.permissions || []).includes('EditLockedOrder'));
const draftOf = tid => (U.drafts[tid] = U.drafts[tid] || []);
const tableById = id => U.tables.find(t => t.id === id);

/* ====================== GỌI API ====================== */
async function api(method, path, body, token) {
  const headers = {}; const tk = token || U.token;
  if (tk) headers.Authorization = 'Bearer ' + tk;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try { res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }); }
  catch (e) { return { ok: false, status: 0, data: { error: 'Không kết nối được máy chủ' } }; }
  const text = await res.text(); let data;
  try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { error: 'Phản hồi không phải JSON' }; }
  if (res.status === 401 && !token && U.token && path !== '/api/auth/login') sessionExpired();
  return { ok: res.ok, status: res.status, data };
}
const errMsg = r => (r.data && r.data.error) || ('Lỗi ' + r.status);
function toast(msg, bad) { const d = document.createElement('div'); d.textContent = msg; if (bad) d.className = 'bad'; $('#toast').appendChild(d); setTimeout(() => d.remove(), 2800); }
function setErr(id, msg) { const el = document.getElementById(id); if (el) el.textContent = msg; }

/* ====================== MÃ QR (sinh tại trình duyệt từ chuỗi VietQR máy chủ trả về) ====================== */
function qrSrc(qr) {
  try { if (!window.qrcode || !qr) throw 0; const q = qrcode(0, 'M'); q.addData(qr.qrData); q.make(); return q.createDataURL(5, 2); }
  catch (e) { return qr ? qr.imageUrl : ''; }
}
function tlv(id, v) { return id + String(v.length).padStart(2, '0') + v; }
function crc16(s) { let c = 0xFFFF; for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) { c = (c & 0x8000) ? ((c << 1) ^ 0x1021) : (c << 1); c &= 0xFFFF; } } return c.toString(16).toUpperCase().padStart(4, '0'); }
function previewQr(amount, st) {
  const acc = tlv('00', 'A000000727') + tlv('01', tlv('00', st.bankBin) + tlv('01', st.accountNo)) + tlv('02', 'QRIBFTTA');
  let p = tlv('00', '01') + tlv('01', '12') + tlv('38', acc) + tlv('53', '704') + tlv('54', String(amount)) + tlv('58', 'VN') + tlv('62', tlv('08', 'Thanh toan min')) + '6304';
  return { qrData: p + crc16(p), imageUrl: '' };
}

/* ====================== RENDER ====================== */
async function render() {
  const app = $('#app');
  if (!U.token) { app.innerHTML = viewLogin(); U.loginMsg = ''; setTimeout(() => { const el = $('#lg-user'); if (el) el.focus(); }); return; }
  if ((U.view === 'revenue' || U.view === 'admin') && !isMgr()) U.view = 'tables';
  const views = { tables: viewTables, order: viewOrder, invoices: viewInvoices, revenue: viewRevenue, admin: viewAdmin };
  let html;
  try { html = await views[U.view](); }
  catch (e) { html = `<div class="card empty">${esc(e.message)}<br><br><button class="btn" data-act="nav" data-v="tables">← Danh sách bàn</button></div>`; }
  if (!U.token) return;
  app.innerHTML = viewTopbar() + `<main class="main">${html}</main>`;
}
async function go(view, opts) { Object.assign(U, opts || {}); U.view = view; window.scrollTo(0, 0); await render(); }
function sessionExpired() { U.token = null; U.me = null; ss('qm-token', null); closeModal(); U.loginMsg = 'Phiên đăng nhập đã hết hạn hoặc tài khoản đã bị khóa. Vui lòng đăng nhập lại.'; render(); }

function viewLogin() {
  return `<div class="login-wrap"><div class="login">
    <div class="brand"><div class="brand-mark">M</div><div><b>${esc(U.settings ? U.settings.shopName : 'Quán MIN')}</b><small>Hệ thống order</small></div></div>
    <form class="card" id="login-form" autocomplete="off">
      <h1>Đăng nhập</h1>
      <label class="field"><span>Tên đăng nhập</span><input type="text" id="lg-user"></label>
      <label class="field"><span>Mật khẩu</span><input type="password" id="lg-pass"></label>
      <label class="show-pass"><input type="checkbox" id="lg-show" data-change="show-pass"> Hiện mật khẩu</label>
      <div class="err" id="lg-err">${esc(U.loginMsg)}</div>
      <button class="btn primary lg block" type="submit">Đăng nhập</button>
    </form>
    <div class="demo-acc">
      <div class="label">Tài khoản dùng thử — bấm để điền</div>
      ${DEMO.map(([u, p, n, r]) => `<button type="button" data-act="fill-login" data-u="${u}" data-p="${p}">
        <span><b>${esc(u)}</b> / ${esc(p)}<br><span class="small muted">${esc(n)}</span></span>
        <span class="pill ${r === 'QuanLy' ? 'green' : ''}">${r === 'QuanLy' ? 'Quản lý' : 'Nhân viên'}</span></button>`).join('')}
    </div>
  </div></div>`;
}
function viewTopbar() {
  const tabs = [['tables', 'Bàn & Order'], ['invoices', 'Hóa đơn']];
  if (isMgr()) tabs.push(['revenue', 'Doanh thu'], ['admin', 'Quản lý']);
  const cur = U.view === 'order' ? 'tables' : U.view;
  return `<header class="topbar"><div class="topbar-in">
    <div class="brand"><div class="brand-mark">M</div><div><b>${esc(U.settings ? U.settings.shopName : 'Quán MIN')}</b><small>Order</small></div></div>
    <nav class="nav">${tabs.map(([v, l]) => `<button data-act="nav" data-v="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</nav>
    <div class="who"><div class="avatar">${esc(initials(U.me.fullName))}</div>
      <div class="meta"><b>${esc(U.me.fullName)}</b><span class="small muted">${isMgr() ? 'Quản lý' : 'Nhân viên'} · ${esc(U.me.username)}</span></div>
      <button class="btn sm" data-act="logout">Đăng xuất</button></div>
  </div></header>`;
}

/* ---------- Bàn ---------- */
async function viewTables() {
  const [r, me] = await Promise.all([api('GET', '/api/tables'), api('GET', '/api/auth/me')]);
  if (!r.ok) throw new Error(errMsg(r));
  if (me.ok) U.me = me.data;
  U.tables = r.data;
  const busy = U.tables.filter(t => t.orderNo);
  const pending = busy.reduce((s, t) => s + t.total, 0);
  return `<div class="page-head"><div><h1>Chọn bàn</h1><div class="muted">Bấm vào thẻ bàn để mở order cho khách</div></div>
    <div class="stats"><span class="pill amber"><span class="dot"></span>${busy.length} bàn đang phục vụ</span>
    <span class="pill green"><span class="dot"></span>${U.tables.length - busy.length} bàn trống</span>
    <span class="pill">Chưa thanh toán: <b class="num">&nbsp;${money(pending)}</b></span></div></div>
    <div class="tgrid">${U.tables.map(t => {
      const dr = (U.drafts[t.id] || []).length;
      if (!t.orderNo) return `<button class="tcard" data-act="open-table" data-id="${t.id}">
        <div class="tname">${esc(t.name)}</div><span class="pill green" style="justify-self:start">Trống</span>
        ${dr ? `<span class="small" style="color:var(--blue)">${dr} món chưa lưu</span>` : '<span class="small muted">Bấm để order</span>'}</button>`;
      const held = t.orderStatus === 'Held';
      return `<button class="tcard ${held ? 'busy' : 'busy'}" data-act="open-table" data-id="${t.id}">
        <div class="tname">${esc(t.name)}<span class="small muted num">${esc(t.orderNo)}</span></div>
        <span class="pill amber" style="justify-self:start">${held ? 'Đã cất hóa đơn' : 'Đang gọi món'} · ${minsAgo(t.createdAt)}</span>
        <div class="tamt num">${money(t.total)}</div>
        <span class="small muted">${t.itemCount} món${dr ? ` · <span style="color:var(--blue)">${dr} món chưa lưu</span>` : ''}</span></button>`;
    }).join('')}</div>`;
}

/* ---------- Order ---------- */
async function loadOrderData() {
  const [tb, m, tp] = await Promise.all([api('GET', '/api/tables'), api('GET', '/api/menu'), api('GET', '/api/toppings')]);
  if (!tb.ok) throw new Error(errMsg(tb));
  U.tables = tb.data; U.menu = m.ok ? m.data : []; U.toppings = tp.ok ? tp.data : [];
  const t = tableById(U.tableId);
  U.order = null;
  if (t && t.orderNo) { const o = await api('GET', '/api/orders/' + t.orderNo); if (o.ok) U.order = o.data; }
}
async function viewOrder() {
  await loadOrderData();
  const t = tableById(U.tableId);
  if (!t) { U.view = 'tables'; return viewTables(); }
  const cats = ['all', ...new Set(U.menu.map(m => m.category))];
  if (!cats.includes(U.cat)) U.cat = 'all';
  return `<div class="page-head"><div class="row"><button class="btn" data-act="nav" data-v="tables">← Danh sách bàn</button>
    <h1>${esc(t.name)}</h1></div></div>
    <div class="order-layout">
      <section>
        <div class="menu-tools">
          <input type="search" id="menu-q" data-input="menu-q" placeholder="Tìm món…" value="${esc(U.q)}" style="max-width:260px">
          <div class="chips">${cats.map(c => `<button class="chip ${U.cat === c ? 'on' : ''}" data-act="cat" data-c="${esc(c)}">${c === 'all' ? 'Tất cả' : esc(c)}</button>`).join('')}</div>
        </div>
        <div class="mgrid" id="menu-grid">${menuGrid()}</div>
      </section>
      <aside class="card ticket" id="ticket">${ticket()}</aside>
    </div>`;
}
function menuGrid() {
  const q = U.q.trim().toLowerCase();
  const list = U.menu.filter(m => (U.cat === 'all' || m.category === U.cat) && (!q || m.name.toLowerCase().includes(q)));
  if (!list.length) return `<div class="empty" style="grid-column:1/-1">Không có món phù hợp</div>`;
  return list.map(m => `<button class="mcard" data-act="pick" data-id="${m.id}" ${m.status === 'DangBan' ? '' : 'style="opacity:.5"'}>
    <div><div class="mname">${esc(m.name)}</div><div class="small muted">${esc(m.category)}</div></div>
    <div class="mprices num">${['S', 'M', 'L'].map(s => `<span>${SIZES[s]} <b>${k(m.prices[s])}</b></span>`).join('')}</div>
    ${m.status === 'DangBan' ? '' : '<span class="pill red" style="justify-self:start">Tạm ngừng bán</span>'}</button>`).join('');
}
function lineDesc(l) {
  const tops = (l.toppings || []).map(t => `+ ${esc(t.name)} (${k(t.price)})`).join(', ');
  const base = l.basePrice ?? l.unit;
  return `<div class="lsub">Size ${SIZES[l.size]} · ${money(base)}${tops ? ' · ' + tops : ''}</div>${l.note ? `<div class="lnote">Ghi chú: ${esc(l.note)}</div>` : ''}`;
}
function ticket() {
  const t = tableById(U.tableId); const o = U.order; const dr = draftOf(U.tableId);
  const savedSum = o ? o.total : 0; const draftSum = dr.reduce((s, l) => s + draftTotal(l), 0);
  const lockedHtml = o && o.lines.length ? `<div class="sec-title"><span class="label">${o.lines.every(l => l.locked) ? 'Đã lưu · đã khóa' : 'Đã lưu'}</span></div>
    ${o.lines.map(l => `<div class="line ${l.locked ? 'locked' : ''}">
      <div><div class="lname">${l.quantity} × ${esc(l.name)}</div>${lineDesc(l)}</div>
      <div class="lprice num">${money(l.lineTotal)}</div>
      <div class="lctrl"><span></span><button class="btn sm danger" data-act="cancel-line" data-lid="${l.lineId}">Hủy món</button></div>
    </div>`).join('')}` : '';
  const draftHtml = dr.length ? `<div class="sec-title"><span class="label" style="color:var(--blue)">Món mới · chưa lưu</span></div>
    ${dr.map(l => `<div class="line">
      <div><div class="lname">${esc(l.name)}</div>${lineDesc(l)}</div>
      <div class="lprice num">${money(draftTotal(l))}</div>
      <div class="lctrl"><div class="qty"><button class="icon-btn" data-act="d-dec" data-lid="${l.lid}" aria-label="Giảm">−</button><b class="num">${l.qty}</b><button class="icon-btn" data-act="d-inc" data-lid="${l.lid}" aria-label="Tăng">+</button></div>
      <div class="row" style="gap:4px"><button class="btn sm ghost" data-act="d-edit" data-lid="${l.lid}">Sửa</button><button class="btn sm danger" data-act="d-del" data-lid="${l.lid}">Xóa</button></div></div>
    </div>`).join('')}` : '';
  return `<div class="ticket-head"><div><h2>${esc(t.name)}</h2><div class="small muted">${o ? `Order <b class="num">${esc(o.orderNo)}</b> · mở lúc ${fmtTime(o.createdAt)} · ${esc(o.createdBy)}` : 'Order mới'}</div></div>
    ${o || dr.length ? `<button class="btn sm danger" data-act="cancel-order">Hủy order</button>` : ''}</div>
    <div class="ticket-body">${lockedHtml || draftHtml ? lockedHtml + draftHtml : `<div class="empty">Chưa có món nào.<br>Chọn món từ thực đơn bên trái.</div>`}</div>
    <div class="ticket-foot">
      ${o ? `<div class="sumrow small"><span class="muted">Đã lưu</span><span class="num">${money(savedSum)}</span></div>` : ''}
      ${dr.length ? `<div class="sumrow small"><span class="muted">Món mới</span><span class="num">${money(draftSum)}</span></div>` : ''}
      <div class="sumrow total"><span>Tổng cộng</span><span class="num">${money(savedSum + draftSum)}</span></div>
      <div class="grid2">
        <button class="btn lg" data-act="save-order" ${dr.length ? '' : 'disabled'}>Cất hóa đơn</button>
        <button class="btn primary lg" data-act="checkout" ${savedSum + draftSum > 0 ? '' : 'disabled'}>Tính tiền</button>
      </div>
      ${o ? `<div class="tools3"><button class="btn sm" data-act="provisional" ${o.lines.length ? '' : 'disabled'}>Tạm tính</button><button class="btn sm" data-act="move">Chuyển bàn</button><button class="btn sm" data-act="merge">Gộp bàn</button></div>` : ''}
      <div class="small muted">Món đã lưu sẽ bị khóa. Muốn hủy món đã lưu cần tài khoản quản lý${U.me.role !== 'QuanLy' && canEditLocked() ? ' (bạn đã được cấp quyền này)' : ''}.</div>
    </div>`;
}
function refreshTicket() { const el = $('#ticket'); if (el) el.innerHTML = ticket(); }
async function reloadOrder() { await loadOrderData(); refreshTicket(); }

/* Lưu món nháp lên máy chủ rồi cất hóa đơn (khóa món) */
async function commitDraft() {
  const dr = draftOf(U.tableId);
  let no = U.order ? U.order.orderNo : null;
  if (!dr.length) return no;
  if (!no) {
    const r = await api('POST', '/api/orders', { tableId: U.tableId });
    if (!r.ok) { toast(errMsg(r), true); return null; }
    no = r.data.orderNo;
  }
  while (dr.length) {
    const l = dr[0];
    const r = await api('POST', `/api/orders/${no}/items`, { menuItemId: l.menuId, size: l.size, quantity: l.qty, toppingIds: l.toppings.map(t => t.id), note: l.note });
    if (!r.ok) { toast(`${l.name}: ${errMsg(r)}`, true); await reloadOrder(); return null; }
    dr.shift();
  }
  const h = await api('POST', `/api/orders/${no}/hold`);
  if (!h.ok) { toast(errMsg(h), true); await reloadOrder(); return null; }
  U.order = h.data;
  return no;
}

/* ---------- Hóa đơn ---------- */
async function viewInvoices() {
  const r = await api('GET', '/api/invoices');
  if (!r.ok) throw new Error(errMsg(r));
  U.invoices = r.data;
  return `<div class="page-head"><div><h1>Hóa đơn</h1><div class="muted">Tìm theo số order để xem lại, in lại${isMgr() ? ', sửa hoặc hủy' : ''}</div></div></div>
    <div class="filters">
      <input type="search" id="inv-q" data-input="inv-q" placeholder="Số order, số hóa đơn hoặc bàn…" value="${esc(U.invQ)}">
      <input type="date" id="inv-date" data-change="inv-date" value="${esc(U.invDate)}">
      <select id="inv-status" data-change="inv-status">
        ${[['all', 'Tất cả trạng thái'], ['Paid', 'Đã thanh toán'], ['Cancelled', 'Đã hủy'], ['edited', 'Đã chỉnh sửa']].map(([v, l]) => `<option value="${v}" ${U.invStatus === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      ${U.invQ || U.invDate || U.invStatus !== 'all' ? `<button class="btn" data-act="inv-clear" style="flex:0 0 auto">Bỏ lọc</button>` : ''}
    </div>
    <div class="card" id="inv-list">${invoiceTable()}</div>`;
}
function filteredInvoices() {
  const q = U.invQ.trim().toLowerCase();
  return U.invoices.filter(i =>
    (!q || i.invoiceNo.toLowerCase().includes(q) || i.orderNo.toLowerCase().includes(q) || i.tableName.toLowerCase().includes(q)) &&
    (!U.invDate || dayKey(i.paidAt) === U.invDate) &&
    (U.invStatus === 'all' || (U.invStatus === 'edited' ? !!i.editedBy : i.status === U.invStatus)));
}
function invoiceTable() {
  const list = filteredInvoices();
  if (!list.length) return `<div class="empty">Không tìm thấy hóa đơn nào</div>`;
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Số HĐ</th><th>Số order</th><th>Thời gian</th><th>Bàn</th><th>Thanh toán</th><th>Trạng thái</th><th class="r">Tổng tiền</th></tr></thead><tbody>
    ${list.slice(0, 200).map(i => `<tr class="click ${i.status === 'Cancelled' ? 'void' : ''}" data-act="inv-open" data-no="${esc(i.invoiceNo)}">
      <td class="num"><b>${esc(i.invoiceNo)}</b></td><td class="num">${esc(i.orderNo)}</td><td class="num">${fmtDT(i.paidAt)}</td><td>${esc(i.tableName)}</td>
      <td>${i.method === 'Cash' ? '<span class="pill">Tiền mặt</span>' : '<span class="pill blue">Chuyển khoản</span>'}</td>
      <td>${i.status === 'Cancelled' ? '<span class="pill red">Đã hủy</span>' : '<span class="pill green">Đã thanh toán</span>'}${i.editedBy ? ' <span class="pill amber">Đã sửa</span>' : ''}</td>
      <td class="r num amt"><b>${money(i.total)}</b></td></tr>`).join('')}
    </tbody></table></div>${list.length > 200 ? `<div class="small muted card-pad">Hiển thị 200 / ${list.length} hóa đơn. Dùng bộ lọc để thu hẹp.</div>` : ''}`;
}

/* ---------- Doanh thu ---------- */
async function viewRevenue() {
  const key = U.revDate;
  const base = new Date(key + 'T12:00:00');
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(base); d.setDate(d.getDate() - 6 + i); return dayKey(d); });
  const [r, t, ...week] = await Promise.all([api('GET', '/api/revenue/daily?date=' + key), api('GET', '/api/reports/top-items?date=' + key), ...days.map(d => api('GET', '/api/revenue/daily?date=' + d))]);
  if (!r.ok) throw new Error(errMsg(r));
  const R = r.data; const top = t.ok ? t.data.items.slice(0, 8) : [];
  const hours = Array.from({ length: 16 }, (_, i) => i + 7);
  const paid = R.invoices.filter(i => i.status === 'Paid');
  const byH = hours.map(h => paid.filter(i => new Date(i.paidAt).getHours() === h).reduce((s, i) => s + i.total, 0));
  const maxH = Math.max(...byH, 1);
  const byD = week.map(w => w.ok ? w.data.total : 0); const maxD = Math.max(...byD, 1);
  const isToday = key === dayKey(Date.now());
  return `<div class="page-head"><div><h1>Doanh thu ${isToday ? 'hôm nay' : 'ngày ' + fmtDay(key)}</h1><div class="muted">Chỉ tính hóa đơn đã thanh toán. Hóa đơn bị hủy hoặc sửa được cập nhật ngay.</div></div>
    <div class="row"><button class="btn" data-act="rev-shift" data-d="-1" aria-label="Ngày trước">‹</button>
    <input type="date" id="rev-date" data-change="rev-date" value="${key}" style="width:auto">
    <button class="btn" data-act="rev-shift" data-d="1" aria-label="Ngày sau">›</button>
    ${isToday ? '' : '<button class="btn" data-act="rev-today">Hôm nay</button>'}</div></div>
    <div class="kpis">
      <div class="card kpi hero"><div class="label">Doanh thu</div><div class="v num">${money(R.total)}</div></div>
      <div class="card kpi"><div class="label">Số hóa đơn</div><div class="v num">${R.invoiceCount}</div><div class="small muted">TB ${money(R.invoiceCount ? R.total / R.invoiceCount : 0)}/hóa đơn</div></div>
      <div class="card kpi"><div class="label">Tiền mặt / Chuyển khoản</div>
        <div class="split" style="margin:10px 0 6px"><i style="width:${R.total ? R.cash / R.total * 100 : 0}%;background:var(--accent)"></i><i style="width:${R.total ? R.transfer / R.total * 100 : 0}%;background:var(--blue)"></i></div>
        <div class="small num"><span style="color:var(--accent)">■</span> ${money(R.cash)} &nbsp; <span style="color:var(--blue)">■</span> ${money(R.transfer)}</div></div>
      <div class="card kpi"><div class="label">Hủy · Sửa</div><div class="v num">${R.cancelledCount} · ${R.editedCount}</div><div class="small muted">Giá trị đã hủy ${money(R.cancelledTotal)}</div></div>
    </div>
    <div class="charts">
      <div class="card card-pad"><div class="row" style="justify-content:space-between;margin-bottom:6px"><h3 style="font-size:15px">Theo giờ</h3><span class="small muted">7h – 22h</span></div>
        <div class="bars">${byH.map((v, i) => `<div class="bar ${v === Math.max(...byH) && v > 0 ? 'hi show' : ''}" title="${hours[i]}h: ${money(v)}"><em class="num">${v ? k(v) : ''}</em><i style="height:${v / maxH * 100}%"></i></div>`).join('')}</div>
        <div class="xlab">${hours.map(h => `<span>${h % 2 ? '' : h + 'h'}</span>`).join('')}</div></div>
      <div class="card card-pad"><div class="row" style="justify-content:space-between;margin-bottom:6px"><h3 style="font-size:15px">7 ngày gần nhất</h3><span class="small muted">đến ${fmtDay(key)}</span></div>
        <div class="bars">${byD.map((v, i) => `<div class="bar ${i === 6 ? 'hi show' : 'lo'}" title="${fmtDay(days[i])}: ${money(v)}"><em class="num">${v ? k(Math.round(v / 1000) * 1000) : ''}</em><i style="height:${v / maxD * 100}%"></i></div>`).join('')}</div>
        <div class="xlab">${days.map(d => `<span>${d.slice(8)}/${d.slice(5, 7)}</span>`).join('')}</div></div>
    </div>
    <div class="charts">
      <div class="card"><div class="card-pad" style="padding-bottom:0"><h3 style="font-size:15px">Hóa đơn trong ngày</h3></div>
        ${R.invoices.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Số HĐ</th><th>Giờ</th><th>Bàn</th><th>Trạng thái</th><th class="r">Tiền</th></tr></thead><tbody>
        ${R.invoices.map(i => `<tr class="click ${i.status === 'Cancelled' ? 'void' : ''}" data-act="inv-open" data-no="${esc(i.invoiceNo)}"><td class="num"><b>${esc(i.invoiceNo)}</b></td><td class="num">${fmtTime(i.paidAt)}</td><td>${esc(i.tableName)}</td>
        <td>${i.status === 'Cancelled' ? '<span class="pill red">Đã hủy</span>' : '<span class="pill green">Đã TT</span>'}${i.edited ? ' <span class="pill amber">Đã sửa</span>' : ''}</td><td class="r num amt">${money(i.total)}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty">Chưa có hóa đơn trong ngày</div>'}</div>
      <div class="card"><div class="card-pad" style="padding-bottom:0"><h3 style="font-size:15px">Món bán chạy</h3></div>
        ${top.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Món</th><th class="r">SL</th><th class="r">Doanh thu</th></tr></thead><tbody>
        ${top.map(x => `<tr><td>${esc(x.name)}</td><td class="r num">${x.quantity}</td><td class="r num">${money(x.revenue)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Chưa có dữ liệu</div>'}</div>
    </div>`;
}

/* ---------- Quản lý ---------- */
async function viewAdmin() {
  const tabs = [['menu', 'Thực đơn'], ['topping', 'Topping'], ['tables', 'Bàn'], ['users', 'Tài khoản & phân quyền'], ['audit', 'Nhật ký hủy/sửa'], ['settings', 'Cửa hàng & ngân hàng']];
  const body = await { menu: adminMenu, topping: adminTopping, tables: adminTables, users: adminUsers, audit: adminAudit, settings: adminSettings }[U.adminTab]();
  return `<div class="page-head"><h1>Quản lý</h1></div>
    <div class="tabs">${tabs.map(([v, l]) => `<button class="${U.adminTab === v ? 'on' : ''}" data-act="admin-tab" data-v="${v}">${l}</button>`).join('')}</div>${body}`;
}
async function adminMenu() {
  const r = await api('GET', '/api/menu'); if (!r.ok) throw new Error(errMsg(r)); U.menu = r.data;
  return `<div class="row" style="justify-content:space-between;margin-bottom:12px"><span class="muted">${U.menu.length} món · mỗi món có 3 size Nhỏ / Vừa / Lớn, giá tăng dần</span><button class="btn primary" data-act="menu-edit">+ Thêm món</button></div>
  <div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Món</th><th>Nhóm</th><th class="r">Nhỏ</th><th class="r">Vừa</th><th class="r">Lớn</th><th>Đang bán</th><th></th></tr></thead><tbody>
  ${U.menu.map(m => `<tr><td><b>${esc(m.name)}</b></td><td>${esc(m.category)}</td>${['S', 'M', 'L'].map(s => `<td class="r num">${money(m.prices[s])}</td>`).join('')}
    <td><label class="switch"><input type="checkbox" data-change="menu-active" data-id="${m.id}" ${m.status === 'DangBan' ? 'checked' : ''}><span class="tr"></span></label></td>
    <td class="r" style="white-space:nowrap"><button class="btn sm" data-act="menu-edit" data-id="${m.id}">Sửa</button> <button class="btn sm danger" data-act="menu-del" data-id="${m.id}">Xóa</button></td></tr>`).join('')}
  </tbody></table></div>`;
}
async function adminTopping() {
  const r = await api('GET', '/api/toppings'); if (!r.ok) throw new Error(errMsg(r)); U.toppings = r.data;
  return `<div class="row" style="justify-content:space-between;margin-bottom:12px"><span class="muted">Topping được cộng thêm vào giá món</span><button class="btn primary" data-act="top-edit">+ Thêm topping</button></div>
  <div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Topping</th><th class="r">Giá thêm</th><th>Đang bán</th><th></th></tr></thead><tbody>
  ${U.toppings.map(t => `<tr><td><b>${esc(t.name)}</b></td><td class="r num">${money(t.price)}</td>
    <td><label class="switch"><input type="checkbox" data-change="top-active" data-id="${t.id}" ${t.active ? 'checked' : ''}><span class="tr"></span></label></td>
    <td class="r" style="white-space:nowrap"><button class="btn sm" data-act="top-edit" data-id="${t.id}">Sửa</button> <button class="btn sm danger" data-act="top-del" data-id="${t.id}">Xóa</button></td></tr>`).join('')}
  </tbody></table></div>`;
}
async function adminTables() {
  const r = await api('GET', '/api/tables'); if (!r.ok) throw new Error(errMsg(r)); U.tables = r.data;
  return `<div class="row" style="justify-content:space-between;margin-bottom:12px"><span class="muted">${U.tables.length} bàn</span><button class="btn primary" data-act="table-add">+ Thêm bàn</button></div>
  <div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Tên bàn</th><th>Trạng thái</th><th></th></tr></thead><tbody>
  ${U.tables.map(t => `<tr><td><b>${esc(t.name)}</b></td><td>${t.orderNo ? `<span class="pill amber">Đang phục vụ · ${esc(t.orderNo)}</span>` : '<span class="pill green">Trống</span>'}</td>
    <td class="r" style="white-space:nowrap"><button class="btn sm" data-act="table-rename" data-id="${t.id}">Đổi tên</button> <button class="btn sm danger" data-act="table-del" data-id="${t.id}" ${t.orderNo ? 'disabled title="Bàn đang có order"' : ''}>Xóa</button></td></tr>`).join('')}
  </tbody></table></div>`;
}
async function adminUsers() {
  const r = await api('GET', '/api/users'); if (!r.ok) throw new Error(errMsg(r)); U.users = r.data;
  return `<div class="row" style="justify-content:space-between;margin-bottom:12px"><span class="muted">Bật quyền cho nhân viên khi cần sửa sai order. Quản lý luôn có đủ quyền.</span><button class="btn primary" data-act="user-edit">+ Thêm tài khoản</button></div>
  <div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Nhân viên</th><th>Tên đăng nhập</th><th>Vai trò</th><th>Quyền được cấp</th><th>Hoạt động</th><th></th></tr></thead><tbody>
  ${U.users.map(u => `<tr><td><b>${esc(u.fullName)}</b></td><td class="num">${esc(u.username)}</td>
    <td>${u.role === 'QuanLy' ? '<span class="pill green">Quản lý</span>' : '<span class="pill">Nhân viên</span>'}</td>
    <td>${u.role === 'QuanLy' ? '<span class="small muted">Toàn quyền</span>' : `<label class="switch"><input type="checkbox" data-change="perm" data-u="${esc(u.username)}" ${u.permissions.includes('EditLockedOrder') ? 'checked' : ''}><span class="tr"></span>Sửa/hủy món đã khóa, hủy order đã cất</label>`}</td>
    <td><label class="switch"><input type="checkbox" data-change="user-active" data-u="${esc(u.username)}" ${u.status === 'Active' ? 'checked' : ''} ${u.username === U.me.username ? 'disabled' : ''}><span class="tr"></span></label></td>
    <td class="r" style="white-space:nowrap"><button class="btn sm" data-act="user-edit" data-u="${esc(u.username)}">Sửa</button></td></tr>`).join('')}
  </tbody></table></div>
  <div class="small muted" style="margin-top:10px">Sửa và hủy hóa đơn, xem doanh thu chỉ dành cho Quản lý (theo mục 4, 5 của tài liệu mô tả).</div>`;
}
async function adminAudit() {
  const r = await api('GET', '/api/audit'); if (!r.ok) throw new Error(errMsg(r));
  return `<div class="row" style="justify-content:space-between;margin-bottom:12px"><span class="muted">Mọi thao tác hủy món, hủy order, sửa/hủy hóa đơn, phân quyền và tài khoản đều được ghi lại</span><button class="btn" data-act="refresh">Làm mới</button></div>
  <div class="card tbl-wrap">${r.data.length ? `<table class="tbl"><thead><tr><th>#</th><th>Thời gian</th><th>Người thực hiện</th><th>Thao tác</th><th>Đối tượng</th><th>Chi tiết</th></tr></thead><tbody>
  ${r.data.map(a => `<tr><td class="num muted">${a.id}</td><td class="num">${fmtDT(a.time)}</td><td>${esc(a.user)}</td><td>${esc(ACTIONS[a.action] || a.action)}</td><td class="num">${esc(a.target)}</td><td>${esc(a.detail)}</td></tr>`).join('')}
  </tbody></table>` : '<div class="empty">Chưa có thao tác nào</div>'}</div>`;
}
async function adminSettings() {
  const r = await api('GET', '/api/settings'); if (r.ok) U.settings = r.data;
  const st = U.settings; const qr = previewQr(10000, st);
  return `<div class="two-col">
  <form class="card card-pad" id="settings-form" style="display:grid;gap:12px">
    <h3 style="font-size:16px">Thông tin cửa hàng</h3>
    <label class="field"><span>Tên quán</span><input type="text" id="s-shop" value="${esc(st.shopName)}"></label>
    <label class="field"><span>Địa chỉ</span><input type="text" id="s-addr" value="${esc(st.address)}"></label>
    <label class="field"><span>Điện thoại</span><input type="text" id="s-phone" value="${esc(st.phone)}"></label>
    <h3 style="font-size:16px;margin-top:6px">Tài khoản nhận chuyển khoản (của quản lý)</h3>
    <label class="field"><span>Ngân hàng</span><select id="s-bank">${BANKS.map(([b, n]) => `<option value="${b}" ${st.bankBin === b ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="field"><span>Số tài khoản</span><input type="text" id="s-acc" inputmode="numeric" value="${esc(st.accountNo)}"></label>
    <label class="field"><span>Tên chủ tài khoản</span><input type="text" id="s-accname" value="${esc(st.accountName)}"></label>
    <div class="err" id="s-err"></div>
    <div><button class="btn primary" type="submit">Lưu thay đổi</button></div>
  </form>
  <div style="display:grid;gap:16px;align-content:start">
    <div class="card card-pad" style="display:grid;gap:10px">
      <h3 style="font-size:16px">Xem trước mã QR</h3>
      <div class="qr-wrap"><img data-qr src="${qrSrc(qr)}" alt="Mã QR mẫu 10.000đ">
        <dl class="kv"><dt>Ngân hàng</dt><dd>${esc(st.bankName)}</dd><dt>Số TK</dt><dd class="num">${esc(st.accountNo)}</dd><dt>Chủ TK</dt><dd>${esc(st.accountName)}</dd><dt>Số tiền</dt><dd class="num">10.000đ (mẫu)</dd><dt>Nội dung</dt><dd>Thanh toan min</dd></dl></div>
      <div class="notice blue">Mã QR theo chuẩn VietQR (NAPAS). Quét bằng app ngân hàng sẽ tự điền số tiền và nội dung "Thanh toan min". Hãy thay số tài khoản mẫu bằng tài khoản thật trước khi dùng.</div>
    </div>
    <div class="card card-pad" style="display:grid;gap:10px">
      <h3 style="font-size:16px">Dữ liệu</h3>
      <div class="small muted">Dữ liệu lưu trong bộ nhớ máy chủ, khởi động lại máy chủ sẽ quay về dữ liệu mẫu. Hóa đơn của 6 ngày trước là dữ liệu mẫu cho biểu đồ.</div>
      <div class="row"><button class="btn danger" data-act="reset-data">Khôi phục dữ liệu mẫu</button><button class="btn danger" data-act="clear-sales">Xóa toàn bộ order & hóa đơn</button></div>
    </div>
  </div></div>`;
}

/* ====================== MODAL ====================== */
function openModal(html, cls = '') {
  const cur = $('#modal-root .modal');
  if (cur) { const st = cur.scrollTop; cur.className = 'modal ' + cls; cur.innerHTML = html; cur.scrollTop = st; return; }
  $('#modal-root').innerHTML = `<div class="overlay"><div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div></div>`;
}
function closeModal() { $('#modal-root').innerHTML = ''; U.pick = null; U.pay = null; U.edit = null; U.confirm = null; }
const mHead = t => `<div class="modal-head"><h2>${t}</h2><button class="icon-btn" data-act="close" aria-label="Đóng">✕</button></div>`;

/* Xác nhận (có thể cần tài khoản Quản lý nhập ngay trên máy) */
function confirmAction({ title, message, needAuth, needReason, okText = 'Xác nhận', danger = true, run, done }) {
  U.confirm = { needAuth, needReason, run, done };
  openModal(`${mHead(esc(title))}<div class="modal-body">
    ${message ? `<div>${message}</div>` : ''}
    ${needAuth ? `<div class="notice">Món đã khóa, cần tài khoản Quản lý. Nhờ quản lý nhập tài khoản để xác nhận thao tác này.</div>
      <div class="grid2"><label class="field"><span>Tài khoản quản lý</span><input type="text" id="ca-user" autocomplete="off"></label>
      <label class="field"><span>Mật khẩu</span><input type="password" id="ca-pass"></label></div>` : ''}
    ${needReason ? `<label class="field"><span>Lý do</span><textarea id="ca-reason" placeholder="VD: nhân viên nhập nhầm món, khách đổi ý…"></textarea></label>` : ''}
    <div class="err" id="ca-err"></div></div>
    <div class="modal-foot"><button class="btn" data-act="close">Quay lại</button><button class="btn ${danger ? 'solid-danger' : 'primary'}" data-act="confirm-ok">${esc(okText)}</button></div>`);
  setTimeout(() => { const f = document.getElementById(needAuth ? 'ca-user' : 'ca-reason'); if (f) f.focus(); });
}

/* Chọn món */
function openPick(menuId, editLid) {
  let p;
  if (editLid) {
    const l = draftOf(U.tableId).find(x => x.lid === editLid);
    const parts = (l.note || '').split(', ');
    p = { menuId: l.menuId, size: l.size, tops: l.toppings.map(t => t.id), presets: parts.filter(x => NOTE_PRESETS.includes(x)), note: parts.filter(x => x && !NOTE_PRESETS.includes(x)).join(', '), qty: l.qty, editLid };
  } else {
    const m = U.menu.find(x => x.id === menuId);
    if (!m) return;
    if (m.status !== 'DangBan') return toast('Món đang tạm ngừng bán', true);
    p = { menuId, size: 'M', tops: [], presets: [], note: '', qty: 1, editLid: null };
  }
  U.pick = p; renderPick();
}
function renderPick() {
  const p = U.pick; const m = U.menu.find(x => x.id === p.menuId);
  const tops = U.toppings.filter(t => t.active || p.tops.includes(t.id));
  const unit = m.prices[p.size] + p.tops.reduce((s, id) => s + ((U.toppings.find(t => t.id === id) || {}).price || 0), 0);
  openModal(`${mHead(esc(m.name))}<div class="modal-body">
    <div><div class="label" style="margin-bottom:6px">Size</div><div class="seg">${['S', 'M', 'L'].map(s => `<button data-act="p-size" data-s="${s}" class="${p.size === s ? 'on' : ''}"><span>${SIZES[s]}</span><b class="num">${money(m.prices[s])}</b></button>`).join('')}</div></div>
    <div><div class="label" style="margin-bottom:6px">Topping (tính thêm tiền)</div><div class="tops">${tops.map(t => `<button data-act="p-top" data-id="${t.id}" class="${p.tops.includes(t.id) ? 'on' : ''}"><span>${esc(t.name)}</span><span class="num">+${k(t.price)}</span></button>`).join('')}</div></div>
    <div><div class="label" style="margin-bottom:6px">Ghi chú</div>
      <div class="chips" style="margin-bottom:8px">${NOTE_PRESETS.map(n => `<button class="chip ${p.presets.includes(n) ? 'on' : ''}" data-act="p-preset" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>
      <textarea id="p-note" data-input="p-note" maxlength="200" placeholder="Ghi chú khác cho món…" style="min-height:44px">${esc(p.note)}</textarea></div>
    </div>
    <div class="modal-foot" style="justify-content:space-between">
      <div class="qty"><button class="icon-btn" data-act="p-qty" data-d="-1" aria-label="Giảm">−</button><b class="num" style="font-size:16px">${p.qty}</b><button class="icon-btn" data-act="p-qty" data-d="1" aria-label="Tăng">+</button></div>
      <button class="btn primary lg" data-act="p-add">${p.editLid ? 'Cập nhật' : 'Thêm vào order'} · <span class="num">${money(unit * p.qty)}</span></button>
    </div>`);
}

/* Thanh toán */
async function openPay() {
  const no = await commitDraft();
  if (!no) return;
  await reloadOrder();
  const pr = await api('GET', `/api/orders/${no}/provisional`);
  if (!pr.ok) return toast(errMsg(pr), true);
  U.pay = { orderNo: no, total: pr.data.total, qr: pr.data.qr, tableName: pr.data.tableName, method: 'Cash', den: [], typed: null };
  renderPay();
}
const payGiven = () => U.pay.typed != null ? U.pay.typed : U.pay.den.reduce((s, x) => s + x, 0);
function renderPay() {
  const p = U.pay; const total = p.total; const st = U.settings || {};
  let body;
  if (p.method === 'Cash') {
    const sugg = [...new Set([total, Math.ceil(total / 10000) * 10000, Math.ceil(total / 50000) * 50000, Math.ceil(total / 100000) * 100000, 200000, 500000].filter(v => v >= total))].slice(0, 4);
    body = `<div><div class="label" style="margin-bottom:6px">Gợi ý nhanh</div><div class="chips">${sugg.map(v => `<button class="chip" data-act="pay-set" data-v="${v}">${v === total ? 'Đúng số tiền · ' : ''}${money(v)}</button>`).join('')}</div></div>
      <div><div class="row" style="justify-content:space-between;margin-bottom:6px"><span class="label">Mệnh giá khách đưa (bấm để cộng)</span><button class="btn sm ghost" data-act="pay-set" data-v="0">Nhập lại</button></div>
      <div class="denoms">${DENOMS.map(d => `<button data-act="pay-add" data-v="${d}" class="num">${d.toLocaleString('vi-VN')}</button>`).join('')}</div>
      <div class="small muted num" id="den-list" style="margin-top:6px">${denList()}</div></div>
      <label class="field"><span>Hoặc nhập số tiền khách đưa</span><input type="number" id="pay-given" data-input="pay-given" min="0" step="1000" value="${payGiven() || ''}" placeholder="0"></label>
      <div class="change-box" id="change-box">${changeBox()}</div>`;
  } else {
    body = `<div class="qr-wrap"><img data-qr src="${qrSrc(p.qr)}" alt="Mã QR chuyển khoản ${money(total)}">
      <dl class="kv"><dt>Ngân hàng</dt><dd>${esc(p.qr.bankName)}</dd><dt>Số TK</dt><dd class="num">${esc(p.qr.bankAccount)}</dd><dt>Chủ TK</dt><dd>${esc(p.qr.accountName)}</dd>
      <dt>Số tiền</dt><dd class="num" style="color:var(--accent)">${money(total)}</dd><dt>Nội dung</dt><dd>${esc(p.qr.content)}</dd></dl></div>
      <div class="notice blue">Khách quét mã bằng app ngân hàng — số tiền và nội dung đã điền sẵn. Kiểm tra tiền đã về tài khoản rồi bấm xác nhận.</div>`;
  }
  openModal(`${mHead('Thanh toán · ' + esc(p.tableName))}<div class="modal-body">
    <div class="paytotal"><div class="label">Khách cần trả · order ${esc(p.orderNo)}</div><div class="big num">${money(total)}</div></div>
    <div class="seg"><button data-act="pay-method" data-m="Cash" class="${p.method === 'Cash' ? 'on' : ''}"><b>Tiền mặt</b></button><button data-act="pay-method" data-m="Transfer" class="${p.method === 'Transfer' ? 'on' : ''}"><b>Chuyển khoản</b></button></div>
    ${body}<div class="err" id="pay-err"></div></div>
    <div class="modal-foot"><button class="btn" data-act="close">Để sau</button>
    <button class="btn primary lg" id="pay-ok" data-act="pay-ok" ${p.method === 'Cash' && payGiven() < total ? 'disabled' : ''}>${p.method === 'Cash' ? 'Xác nhận đã thu tiền' : 'Đã nhận chuyển khoản'}</button></div>`, 'wide');
}
const denList = () => U.pay.typed == null && U.pay.den.length ? U.pay.den.map(d => d.toLocaleString('vi-VN')).join(' + ') : '';
function changeBox() {
  const g = payGiven(); const ch = g - U.pay.total;
  return `<div><div class="label">Khách đưa</div><div class="v num">${money(g)}</div></div>
    <div><div class="label">${ch >= 0 ? 'Tiền thừa trả khách' : 'Còn thiếu'}</div><div class="v num ${ch >= 0 ? 'ok' : 'bad'}">${money(Math.abs(ch))}</div></div>`;
}
function refreshPayCash() {
  const cb = $('#change-box'); if (cb) cb.innerHTML = changeBox();
  const dl = $('#den-list'); if (dl) dl.textContent = denList();
  const ok = $('#pay-ok'); if (ok) ok.disabled = payGiven() < U.pay.total;
  const inp = $('#pay-given'); if (inp && document.activeElement !== inp) inp.value = payGiven() || '';
}

/* Hóa đơn: phiếu in và chi tiết */
function receiptHTML(inv) {
  const st = U.settings || { shopName: 'Quán MIN', address: '', phone: '' };
  return `<div class="receipt">
    ${inv.status === 'Cancelled' ? '<div class="stamp">ĐÃ HỦY</div>' : ''}
    <div class="c"><h3>${esc(st.shopName)}</h3><div class="sub">${esc(st.address)}${st.phone ? '<br>ĐT: ' + esc(st.phone) : ''}</div></div>
    <div class="hr"></div>
    <div class="c" style="font-weight:700;font-size:14px">HÓA ĐƠN THANH TOÁN${inv.editedBy ? '<div class="sub" style="font-weight:400">(đã điều chỉnh)</div>' : ''}</div>
    <table style="margin-top:6px"><tr><td>Số HĐ:</td><td class="r"><b>${esc(inv.invoiceNo)}</b></td></tr><tr><td>Số order:</td><td class="r"><b>${esc(inv.orderNo)}</b></td></tr>
    <tr><td>Thời gian:</td><td class="r">${fmtDT(inv.paidAt)}</td></tr><tr><td>Bàn:</td><td class="r">${esc(inv.tableName)}</td></tr><tr><td>Thu ngân:</td><td class="r">${esc(inv.cashier)}</td></tr></table>
    <div class="hr"></div>
    <table>${inv.lines.map(l => `<tr><td colspan="2"><b>${esc(l.name)}</b> (${SIZES[l.size]})
      ${l.toppings.length ? `<div class="sub">+ ${l.toppings.map(t => esc(t.name) + ' ' + k(t.price)).join(', ')}</div>` : ''}${l.note ? `<div class="sub">* ${esc(l.note)}</div>` : ''}</td></tr>
      <tr><td class="sub">${l.quantity} × ${money(l.unitPrice)}</td><td class="r">${money(l.lineTotal)}</td></tr>`).join('')}</table>
    <div class="hr"></div>
    <table><tr class="tot"><td>TỔNG TIỀN</td><td class="r">${money(inv.total)}</td></tr>
    <tr><td>Thanh toán</td><td class="r">${inv.method === 'Cash' ? 'Tiền mặt' : 'Chuyển khoản'}</td></tr>
    ${inv.method === 'Cash' ? `<tr><td>Khách đưa</td><td class="r">${money(inv.cashReceived)}</td></tr><tr><td>Tiền thừa</td><td class="r">${money(inv.change)}</td></tr>` : ''}</table>
    ${inv.status === 'Paid' ? `<div class="hr"></div><div class="c"><div class="sub">Quét mã để thanh toán (${esc(inv.qr.bankName)} · ${esc(inv.qr.bankAccount)})</div><img data-qr src="${qrSrc(inv.qr)}" alt="QR thanh toán"><div class="sub">Nội dung: ${esc(inv.qr.content)}</div></div>` : ''}
    <div class="hr"></div><div class="c sub">Cảm ơn quý khách — hẹn gặp lại!</div></div>`;
}
function printInvoice(inv) { $('#print-area').innerHTML = receiptHTML(inv); setTimeout(() => window.print(), 80); }
window.addEventListener('afterprint', () => { $('#print-area').innerHTML = ''; });
async function openInvoice(no, justPaid) {
  const r = await api('GET', '/api/invoices/' + no);
  if (!r.ok) return toast(errMsg(r), true);
  const inv = r.data; U.inv = inv;
  openModal(`${mHead((justPaid ? 'Thanh toán thành công · ' : 'Hóa đơn ') + esc(inv.invoiceNo))}<div class="modal-body">
    ${justPaid ? `<div class="notice blue">Đã ghi nhận ${money(inv.total)} vào doanh thu. ${inv.method === 'Cash' ? `Trả lại khách <b>${money(inv.change)}</b>.` : ''}</div>` : ''}
    <div class="grid2" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start">
      <div>${receiptHTML(inv)}</div>
      <div class="hist"><div class="label">Lịch sử</div>
        ${inv.history.map(h => `<div class="small"><b>${esc(h.action)}</b> · ${fmtDT(h.at)}<br><span class="muted">${esc(h.by)}${h.detail ? ' — ' + esc(h.detail) : ''}</span></div>`).join('')}
        <div class="small muted">Số lần in: ${inv.printCount}</div>
      </div>
    </div></div>
    <div class="modal-foot">
      ${inv.status === 'Paid' && isMgr() ? `<button class="btn danger" data-act="inv-cancel" style="margin-right:auto">Hủy hóa đơn</button><button class="btn" data-act="inv-edit">Sửa hóa đơn</button>` : ''}
      ${inv.status === 'Paid' ? `<button class="btn primary" data-act="${justPaid ? 'inv-print-first' : 'inv-print'}">${justPaid ? 'In hóa đơn' : 'In lại hóa đơn'}</button>` : '<button class="btn" data-act="close">Đóng</button>'}</div>`, 'wide');
}
function renderEdit() {
  const e = U.edit; const inv = U.inv;
  const total = e.lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  openModal(`${mHead('Sửa hóa đơn ' + esc(inv.invoiceNo))}<div class="modal-body">
    <div>${e.lines.map(l => `<div class="line"><div><div class="lname">${esc(l.name)}</div>${lineDesc(l)}</div><div class="lprice num">${money(l.unitPrice * l.quantity)}</div>
      <div class="lctrl"><div class="qty"><button class="icon-btn" data-act="e-qty" data-lid="${l.lineId}" data-d="-1" aria-label="Giảm">−</button><b class="num">${l.quantity}</b><button class="icon-btn" data-act="e-qty" data-lid="${l.lineId}" data-d="1" aria-label="Tăng">+</button></div>
      <button class="btn sm danger" data-act="e-del" data-lid="${l.lineId}">Bỏ món</button></div></div>`).join('') || '<div class="empty">Đã bỏ hết món. Hãy dùng "Hủy hóa đơn" thay vì sửa.</div>'}</div>
    <div class="grid2"><label class="field"><span>Phương thức thanh toán</span><select id="e-method" data-change="e-method"><option value="Cash" ${e.method === 'Cash' ? 'selected' : ''}>Tiền mặt</option><option value="Transfer" ${e.method === 'Transfer' ? 'selected' : ''}>Chuyển khoản</option></select></label>
    <div class="field"><span>Tổng mới</span><div style="font-size:20px;font-weight:700" class="num">${money(total)} <span class="small muted">(cũ ${money(inv.total)})</span></div></div></div>
    <label class="field"><span>Lý do chỉnh sửa</span><textarea id="e-reason" data-input="e-reason">${esc(e.reason || '')}</textarea></label>
    <div class="err" id="e-err"></div></div>
    <div class="modal-foot"><button class="btn" data-act="inv-back">Quay lại</button><button class="btn primary" data-act="e-save" ${e.lines.length ? '' : 'disabled'}>Lưu thay đổi</button></div>`, 'wide');
}

/* ====================== HÀNH ĐỘNG ====================== */
const A = {
  close: () => closeModal(),
  refresh: () => render(),
  'fill-login': d => { $('#lg-user').value = d.u; $('#lg-pass').value = d.p; },
  logout: async () => { await api('POST', '/api/auth/logout'); U.token = null; U.me = null; ss('qm-token', null); render(); },
  nav: d => go(d.v),
  'open-table': d => go('order', { tableId: +d.id, q: '', cat: 'all' }),
  cat: d => { U.cat = d.c; document.querySelectorAll('[data-act="cat"]').forEach(b => b.classList.toggle('on', b.dataset.c === d.c)); $('#menu-grid').innerHTML = menuGrid(); },
  pick: d => openPick(+d.id),
  'p-size': d => { U.pick.size = d.s; renderPick(); },
  'p-top': d => { const a = U.pick.tops; const id = +d.id; const i = a.indexOf(id); i >= 0 ? a.splice(i, 1) : a.push(id); renderPick(); },
  'p-preset': d => { const a = U.pick.presets; const i = a.indexOf(d.n); i >= 0 ? a.splice(i, 1) : a.push(d.n); renderPick(); },
  'p-qty': d => { U.pick.qty = Math.min(100, Math.max(1, U.pick.qty + +d.d)); renderPick(); },
  'p-add': () => {
    const p = U.pick; const m = U.menu.find(x => x.id === p.menuId);
    const tops = p.tops.map(id => U.toppings.find(t => t.id === id)).filter(Boolean).map(t => ({ id: t.id, name: t.name, price: t.price }));
    const note = [...p.presets, p.note.trim()].filter(Boolean).join(', ');
    if (note.length > 200) return toast('Ghi chú tối đa 200 ký tự', true);
    const dr = draftOf(U.tableId);
    if (p.editLid) Object.assign(dr.find(x => x.lid === p.editLid), { size: p.size, unit: m.prices[p.size], toppings: tops, note, qty: p.qty });
    else dr.push({ lid: uid(), menuId: m.id, name: m.name, size: p.size, unit: m.prices[p.size], toppings: tops, note, qty: p.qty });
    closeModal(); refreshTicket(); toast(p.editLid ? 'Đã cập nhật món' : `Đã thêm ${p.qty} × ${m.name}`);
  },
  'd-inc': d => { const l = draftOf(U.tableId).find(x => x.lid === d.lid); if (l.qty < 100) l.qty++; refreshTicket(); },
  'd-dec': d => { const l = draftOf(U.tableId).find(x => x.lid === d.lid); if (l.qty > 1) { l.qty--; refreshTicket(); } },
  'd-del': d => { const dr = draftOf(U.tableId); dr.splice(dr.findIndex(x => x.lid === d.lid), 1); refreshTicket(); },
  'd-edit': d => openPick(null, d.lid),
  'save-order': async () => { const no = await commitDraft(); if (no) { toast(`Đã cất hóa đơn ${no} — món đã được khóa`); go('tables'); } },
  checkout: () => openPay(),
  'cancel-line': d => {
    const l = U.order.lines.find(x => x.lineId === +d.lid);
    confirmAction({ title: 'Hủy món đã lưu', needAuth: l.locked && !canEditLocked(), needReason: true, okText: 'Hủy món',
      message: `Hủy <b>${l.quantity} × ${esc(l.name)}</b> (${SIZES[l.size]}) — ${money(l.lineTotal)}`,
      run: (tk, reason) => api('DELETE', `/api/orders/${U.order.orderNo}/items/${l.lineId}?reason=${encodeURIComponent(reason)}`, undefined, tk),
      done: () => { toast('Đã hủy món, thao tác được ghi vào nhật ký'); reloadOrder(); } });
  },
  'cancel-order': () => {
    const o = U.order;
    if (!o) { U.drafts[U.tableId] = []; toast('Đã bỏ các món chưa lưu'); return go('tables'); }
    const locked = o.status === 'Held' || o.lines.some(l => l.locked);
    confirmAction({ title: 'Hủy cả order ' + o.orderNo, needAuth: locked && !canEditLocked(), needReason: true, okText: 'Hủy order',
      message: `Toàn bộ món của ${esc(o.tableName)} (${money(o.total)}) sẽ bị hủy, bàn được giải phóng.`,
      run: (tk, reason) => api('POST', `/api/orders/${o.orderNo}/cancel`, { reason }, tk),
      done: () => { U.drafts[U.tableId] = []; toast('Đã hủy order ' + o.orderNo); go('tables'); } });
  },
  'confirm-ok': async () => {
    const c = U.confirm; const reason = c.needReason ? val('ca-reason').trim() : '';
    if (c.needReason && !reason) return setErr('ca-err', 'Hãy nhập lý do.');
    let tk;
    if (c.needAuth) {
      const r = await api('POST', '/api/auth/login', { username: val('ca-user').trim(), password: val('ca-pass') });
      if (!r.ok) return setErr('ca-err', r.status === 401 ? 'Sai tên đăng nhập hoặc mật khẩu.' : errMsg(r));
      if (r.data.role !== 'QuanLy') { await api('POST', '/api/auth/logout', undefined, r.data.token); return setErr('ca-err', 'Tài khoản này không phải quản lý.'); }
      tk = r.data.token;
    }
    if (c.needReason && !reason) { if (tk) api('POST', '/api/auth/logout', undefined, tk); return setErr('ca-err', 'Hãy nhập lý do.'); }
    const res = await c.run(tk, reason);
    if (tk) api('POST', '/api/auth/logout', undefined, tk);
    if (res && !res.ok) return setErr('ca-err', res.status === 403 ? 'Món đã khóa, cần tài khoản Quản lý' : errMsg(res));
    const done = c.done; closeModal(); done && done(res);
  },
  provisional: async () => {
    const r = await api('GET', `/api/orders/${U.order.orderNo}/provisional`);
    if (!r.ok) return toast(errMsg(r), true);
    const p = r.data;
    openModal(`${mHead(`Phiếu tạm tính · ${esc(p.orderNo)} · ${esc(p.tableName)}`)}<div class="modal-body">
      <div class="tbl-wrap"><table class="tbl"><tbody>${p.lines.map(l => `<tr><td>${esc(l.name)} (${SIZES[l.size]})${l.toppings.length ? `<div class="small muted">+ ${l.toppings.map(t => esc(t.name)).join(', ')}</div>` : ''}</td><td class="r num">x${l.quantity}</td><td class="r num">${money(l.lineTotal)}</td></tr>`).join('')}</tbody></table></div>
      <div class="sumrow total"><span>Tạm tính</span><span class="num">${money(p.total)}</span></div>
      <div class="qr-wrap"><img data-qr src="${qrSrc(p.qr)}" alt="Mã QR tạm tính"><div class="small muted">${esc(p.note)}<br>Mã QR theo số tiền tạm tính, nội dung "${esc(p.qr.content)}".</div></div></div>
      <div class="modal-foot"><button class="btn" data-act="close">Đóng</button></div>`);
  },
  move: async () => {
    const r = await api('GET', '/api/tables'); if (!r.ok) return toast(errMsg(r), true);
    const free = r.data.filter(t => !t.orderNo);
    openModal(`${mHead('Chuyển ' + esc(U.order.tableName) + ' sang bàn khác')}<div class="modal-body">
      ${free.length ? `<div class="label">Chọn bàn trống</div><div class="tgrid" style="grid-template-columns:repeat(auto-fill,minmax(110px,1fr))">${free.map(t => `<button class="tcard" style="min-height:0" data-act="move-to" data-id="${t.id}"><div class="tname">${esc(t.name)}</div></button>`).join('')}</div>` : '<div class="empty">Không còn bàn trống</div>'}
      <div class="err" id="mv-err"></div></div><div class="modal-foot"><button class="btn" data-act="close">Đóng</button></div>`);
  },
  'move-to': async d => {
    const r = await api('POST', `/api/orders/${U.order.orderNo}/move`, { toTableId: +d.id });
    if (!r.ok) return setErr('mv-err', errMsg(r));
    const dr = draftOf(U.tableId); if (dr.length) { U.drafts[+d.id] = dr; U.drafts[U.tableId] = []; }
    closeModal(); toast(`Đã chuyển order ${r.data.orderNo} sang ${r.data.tableName}`); go('order', { tableId: +d.id });
  },
  merge: async () => {
    const r = await api('GET', '/api/tables'); if (!r.ok) return toast(errMsg(r), true);
    const others = r.data.filter(t => t.orderNo && t.orderNo !== U.order.orderNo);
    openModal(`${mHead('Gộp bàn vào ' + esc(U.order.tableName) + ' · ' + esc(U.order.orderNo))}<div class="modal-body">
      <div class="muted">Toàn bộ món của order được chọn sẽ chuyển sang order này; bàn kia trở về Trống.</div>
      ${others.length ? `<div style="display:grid;gap:6px">${others.map(t => `<button class="btn" style="justify-content:space-between" data-act="merge-from" data-no="${esc(t.orderNo)}"><span>${esc(t.name)} · ${esc(t.orderNo)} · ${t.itemCount} món</span><b class="num">${money(t.total)}</b></button>`).join('')}</div>` : '<div class="empty">Không có bàn nào khác đang phục vụ</div>'}
      <div class="err" id="mg-err"></div></div><div class="modal-foot"><button class="btn" data-act="close">Đóng</button></div>`);
  },
  'merge-from': async d => {
    const r = await api('POST', `/api/orders/${U.order.orderNo}/merge`, { fromOrderNo: d.no });
    if (!r.ok) return setErr('mg-err', errMsg(r));
    closeModal(); toast(`Đã gộp ${d.no} vào ${r.data.orderNo} · tổng ${money(r.data.total)}`); reloadOrder();
  },
  'pay-method': d => { U.pay.method = d.m; renderPay(); },
  'pay-add': d => { if (U.pay.typed != null) { U.pay.typed = null; U.pay.den = []; } U.pay.den.push(+d.v); refreshPayCash(); },
  'pay-set': d => { U.pay.den = []; U.pay.typed = +d.v || null; refreshPayCash(); },
  'pay-ok': async () => {
    const p = U.pay; let body;
    if (p.method === 'Cash') {
      if (payGiven() < p.total) return setErr('pay-err', 'Tiền khách đưa không đủ');
      body = p.typed == null && p.den.length ? { method: 'Cash', denominations: p.den } : { method: 'Cash', cashReceived: payGiven() };
    } else body = { method: 'Transfer' };
    const r = await api('POST', `/api/orders/${p.orderNo}/payments`, body);
    if (!r.ok) return setErr('pay-err', errMsg(r));
    closeModal(); U.drafts[U.tableId] = [];
    await go('tables');
    await openInvoice(r.data.invoiceNo, true);
    printInvoice(r.data);
  },
  'inv-open': d => openInvoice(d.no),
  'inv-back': () => openInvoice(U.inv.invoiceNo),
  'inv-print-first': () => printInvoice(U.inv),
  'inv-print': async () => {
    const r = await api('POST', `/api/invoices/${U.inv.invoiceNo}/print`);
    if (!r.ok) return toast(errMsg(r), true);
    toast(`Đã in lần ${r.data.printCount}`);
    U.inv.printCount = r.data.printCount; printInvoice(U.inv); openInvoice(U.inv.invoiceNo);
  },
  'inv-clear': () => { U.invQ = ''; U.invDate = ''; U.invStatus = 'all'; render(); },
  'inv-edit': () => { U.edit = { lines: U.inv.lines.map(l => ({ ...l })), method: U.inv.method, reason: '' }; renderEdit(); },
  'e-qty': d => { const l = U.edit.lines.find(x => x.lineId === +d.lid); l.quantity = Math.min(100, Math.max(1, l.quantity + +d.d)); renderEdit(); },
  'e-del': d => { U.edit.lines = U.edit.lines.filter(x => x.lineId !== +d.lid); renderEdit(); },
  'e-save': async () => {
    const e = U.edit; const inv = U.inv; const reason = (e.reason || '').trim();
    if (!reason) return setErr('e-err', 'Hãy nhập lý do chỉnh sửa.');
    const lines = e.lines.filter(l => l.quantity !== inv.lines.find(x => x.lineId === l.lineId).quantity).map(l => ({ lineId: l.lineId, quantity: l.quantity }));
    const removeLineIds = inv.lines.filter(l => !e.lines.some(x => x.lineId === l.lineId)).map(l => l.lineId);
    const body = { lines, removeLineIds, reason };
    if (e.method !== inv.method) body.method = e.method;
    if (!lines.length && !removeLineIds.length && !body.method) return setErr('e-err', 'Chưa có thay đổi nào.');
    const r = await api('PUT', `/api/invoices/${inv.invoiceNo}`, body);
    if (!r.ok) return setErr('e-err', errMsg(r));
    toast('Đã lưu hóa đơn, doanh thu đã cập nhật'); closeModal(); await render(); openInvoice(inv.invoiceNo);
  },
  'inv-cancel': () => {
    const inv = U.inv;
    confirmAction({ title: 'Hủy hóa đơn ' + inv.invoiceNo, needReason: true, okText: 'Hủy hóa đơn',
      message: `Hóa đơn <b>${esc(inv.invoiceNo)}</b> (${money(inv.total)}) sẽ bị trừ khỏi doanh thu ngày ${fmtDay(dayKey(inv.paidAt))}.`,
      run: (tk, reason) => api('POST', `/api/invoices/${inv.invoiceNo}/cancel`, { reason }, tk),
      done: async () => { toast('Đã hủy hóa đơn ' + inv.invoiceNo); await render(); openInvoice(inv.invoiceNo); } });
  },
  'rev-shift': d => { const t = new Date(U.revDate + 'T12:00:00'); t.setDate(t.getDate() + +d.d); U.revDate = dayKey(t); render(); },
  'rev-today': () => { U.revDate = dayKey(Date.now()); render(); },
  'admin-tab': d => { U.adminTab = d.v; render(); },
  'menu-edit': d => {
    const m = d.id ? U.menu.find(x => x.id === +d.id) : { name: '', category: '', prices: { S: '', M: '', L: '' } };
    const cats = [...new Set(U.menu.map(x => x.category))];
    openModal(`${mHead(d.id ? 'Sửa món' : 'Thêm món')}<div class="modal-body">
      <label class="field"><span>Tên món</span><input type="text" id="m-name" value="${esc(m.name)}"></label>
      <label class="field"><span>Nhóm</span><input type="text" id="m-cat" list="cat-list" value="${esc(m.category)}"><datalist id="cat-list">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <div class="grid3">${['S', 'M', 'L'].map(s => `<label class="field"><span>Giá size ${SIZES[s]} (đ)</span><input type="number" id="m-${s}" min="0" step="1000" value="${m.prices[s]}"></label>`).join('')}</div>
      <div class="err" id="m-err"></div></div>
      <div class="modal-foot"><button class="btn" data-act="close">Hủy</button><button class="btn primary" data-act="menu-save" data-id="${d.id || ''}">Lưu</button></div>`);
  },
  'menu-save': async d => {
    const body = { name: val('m-name').trim(), category: val('m-cat').trim(), prices: { S: +val('m-S'), M: +val('m-M'), L: +val('m-L') } };
    const r = d.id ? await api('PUT', '/api/menu/' + d.id, body) : await api('POST', '/api/menu', body);
    if (!r.ok) return setErr('m-err', errMsg(r));
    closeModal(); render(); toast('Đã lưu món ' + r.data.name);
  },
  'menu-del': d => { const m = U.menu.find(x => x.id === +d.id); confirmAction({ title: 'Xóa món', message: `Xóa <b>${esc(m.name)}</b> khỏi thực đơn? Hóa đơn cũ vẫn giữ nguyên.`, okText: 'Xóa', run: () => api('DELETE', '/api/menu/' + d.id), done: () => { render(); toast('Đã xóa món'); } }); },
  'top-edit': d => {
    const t = d.id ? U.toppings.find(x => x.id === +d.id) : { name: '', price: '' };
    openModal(`${mHead(d.id ? 'Sửa topping' : 'Thêm topping')}<div class="modal-body">
      <label class="field"><span>Tên topping</span><input type="text" id="t-name" value="${esc(t.name)}"></label>
      <label class="field"><span>Giá thêm (đ)</span><input type="number" id="t-price" min="0" step="1000" value="${t.price}"></label><div class="err" id="t-err"></div></div>
      <div class="modal-foot"><button class="btn" data-act="close">Hủy</button><button class="btn primary" data-act="top-save" data-id="${d.id || ''}">Lưu</button></div>`);
  },
  'top-save': async d => {
    const body = { name: val('t-name').trim(), price: +val('t-price') };
    const r = d.id ? await api('PUT', '/api/toppings/' + d.id, body) : await api('POST', '/api/toppings', body);
    if (!r.ok) return setErr('t-err', errMsg(r));
    closeModal(); render(); toast('Đã lưu topping');
  },
  'top-del': d => { const t = U.toppings.find(x => x.id === +d.id); confirmAction({ title: 'Xóa topping', message: `Xóa <b>${esc(t.name)}</b>?`, okText: 'Xóa', run: () => api('DELETE', '/api/toppings/' + d.id), done: () => render() }); },
  'table-add': async () => { const r = await api('POST', '/api/tables', {}); if (!r.ok) return toast(errMsg(r), true); toast('Đã thêm ' + r.data.name); render(); },
  'table-rename': d => {
    const t = U.tables.find(x => x.id === +d.id);
    openModal(`${mHead('Đổi tên bàn')}<div class="modal-body"><label class="field"><span>Tên bàn</span><input type="text" id="tb-name" value="${esc(t.name)}"></label><div class="err" id="tb-err"></div></div>
      <div class="modal-foot"><button class="btn" data-act="close">Hủy</button><button class="btn primary" data-act="table-save" data-id="${t.id}">Lưu</button></div>`);
  },
  'table-save': async d => { const r = await api('PUT', '/api/tables/' + d.id, { name: val('tb-name').trim() }); if (!r.ok) return setErr('tb-err', errMsg(r)); closeModal(); render(); },
  'table-del': d => { const t = U.tables.find(x => x.id === +d.id); confirmAction({ title: 'Xóa bàn', message: `Xóa <b>${esc(t.name)}</b>?`, okText: 'Xóa', run: () => api('DELETE', '/api/tables/' + d.id), done: () => render() }); },
  'user-edit': d => {
    const u = d.u ? U.users.find(x => x.username === d.u) : { fullName: '', username: '', role: 'NhanVien' };
    const self = d.u === U.me.username;
    openModal(`${mHead(d.u ? 'Sửa tài khoản' : 'Thêm tài khoản')}<div class="modal-body">
      <label class="field"><span>Họ tên</span><input type="text" id="u-name" value="${esc(u.fullName)}"></label>
      <div class="grid2"><label class="field"><span>Tên đăng nhập${d.u ? '' : ' (4–20 ký tự a-z, 0-9, _)'}</span><input type="text" id="u-user" value="${esc(u.username)}" autocomplete="off" ${d.u ? 'disabled' : ''}></label>
      <label class="field"><span>${d.u ? 'Mật khẩu mới (để trống nếu giữ nguyên)' : 'Mật khẩu (tối thiểu 6 ký tự)'}</span><input type="text" id="u-pass" autocomplete="off"></label></div>
      <label class="field"><span>Vai trò</span><select id="u-role" ${self ? 'disabled' : ''}><option value="NhanVien" ${u.role === 'NhanVien' ? 'selected' : ''}>Nhân viên</option><option value="QuanLy" ${u.role === 'QuanLy' ? 'selected' : ''}>Quản lý</option></select></label>
      <div class="err" id="u-err"></div></div>
      <div class="modal-foot"><button class="btn" data-act="close">Hủy</button><button class="btn primary" data-act="user-save" data-u="${esc(d.u || '')}">Lưu</button></div>`);
  },
  'user-save': async d => {
    const r = d.u
      ? await api('PUT', '/api/users/' + d.u, { fullName: val('u-name').trim(), password: val('u-pass') || null, role: d.u === U.me.username ? null : val('u-role') })
      : await api('POST', '/api/users', { fullName: val('u-name').trim(), username: val('u-user').trim(), password: val('u-pass'), role: val('u-role') });
    if (!r.ok) return setErr('u-err', errMsg(r));
    if (d.u === U.me.username) U.me.fullName = r.data.fullName;
    closeModal(); render(); toast('Đã lưu tài khoản ' + r.data.username);
  },
  'reset-data': () => confirmAction({ title: 'Khôi phục dữ liệu mẫu', message: 'Toàn bộ thực đơn, tài khoản, order và hóa đơn sẽ quay về dữ liệu mẫu ban đầu. Mọi phiên đăng nhập sẽ phải đăng nhập lại.', okText: 'Khôi phục',
    run: () => api('POST', '/api/test/seed-demo'), done: () => { U.drafts = {}; U.token = null; ss('qm-token', null); U.loginMsg = 'Đã khôi phục dữ liệu mẫu, vui lòng đăng nhập lại.'; render(); } }),
  'clear-sales': () => confirmAction({ title: 'Xóa order & hóa đơn', message: 'Xóa toàn bộ order, hóa đơn và doanh thu. Thực đơn, bàn và tài khoản được giữ lại. Không thể hoàn tác.', okText: 'Xóa hết',
    run: () => api('POST', '/api/admin/clear-sales'), done: () => { U.drafts = {}; render(); toast('Đã xóa order & hóa đơn'); } })
};

/* ====================== SỰ KIỆN ====================== */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  const fn = A[el.dataset.act]; if (!fn) return;
  e.preventDefault(); fn(el.dataset, el, e);
});
document.addEventListener('mousedown', e => { if (e.target.classList && e.target.classList.contains('overlay')) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal-root').innerHTML) closeModal(); });
document.addEventListener('input', e => {
  const t = e.target.dataset.input; if (!t) return; const v = e.target.value;
  if (t === 'menu-q') { U.q = v; $('#menu-grid').innerHTML = menuGrid(); }
  if (t === 'inv-q') { U.invQ = v; $('#inv-list').innerHTML = invoiceTable(); }
  if (t === 'p-note' && U.pick) U.pick.note = v;
  if (t === 'e-reason' && U.edit) U.edit.reason = v;
  if (t === 'pay-given' && U.pay) { U.pay.den = []; U.pay.typed = Math.max(0, +v || 0); refreshPayCash(); }
});
document.addEventListener('change', async e => {
  const el = e.target; const t = el.dataset.change; if (!t) return;
  if (t === 'show-pass') $('#lg-pass').type = el.checked ? 'text' : 'password';
  if (t === 'inv-date') { U.invDate = el.value; render(); }
  if (t === 'inv-status') { U.invStatus = el.value; render(); }
  if (t === 'rev-date' && el.value) { U.revDate = el.value; render(); }
  if (t === 'e-method' && U.edit) U.edit.method = el.value;
  let r;
  if (t === 'menu-active') r = await api('PUT', '/api/menu/' + el.dataset.id, { status: el.checked ? 'DangBan' : 'NgungBan' });
  if (t === 'top-active') r = await api('PUT', '/api/toppings/' + el.dataset.id, { active: el.checked });
  if (t === 'perm') { r = el.checked ? await api('POST', `/api/users/${el.dataset.u}/permissions`, { permission: 'EditLockedOrder' }) : await api('DELETE', `/api/users/${el.dataset.u}/permissions/EditLockedOrder`); if (r.ok) toast(`${el.checked ? 'Đã cấp' : 'Đã thu hồi'} quyền sửa/hủy món đã khóa cho ${el.dataset.u}`); }
  if (t === 'user-active') { r = await api('PATCH', `/api/users/${el.dataset.u}/status`, { status: el.checked ? 'Active' : 'Locked' }); if (r.ok) toast(el.checked ? `Đã mở khóa ${el.dataset.u}` : `Đã khóa ${el.dataset.u}, phiên đăng nhập của tài khoản này bị hủy`); }
  if (r && !r.ok) { toast(errMsg(r), true); render(); }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'login-form') {
    const r = await api('POST', '/api/auth/login', { username: val('lg-user').trim(), password: val('lg-pass') });
    if (!r.ok) return setErr('lg-err', r.status === 403 ? 'Tài khoản đã bị khóa. Liên hệ quản lý.' : r.status === 401 ? 'Sai tên đăng nhập hoặc mật khẩu.' : r.status === 400 ? 'Vui lòng nhập tên đăng nhập và mật khẩu.' : errMsg(r));
    U.token = r.data.token; U.me = r.data; ss('qm-token', r.data.token);
    const s = await api('GET', '/api/settings'); if (s.ok) U.settings = s.data;
    U.view = 'tables'; await render(); toast('Xin chào ' + r.data.fullName);
  }
  if (e.target.id === 'settings-form') {
    const bin = val('s-bank');
    const r = await api('PUT', '/api/settings', { shopName: val('s-shop').trim(), address: val('s-addr').trim(), phone: val('s-phone').trim(), bankBin: bin, bankName: bankName(bin), accountNo: val('s-acc').replace(/\s/g, ''), accountName: val('s-accname').trim() });
    if (!r.ok) return setErr('s-err', errMsg(r));
    U.settings = r.data; render(); toast('Đã lưu thông tin cửa hàng');
  }
});

/* ====================== KHỞI ĐỘNG ====================== */
(async function boot() {
  const tk = ss('qm-token');
  if (tk) {
    const r = await api('GET', '/api/auth/me', undefined, tk);
    if (r.ok) { U.token = tk; U.me = r.data; const s = await api('GET', '/api/settings'); if (s.ok) U.settings = s.data; return render(); }
    ss('qm-token', null);
  }
  render();
})();
