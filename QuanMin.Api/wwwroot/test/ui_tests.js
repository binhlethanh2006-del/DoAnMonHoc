// Bộ kiểm thử giao diện tự động – hệ thống ORDER Quán MIN (29 ca UI_01 – UI_29, sheet GiaoDien).
// Cách chạy: mở http://localhost:5080/test/ rồi bấm "Chạy tất cả".
// Trang kiểm thử nạp giao diện thật (http://localhost:5080/) trong một khung, rồi thao tác như người dùng:
// gõ vào ô, bấm nút, đọc chữ hiện trên màn hình và so với kết quả mong đợi của từng bước.
// Kết quả được gửi về POST /api/test/ui-results (lưu ra QuanMin/giaodien/ket_qua_giao_dien.json).

let FR = null;            // khung chứa giao diện
let SPEED = 300;          // thời gian chờ sau mỗi thao tác (ms) để người xem theo dõi được
let printed = 0;          // số lần giao diện gọi lệnh in (được thay bằng bộ đếm, không mở hộp thoại in thật)
export function setSpeed(ms) { SPEED = ms; }

/* ---------- Tiện ích thao tác trên khung giao diện ---------- */
const W = () => FR.contentWindow;
const D = () => FR.contentDocument;
const q = s => D().querySelector(s);
const qa = s => [...D().querySelectorAll(s)];
const T = el => (el ? (el.innerText ?? el.textContent ?? '') : '').replace(/\s+/g, ' ').trim();
const tx = s => T(q(s));
const lc = s => String(s || '').toLowerCase();   // nhãn có CSS in hoa: so sánh không phân biệt hoa thường
const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = s => +String(s || '').replace(/[^\d]/g, '') || 0;
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

async function waitFor(fn, ms = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { const v = fn(); if (v) return v; } catch { } await sleep(60); }
  try { return fn(); } catch { return null; }
}
function flash(el) {
  const box = el.closest('label') || el;
  box.style.outline = '3px solid #e5484d'; box.style.outlineOffset = '2px';
  setTimeout(() => { box.style.outline = ''; box.style.outlineOffset = ''; }, 600);
}
async function click(target) {
  const el = typeof target === 'string' ? await waitFor(() => q(target)) : target;
  if (!el) throw new Error('Không thấy phần tử ' + target);
  el.scrollIntoView({ block: 'center' }); flash(el); await sleep(SPEED / 2);
  el.click(); await sleep(SPEED);
}
async function type(sel, v) {
  const el = await waitFor(() => q(sel));
  if (!el) throw new Error('Không thấy ô ' + sel);
  el.scrollIntoView({ block: 'center' }); flash(el); el.focus();
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(SPEED / 2);
}
async function choose(sel, v) { const el = await waitFor(() => q(sel)); el.value = v; flash(el); el.dispatchEvent(new Event('change', { bubbles: true })); await sleep(SPEED / 2); }
const byText = (sel, t) => qa(sel).find(e => T(e).includes(t));
const mcard = name => qa('.mcard').find(e => T(e.querySelector('.mname')) === name);
const card = n => q(`.tcard[data-id="${n}"]`);
const cardNo = n => T(card(n)?.querySelector('.tname .num'));
const rowOf = name => qa('.main table.tbl tbody tr').find(r => T(r.cells[0]) === name);   // dòng trong bảng của mục Quản lý
const modal = () => q('#modal-root .modal');
const toasts = () => qa('#toast div').map(T);
const clearToasts = () => { q('#toast').innerHTML = ''; };
const waitToast = (t, ms = 4000) => waitFor(() => toasts().some(x => x.includes(t)), ms);
const lineOf = name => qa('#ticket .line').find(l => T(l.querySelector('.lname')).includes(name));
const ticketTotal = () => T(q('#ticket .sumrow.total'));
const token = () => W().sessionStorage.getItem('qm-token');
async function api(method, path, body, tk) {
  const h = {}; if (tk !== null) h.Authorization = 'Bearer ' + (tk || token());
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch { }
  return { status: r.status, data };
}

/* ---------- Điều hướng ---------- */
async function reloadApp() {
  W().sessionStorage.removeItem('qm-token');
  await new Promise(r => { FR.onload = () => r(); FR.src = '/?t=' + Date.now(); });
  W().print = () => { printed++; };
  await waitFor(() => q('#login-form') || q('.topbar'), 8000);
}
async function seed() { await fetch('/api/test/seed-demo', { method: 'POST' }); await reloadApp(); }
async function logout() {
  if (q('[data-act="logout"]')) await click('[data-act="logout"]');
  await waitFor(() => q('#login-form'));
}
async function login(u, p) {
  if (!q('#login-form')) await logout();
  await type('#lg-user', u); await type('#lg-pass', p);
  await click('#login-form button[type="submit"]');
  await waitFor(() => q('.topbar') || tx('#lg-err'));
  await sleep(150);
}
async function nav(v) {
  await click(`.nav [data-act="nav"][data-v="${v}"]`);
  const sel = { tables: '.tgrid', invoices: '#inv-list', revenue: '.kpis', admin: '.tabs' }[v];
  await waitFor(() => q(sel));
}
async function adminTab(v) {
  if (!q('.tabs')) await nav('admin');
  await click(`.tabs [data-v="${v}"]`);
  await waitFor(() => q(`.tabs [data-v="${v}"].on`) && q('.main .card'));
}
async function openTable(n) {
  if (!card(n)) await nav('tables');
  await click(card(n));
  await waitFor(() => q('#ticket') && tx('.page-head h1') === 'Bàn ' + n);
}
async function closeModal() { if (modal()) { await click('#modal-root [data-act="close"]'); await waitFor(() => !modal()); } }
async function openInvoiceRow(no) {
  await nav('invoices');
  await type('#inv-q', no);
  await click(await waitFor(() => qa('#inv-list tbody tr').find(r => T(r).includes(no))));
  await waitFor(() => q('.modal .receipt'));
}
// Bước kiểm tra: chờ tới khi điều kiện đúng (tối đa ms), trả về [đạt?, nội dung thấy trên màn hình]
async function check(cond, seen, ms = 3000) { const ok = !!(await waitFor(cond, ms)); let s = ''; try { s = seen(); } catch (e) { s = 'Lỗi đọc màn hình: ' + e.message; } return [ok, s]; }

/* ---------- Biến dùng chung giữa các ca ---------- */
const V = {};

/* ---------- 29 ca kiểm thử (thứ tự chạy đảm bảo tiền điều kiện) ---------- */
export const CASES = [
  { id: 'UI_01', name: 'Đăng nhập bằng giao diện và hiển thị menu theo vai trò', setup: async () => { await seed(); }, steps: [
    ['Nhập nhanvien1 / Nv@123, bấm “Đăng nhập”: màn “Chọn bàn”, góc phải “Nhân viên · nhanvien1”', async () => {
      await login('nhanvien1', 'Nv@123');
      return check(() => tx('.page-head h1') === 'Chọn bàn' && tx('.who .meta').includes('Nhân viên · nhanvien1'), () => tx('.page-head h1') + ' | ' + tx('.who .meta'));
    }],
    ['Thanh điều hướng chỉ có “Bàn & Order”, “Hóa đơn”', async () => {
      const n = () => qa('.nav button').map(T).join(' | ');
      return check(() => n() === 'Bàn & Order | Hóa đơn', n);
    }],
    ['Đăng xuất, đăng nhập quanly / Admin@123: có thêm “Doanh thu”, “Quản lý”', async () => {
      await logout(); await login('quanly', 'Admin@123');
      const n = () => qa('.nav button').map(T).join(' | ');
      return check(() => n() === 'Bàn & Order | Hóa đơn | Doanh thu | Quản lý', n);
    }],
  ] },

  { id: 'UI_02', name: 'Thông báo lỗi khi sai mật khẩu', steps: [
    ['Nhập quanly / sai, bấm “Đăng nhập”: dòng đỏ “Sai tên đăng nhập hoặc mật khẩu.”', async () => {
      await logout(); await login('quanly', 'sai');
      return check(() => tx('#lg-err') === 'Sai tên đăng nhập hoặc mật khẩu.', () => tx('#lg-err'));
    }],
    ['Vẫn ở màn hình đăng nhập, không vào được hệ thống', async () =>
      check(() => q('#login-form') && !q('.topbar'), () => 'form đăng nhập=' + !!q('#login-form') + ', thanh menu=' + !!q('.topbar'))],
  ] },

  { id: 'UI_03', name: 'Tạo order từ sơ đồ bàn: món mới chỉ lưu khi cất hóa đơn', setup: async () => { await login('nhanvien1', 'Nv@123'); }, steps: [
    ['Bấm thẻ “Bàn 3”: mở màn order “Bàn 3”, phiếu ghi “Order mới”', async () => {
      await openTable(3);
      return check(() => tx('.page-head h1') === 'Bàn 3' && tx('.ticket-head').includes('Order mới'), () => tx('.page-head h1') + ' | ' + tx('.ticket-head'));
    }],
    ['Thêm Cà phê sữa rồi bấm “← Danh sách bàn”: thẻ Bàn 3 vẫn “Trống”, có “1 món chưa lưu”', async () => {
      await click(mcard('Cà phê sữa')); await click('[data-act="p-add"]');
      await click('.page-head [data-act="nav"][data-v="tables"]');
      return check(() => T(card(3)).includes('Trống') && T(card(3)).includes('1 món chưa lưu'), () => T(card(3)));
    }],
    ['Mở lại Bàn 3, bấm “Cất hóa đơn”: thông báo đã cất ODxxxx, thẻ Bàn 3 “Đã cất hóa đơn” kèm số order và tổng tiền', async () => {
      await openTable(3); clearToasts(); await click('[data-act="save-order"]');
      await waitFor(() => q('.tgrid') && T(card(3)).includes('Đã cất'));
      V.od3 = cardNo(3);
      return check(() => toasts().some(t => /Đã cất hóa đơn OD\d{4}/.test(t)) && T(card(3)).includes('Đã cất hóa đơn') && /^OD\d{4}$/.test(V.od3) && T(card(3)).includes('25.000đ'),
        () => toasts().join(' / ') + ' | ' + T(card(3)));
    }],
  ] },

  { id: 'UI_04', name: 'Hộp thoại chọn món tính đúng đơn giá', setup: async () => { await openTable(3); }, steps: [
    ['Bấm “Trà sữa truyền thống”: mở hộp thoại, size mặc định Vừa', async () => {
      await click(mcard('Trà sữa truyền thống'));
      return check(() => tx('.modal h2') === 'Trà sữa truyền thống' && tx('[data-act="p-size"].on').startsWith('Vừa'), () => tx('.modal h2') + ' | size: ' + tx('[data-act="p-size"].on'));
    }],
    ['Chọn Lớn, Trân châu đen, Pudding trứng: nút ghi “Thêm vào order · 48.000đ”', async () => {
      await click('[data-act="p-size"][data-s="L"]');
      await click(byText('[data-act="p-top"]', 'Trân châu đen')); await click(byText('[data-act="p-top"]', 'Pudding trứng'));
      return check(() => tx('[data-act="p-add"]') === 'Thêm vào order · 48.000đ', () => tx('[data-act="p-add"]'));
    }],
    ['Bấm “+” lên số lượng 2: nút ghi 96.000đ', async () => {
      await click('[data-act="p-qty"][data-d="1"]');
      return check(() => tx('[data-act="p-add"]').endsWith('96.000đ'), () => tx('[data-act="p-add"]'));
    }],
    ['Bấm ghi chú nhanh “Giảm đá”, “Giảm ngọt”: hai ghi chú được chọn', async () => {
      await click('[data-act="p-preset"][data-n="Giảm đá"]'); await click('[data-act="p-preset"][data-n="Giảm ngọt"]');
      const on = () => qa('[data-act="p-preset"].on').map(T).join(', ');
      return check(() => on() === 'Giảm đá, Giảm ngọt', on);
    }],
    ['Bấm “Thêm vào order”: dòng món ở phần “Món mới · chưa lưu”, cộng 96.000đ', async () => {
      await click('[data-act="p-add"]');
      const sub = () => qa('#ticket .sumrow').map(T).find(t => t.startsWith('Món mới')) || '';
      return check(() => lc(tx('#ticket')).includes('món mới · chưa lưu') && T(lineOf('Trà sữa truyền thống')).includes('Ghi chú: Giảm đá, Giảm ngọt') && sub() === 'Món mới 96.000đ',
        () => T(lineOf('Trà sữa truyền thống')) + ' | ' + sub());
    }],
  ], cleanup: async () => { if (q('[data-act="d-del"]')) await click('[data-act="d-del"]'); } },

  { id: 'UI_05', name: 'Món tạm ngừng bán không chọn được', steps: [
    ['Mở order (Bàn 3): thẻ Sinh tố bơ mờ, có nhãn “Tạm ngừng bán”', async () => {
      await openTable(3);
      return check(() => mcard('Sinh tố bơ') && getComputedStyle(mcard('Sinh tố bơ')).opacity === '0.5' && T(mcard('Sinh tố bơ')).includes('Tạm ngừng bán'),
        () => 'độ mờ=' + getComputedStyle(mcard('Sinh tố bơ')).opacity + ' | ' + T(mcard('Sinh tố bơ')));
    }],
    ['Bấm vào món: thông báo “Món đang tạm ngừng bán”, không mở hộp thoại', async () => {
      clearToasts(); await click(mcard('Sinh tố bơ'));
      return check(() => toasts().includes('Món đang tạm ngừng bán') && !modal(), () => toasts().join(' / ') + ' | hộp thoại=' + !!modal());
    }],
  ] },

  { id: 'UI_06', name: 'Cất hóa đơn và khóa món', steps: [
    ['Mở lại Bàn 3: món ở phần “Đã lưu · đã khóa”, có biểu tượng khóa, chỉ còn nút “Hủy món”', async () => {
      await nav('tables'); await openTable(3);
      const btns = () => qa('#ticket .line.locked button').map(T);
      return check(() => lc(tx('#ticket .sec-title')) === 'đã lưu · đã khóa' && qa('#ticket .line').length === qa('#ticket .line.locked').length && btns().length > 0 && btns().every(b => b === 'Hủy món'),
        () => tx('#ticket .sec-title') + ' | dòng khóa=' + qa('#ticket .line.locked').length + ' | nút: ' + btns().join(', '));
    }],
    ['Bấm “Hủy món” (nhân viên chưa được cấp quyền): hộp thoại “Món đã khóa, cần tài khoản Quản lý”', async () => {
      V.total6 = ticketTotal();
      await click('#ticket .line.locked [data-act="cancel-line"]');
      return check(() => T(modal()).includes('Món đã khóa, cần tài khoản Quản lý') && q('#ca-user'), () => tx('.modal .notice'));
    }],
    ['Bấm “Quay lại”: dòng món vẫn còn, tổng không đổi', async () => {
      await click('.modal-foot [data-act="close"]');
      return check(() => !modal() && qa('#ticket .line.locked').length === 1 && ticketTotal() === V.total6, () => 'số dòng=' + qa('#ticket .line').length + ' | ' + ticketTotal());
    }],
  ] },

  { id: 'UI_07', name: 'Phiếu tạm tính', steps: [
    ['Bấm “Tạm tính”: hộp thoại liệt kê món, tổng tạm tính và mã QR', async () => {
      await click('[data-act="provisional"]');
      return check(() => tx('.modal h2').startsWith('Phiếu tạm tính') && qa('.modal tbody tr').length >= 1 && tx('.modal .sumrow.total') === 'Tạm tính 25.000đ' && q('.modal img[data-qr]')?.src,
        () => tx('.modal h2') + ' | ' + qa('.modal tbody tr').map(T).join(' / ') + ' | ' + tx('.modal .sumrow.total') + ' | QR=' + !!q('.modal img[data-qr]'));
    }],
    ['Đóng hộp thoại: trạng thái order không đổi (vẫn Đã cất, chưa có hóa đơn)', async () => {
      await closeModal();
      const o = (await api('GET', '/api/orders/' + V.od3)).data || {};
      return [!modal() && o.status === 'Held' && !o.invoiceNo, 'trạng thái=' + o.status + ', số HĐ=' + (o.invoiceNo ?? 'chưa có')];
    }],
  ] },

  { id: 'UI_08', name: 'Thanh toán tiền mặt và tiền thừa', steps: [
    ['Mở Bàn 4, bấm “Tính tiền”, giữ tab “Tiền mặt”: khách cần trả 125.000đ', async () => {
      await nav('tables'); await openTable(4); await click('[data-act="checkout"]');
      return check(() => tx('.modal .paytotal .big') === '125.000đ' && tx('[data-act="pay-method"].on') === 'Tiền mặt', () => tx('.modal .paytotal') + ' | tab: ' + tx('[data-act="pay-method"].on'));
    }],
    ['Bấm mệnh giá 100.000, 50.000, 50.000: khách đưa 200.000đ, tiền thừa 75.000đ', async () => {
      await click('[data-act="pay-add"][data-v="100000"]'); await click('[data-act="pay-add"][data-v="50000"]'); await click('[data-act="pay-add"][data-v="50000"]');
      return check(() => lc(tx('#change-box')) === 'khách đưa 200.000đ tiền thừa trả khách 75.000đ', () => tx('#change-box'));
    }],
    ['Bấm “Xác nhận đã thu tiền”: hộp thoại “Thanh toán thành công · HDxxxx”, phiếu hóa đơn, lệnh in được gọi', async () => {
      printed = 0; await click('#pay-ok');
      return check(() => /^Thanh toán thành công · HD\d{4}$/.test(tx('.modal h2')) && T(q('.modal .receipt')).includes('HÓA ĐƠN THANH TOÁN') && printed > 0,
        () => tx('.modal h2') + ' | tiền thừa trên phiếu: ' + (T(q('.modal .receipt')).match(/Tiền thừa [\d.]+đ/) || [''])[0] + ' | số lần gọi in=' + printed);
    }],
  ], cleanup: closeModal },

  { id: 'UI_09', name: 'Thanh toán thiếu tiền', setup: async () => {
    await seed(); await login('nhanvien1', 'Nv@123'); await openTable(4); V.od4 = (await api('GET', '/api/tables')).data.find(t => t.id === 4).orderNo;
    await click('[data-act="checkout"]'); await waitFor(() => q('#change-box'));
  }, steps: [
    ['Tab “Tiền mặt”, bấm mệnh giá 100.000: ô kết quả ghi “Còn thiếu 25.000đ”', async () => {
      await click('[data-act="pay-add"][data-v="100000"]');
      return check(() => lc(tx('#change-box')) === 'khách đưa 100.000đ còn thiếu 25.000đ', () => tx('#change-box'));
    }],
    ['Nút “Xác nhận đã thu tiền” bị khóa, không lập được hóa đơn', async () => {
      const before = (await api('GET', '/api/invoices')).data.length;
      await click('#pay-ok');
      const after = (await api('GET', '/api/invoices')).data.length;
      return [q('#pay-ok').disabled && !!modal() && before === after, 'nút bị khóa=' + q('#pay-ok').disabled + ', số hóa đơn trước/sau=' + before + '/' + after];
    }],
  ] },

  { id: 'UI_10', name: 'Mã QR chuyển khoản', steps: [
    ['Chọn tab “Chuyển khoản”: hiện mã VietQR, số tiền 125.000đ, nội dung “Thanh toan min”', async () => {
      await click('[data-act="pay-method"][data-m="Transfer"]');
      return check(() => tx('.modal .kv').includes('Số tiền 125.000đ') && tx('.modal .kv').includes('Nội dung Thanh toan min') && q('.modal img[data-qr]')?.complete && q('.modal img[data-qr]').naturalWidth > 0,
        () => tx('.modal .kv') + ' | ảnh QR tải được=' + !!(q('.modal img[data-qr]')?.naturalWidth));
    }],
    ['Đọc chuỗi VietQR mà mã QR chứa (thay cho bước quét bằng app ngân hàng): số tiền 125000, nội dung “Thanh toan min”', async () => {
      const qd = ((await api('GET', `/api/orders/${V.od4}/provisional`)).data?.qr?.qrData) || '';
      return [qd.includes('5406125000') && qd.includes('Thanh toan min'), qd];
    }],
  ], cleanup: closeModal },

  { id: 'UI_11', name: 'Tra cứu và in lại hóa đơn', steps: [
    ['Mở “Hóa đơn”, gõ OD0001 vào ô tìm kiếm: một dòng hóa đơn của order này', async () => {
      await nav('invoices'); await type('#inv-q', 'OD0001');
      const rows = () => qa('#inv-list tbody tr');
      return check(() => rows().length === 1 && T(rows()[0]).includes('OD0001'), () => rows().map(T).join(' / ') || tx('#inv-list'));
    }],
    ['Mở chi tiết, bấm “In lại hóa đơn”: thông báo “Đã in lần 2”, lịch sử ghi lần in lại', async () => {
      await click('#inv-list tbody tr'); await waitFor(() => q('.modal .receipt'));
      clearToasts(); printed = 0; await click('[data-act="inv-print"]');
      return check(() => toasts().includes('Đã in lần 2') && tx('.modal .hist').includes('In lại') && tx('.modal .hist').includes('Số lần in: 2'),
        () => toasts().join(' / ') + ' | ' + tx('.modal .hist'));
    }],
  ], cleanup: closeModal },

  { id: 'UI_12', name: 'Nhân viên không thấy chức năng sửa/hủy hóa đơn', steps: [
    ['Mở chi tiết một hóa đơn: chỉ có nút “In lại hóa đơn”', async () => {
      await openInvoiceRow('OD0001');
      const b = () => qa('.modal .modal-foot button').map(T);
      return check(() => b().length === 1 && b()[0] === 'In lại hóa đơn', () => b().join(', '));
    }],
    ['Gọi trực tiếp PUT /api/invoices/HD0001 bằng token nhân viên: 403', async () => {
      await closeModal();
      const r = await api('PUT', '/api/invoices/HD0001', { lines: [{ lineId: 1, quantity: 9 }], reason: 'thử' });
      return [r.status === 403, r.status + ' ' + JSON.stringify(r.data)];
    }],
  ] },

  { id: 'UI_13', name: 'Doanh thu cập nhật sau khi hủy hóa đơn', setup: async () => { await logout(); await login('quanly', 'Admin@123'); }, steps: [
    ['Mở “Doanh thu”, ghi lại các chỉ số', async () => {
      await nav('revenue'); V.rev0 = num(tx('.kpi.hero .v'));
      return [V.rev0 > 0, tx('.kpis')];
    }],
    ['Bấm một hóa đơn trong ngày, “Hủy hóa đơn”, nhập lý do, xác nhận: phiếu có dấu “ĐÃ HỦY”, lịch sử ghi người hủy và lý do', async () => {
      const row = qa('.main tr[data-act="inv-open"]').find(r => !r.classList.contains('void'));
      V.cancelNo = row.dataset.no; V.cancelAmt = num(T(row.querySelector('td:last-child')));
      await click(row); await waitFor(() => q('.modal .receipt'));
      await click('[data-act="inv-cancel"]'); await type('#ca-reason', 'Khách chuyển khoản nhầm, hoàn tiền');
      await click('[data-act="confirm-ok"]');
      return check(() => q('.modal .receipt .stamp') && tx('.modal .hist').includes('Hủy hóa đơn') && tx('.modal .hist').includes('quanly — Khách chuyển khoản nhầm, hoàn tiền'),
        () => V.cancelNo + ' | dấu: ' + tx('.modal .stamp') + ' | ' + tx('.modal .hist'));
    }],
    ['Quay lại “Doanh thu”: tổng giảm đúng bằng tổng hóa đơn vừa hủy', async () => {
      await closeModal(); await nav('revenue');
      return check(() => V.rev0 - num(tx('.kpi.hero .v')) === V.cancelAmt, () => `trước ${V.rev0}, sau ${num(tx('.kpi.hero .v'))}, hóa đơn hủy ${V.cancelAmt}`);
    }],
  ] },

  { id: 'UI_14', name: 'Khóa tài khoản từ giao diện', steps: [
    ['Mở “Quản lý › Tài khoản & phân quyền”, tắt “Hoạt động” của nhanvien2: thông báo đã khóa', async () => {
      await adminTab('users'); clearToasts();
      await click('input[data-change="user-active"][data-u="nhanvien2"]');
      return check(() => toasts().some(t => t.startsWith('Đã khóa nhanvien2')), () => toasts().join(' / '));
    }],
    ['Đăng xuất, đăng nhập nhanvien2: thông báo tài khoản đã bị khóa', async () => {
      await logout(); await login('nhanvien2', 'Nv@123');
      return check(() => tx('#lg-err') === 'Tài khoản đã bị khóa. Liên hệ quản lý.', () => tx('#lg-err'));
    }],
  ] },

  { id: 'UI_15', name: 'Chuyển bàn từ màn hình order', setup: async () => {
    await seed(); await login('nhanvien1', 'Nv@123'); await nav('tables'); V.od4 = cardNo(4); V.od9 = cardNo(9); V.od1 = cardNo(1);
  }, steps: [
    ['Mở Bàn 4, bấm “Chuyển bàn”: hộp thoại chỉ liệt kê các bàn trống', async () => {
      await openTable(4); await click('[data-act="move"]');
      const free = (await api('GET', '/api/tables')).data.filter(t => !t.orderNo).map(t => t.id).join(',');
      const shown = () => qa('.modal [data-act="move-to"]').map(e => e.dataset.id).join(',');
      return check(() => shown() === free, () => 'hiện: ' + qa('.modal [data-act="move-to"]').map(T).join(', ') + ' | bàn trống: ' + free);
    }],
    ['Chọn “Bàn 6”: thông báo đã chuyển, màn order chuyển sang Bàn 6', async () => {
      clearToasts(); await click('.modal [data-act="move-to"][data-id="6"]');
      return check(() => toasts().some(t => t.includes(`Đã chuyển order ${V.od4} sang Bàn 6`)) && tx('.page-head h1') === 'Bàn 6', () => toasts().join(' / ') + ' | ' + tx('.page-head h1'));
    }],
    ['Quay lại sơ đồ: Bàn 4 Trống, Bàn 6 có order 125.000đ', async () => {
      await nav('tables');
      return check(() => T(card(4)).includes('Trống') && cardNo(6) === V.od4 && T(card(6)).includes('125.000đ'), () => 'Bàn 4: ' + T(card(4)) + ' | Bàn 6: ' + T(card(6)));
    }],
  ] },

  { id: 'UI_16', name: 'Gộp bàn', steps: [
    ['Mở Bàn 6, bấm “Gộp bàn”: danh sách các bàn khác đang phục vụ kèm số order và tổng', async () => {
      await openTable(6); await click('[data-act="merge"]');
      const l = () => qa('.modal [data-act="merge-from"]').map(T);
      return check(() => l().length === 2 && l().some(t => t.includes('Bàn 9') && t.includes(V.od9) && t.includes('60.000đ')) && l().some(t => t.includes('Bàn 1') && t.includes(V.od1)), () => l().join(' / '));
    }],
    ['Chọn Bàn 9: tổng thành 185.000đ, món gộp sang vẫn khóa', async () => {
      await click(`.modal [data-act="merge-from"][data-no="${V.od9}"]`);
      return check(() => ticketTotal() === 'Tổng cộng 185.000đ' && lineOf('Cà phê sữa')?.classList.contains('locked'), () => ticketTotal() + ' | dòng Cà phê sữa khóa=' + !!lineOf('Cà phê sữa')?.classList.contains('locked'));
    }],
    ['Quay lại sơ đồ: Bàn 9 Trống', async () => {
      await nav('tables');
      return check(() => T(card(9)).includes('Trống'), () => T(card(9)));
    }],
  ] },

  { id: 'UI_18', name: 'Nhập tài khoản nhân viên vào ô xác nhận của Quản lý', steps: [
    ['Ở hộp thoại hủy món đã khóa (Bàn 1, Cà phê sữa), nhập nhanvien2 / Nv@123, lý do “Khách đổi ý”, bấm “Hủy món”: báo không phải quản lý, món không bị hủy', async () => {
      await openTable(1); await click(lineOf('Cà phê sữa').querySelector('[data-act="cancel-line"]'));
      await type('#ca-user', 'nhanvien2'); await type('#ca-pass', 'Nv@123'); await type('#ca-reason', 'Khách đổi ý');
      await click('[data-act="confirm-ok"]');
      const [ok, seen] = await check(() => tx('#ca-err') === 'Tài khoản này không phải quản lý.', () => tx('#ca-err'));
      await closeModal();
      return [ok && !!lineOf('Cà phê sữa') && ticketTotal() === 'Tổng cộng 121.000đ', seen + ' | ' + ticketTotal()];
    }],
  ] },

  { id: 'UI_17', name: 'Quản lý xác nhận hủy món đã khóa ngay trên máy nhân viên', steps: [
    ['Mở Bàn 1, bấm “Hủy món” ở dòng Cà phê sữa: hộp thoại có ô tài khoản, mật khẩu, lý do', async () => {
      await openTable(1); await click(lineOf('Cà phê sữa').querySelector('[data-act="cancel-line"]'));
      return check(() => T(modal()).includes('Món đã khóa, cần tài khoản Quản lý') && q('#ca-user') && q('#ca-pass') && q('#ca-reason'), () => tx('.modal .modal-body'));
    }],
    ['Nhập quanly / Admin@123, lý do “Khách đổi ý”, bấm “Hủy món”: dòng bị hủy, tổng giảm, vẫn đăng nhập bằng nhanvien1', async () => {
      await type('#ca-user', 'quanly'); await type('#ca-pass', 'Admin@123'); await type('#ca-reason', 'Khách đổi ý');
      clearToasts(); await click('[data-act="confirm-ok"]');
      return check(() => toasts().some(t => t.startsWith('Đã hủy món')) && !lineOf('Cà phê sữa') && ticketTotal() === 'Tổng cộng 96.000đ' && tx('.who .meta').includes('nhanvien1'),
        () => toasts().join(' / ') + ' | ' + ticketTotal() + ' | ' + tx('.who .meta'));
    }],
  ] },

  { id: 'UI_19', name: 'Hủy order đã cất mà không nhập lý do', steps: [
    ['Bấm “Hủy order”: hộp thoại yêu cầu tài khoản Quản lý và lý do', async () => {
      await click('#ticket [data-act="cancel-order"]');
      return check(() => tx('.modal h2').startsWith('Hủy cả order') && q('#ca-user') && q('#ca-reason'), () => tx('.modal h2') + ' | ' + tx('.modal .notice'));
    }],
    ['Để trống các ô, bấm “Hủy order”: dòng đỏ “Hãy nhập lý do.”, order vẫn Đã cất', async () => {
      await click('[data-act="confirm-ok"]');
      const [ok, seen] = await check(() => tx('#ca-err') === 'Hãy nhập lý do.', () => tx('#ca-err'));
      const o = (await api('GET', '/api/orders/' + V.od1)).data || {};
      await closeModal();
      return [ok && o.status === 'Held', seen + ' | trạng thái order=' + o.status];
    }],
  ] },

  { id: 'UI_20', name: 'Quản lý sửa số lượng trong hóa đơn', setup: async () => {
    await logout(); await login('quanly', 'Admin@123');
    const inv = (await api('GET', '/api/invoices')).data.find(i => i.tableName === 'Bàn 2' && dayKey(i.paidAt) === today() && i.status === 'Paid' && i.total === 85000);
    V.hdA = inv ? inv.invoiceNo : '(không tìm thấy hóa đơn Bàn 2 85.000đ)';
    await nav('revenue'); V.rev1 = num(tx('.kpi.hero .v'));
  }, steps: [
    ['Mở hóa đơn Bàn 2, bấm “Sửa hóa đơn”, tăng Cà phê sữa lên 3: tổng mới 110.000đ', async () => {
      await openInvoiceRow(V.hdA); await click('[data-act="inv-edit"]');
      const cafe = await waitFor(() => qa('.modal .line').find(l => T(l).includes('Cà phê sữa')));
      await click(cafe.querySelector('[data-act="e-qty"][data-d="1"]'));
      const f = () => T(qa('.modal .field').find(x => T(x).startsWith('Tổng mới')));
      return check(() => f().startsWith('Tổng mới 110.000đ'), () => V.hdA + ' | ' + f());
    }],
    ['Bấm “Lưu thay đổi” khi chưa nhập lý do: báo cần nhập lý do', async () => {
      await click('[data-act="e-save"]');
      return check(() => tx('#e-err') === 'Hãy nhập lý do chỉnh sửa.', () => tx('#e-err'));
    }],
    ['Nhập lý do, lưu: lịch sử ghi người sửa và lý do; doanh thu tăng đúng 25.000đ', async () => {
      await type('#e-reason', 'Khách gọi thêm 1 Cà phê sữa'); await click('[data-act="e-save"]');
      const [ok, seen] = await check(() => tx('.modal .hist').includes('Sửa hóa đơn') && tx('.modal .hist').includes('quanly — Tổng 85.000 → 110.000. Khách gọi thêm 1 Cà phê sữa'), () => tx('.modal .hist'));
      await closeModal(); await nav('revenue');
      const [ok2] = await check(() => num(tx('.kpi.hero .v')) - V.rev1 === 25000, () => '');
      return [ok && ok2, seen + ` | doanh thu ${V.rev1} → ${num(tx('.kpi.hero .v'))}`];
    }],
  ] },

  { id: 'UI_26', name: 'Quản lý bỏ món và đổi phương thức khi sửa hóa đơn', steps: [
    ['Mở hóa đơn, bấm “Sửa hóa đơn”, “Bỏ món” ở Trà sữa truyền thống: tổng mới 75.000đ', async () => {
      await openInvoiceRow(V.hdA); await click('[data-act="inv-edit"]');
      const ts = await waitFor(() => qa('.modal .line').find(l => T(l).includes('Trà sữa truyền thống')));
      await click(ts.querySelector('[data-act="e-del"]'));
      const f = () => T(qa('.modal .field').find(x => T(x).startsWith('Tổng mới')));
      return check(() => f().startsWith('Tổng mới 75.000đ'), f);
    }],
    ['Chọn “Chuyển khoản”, nhập lý do, lưu: còn 1 dòng, phương thức chuyển khoản, lịch sử ghi thay đổi', async () => {
      await choose('#e-method', 'Transfer'); await type('#e-reason', 'Khách trả lại trà sữa, chuyển khoản');
      await click('[data-act="e-save"]');
      const r = () => T(q('.modal .receipt'));
      return check(() => r().includes('Cà phê sữa') && !r().includes('Trà sữa truyền thống') && r().includes('Thanh toán Chuyển khoản') && tx('.modal .hist').includes('đổi sang chuyển khoản'),
        () => (r().match(/TỔNG TIỀN [\d.]+đ Thanh toán [^\s]+ [^\s]+/) || [''])[0] + ' | ' + tx('.modal .hist'));
    }],
  ], cleanup: closeModal },

  { id: 'UI_21', name: 'Quản lý thêm món mới, nhân viên thấy ngay trên màn order', steps: [
    ['“Quản lý › Thực đơn”, “+ Thêm món”: Bạc xỉu, nhóm Cà phê, 22.000 / 26.000 / 30.000, “Lưu”: thông báo đã lưu', async () => {
      await adminTab('menu'); await click('button.primary[data-act="menu-edit"]');
      await type('#m-name', 'Bạc xỉu'); await type('#m-cat', 'Cà phê'); await type('#m-S', '22000'); await type('#m-M', '26000'); await type('#m-L', '30000');
      clearToasts(); await click('[data-act="menu-save"]');
      return check(() => toasts().includes('Đã lưu món Bạc xỉu'), () => toasts().join(' / ') + tx('#m-err'));
    }],
    ['Mở một order (Bàn 3): thẻ “Bạc xỉu” có giá ba size vừa nhập', async () => {
      await nav('tables'); await openTable(3);
      return check(() => T(mcard('Bạc xỉu')).includes('Nhỏ 22k Vừa 26k Lớn 30k'), () => T(mcard('Bạc xỉu')) || 'không thấy thẻ Bạc xỉu');
    }],
  ] },

  { id: 'UI_22', name: 'Cấp quyền rồi nhân viên tự hủy món đã khóa', steps: [
    ['“Quản lý › Tài khoản & phân quyền”, tắt rồi bật lại quyền của nhanvien2: thông báo thu hồi rồi cấp quyền', async () => {
      await adminTab('users'); clearToasts();
      await click('input[data-change="perm"][data-u="nhanvien2"]'); await waitToast('Đã thu hồi');
      await click('input[data-change="perm"][data-u="nhanvien2"]');
      return check(() => toasts().some(t => t.startsWith('Đã thu hồi quyền')) && toasts().some(t => t.startsWith('Đã cấp quyền')), () => toasts().join(' / '));
    }],
    ['Đăng nhập nhanvien2, mở Bàn 1, “Hủy món” ở dòng đã khóa: chỉ hỏi lý do, không đòi tài khoản Quản lý; món được hủy', async () => {
      await logout(); await login('nhanvien2', 'Nv@123'); await openTable(1);
      const n0 = qa('#ticket .line.locked').length;
      await click('#ticket .line.locked [data-act="cancel-line"]');
      const noAuth = !!(await waitFor(() => q('#ca-reason'))) && !q('#ca-user');
      await type('#ca-reason', 'Khách đổi ý'); clearToasts(); await click('[data-act="confirm-ok"]');
      const [ok, seen] = await check(() => toasts().some(t => t.startsWith('Đã hủy món')) && qa('#ticket .line.locked').length === n0 - 1, () => toasts().join(' / ') + ' | dòng khóa còn ' + qa('#ticket .line.locked').length);
      return [noAuth && ok, 'chỉ hỏi lý do=' + noAuth + ' | ' + seen];
    }],
  ] },

  { id: 'UI_24', name: 'Tài khoản bị khóa trong lúc đang sử dụng', steps: [
    ['Quản lý khóa nhanvien2 (PATCH /api/users/nhanvien2/status, Locked)', async () => {
      const lg = await api('POST', '/api/auth/login', { username: 'quanly', password: 'Admin@123' }, null);
      const r = await api('PATCH', '/api/users/nhanvien2/status', { status: 'Locked' }, lg.data.token);
      await api('POST', '/api/auth/logout', undefined, lg.data.token);
      return [r.status === 200 && r.data.status === 'Locked', r.status + ' ' + JSON.stringify(r.data)];
    }],
    ['Trên máy nhanvien2, bấm “Bàn & Order”: về màn đăng nhập với thông báo phiên hết hạn hoặc tài khoản bị khóa', async () => {
      await click('.nav [data-act="nav"][data-v="tables"]');
      return check(() => q('#login-form') && tx('#lg-err').startsWith('Phiên đăng nhập đã hết hạn hoặc tài khoản đã bị khóa'), () => tx('#lg-err'));
    }],
    ['Đăng nhập lại nhanvien2 / Nv@123: báo tài khoản đã bị khóa', async () => {
      await login('nhanvien2', 'Nv@123');
      return check(() => tx('#lg-err') === 'Tài khoản đã bị khóa. Liên hệ quản lý.', () => tx('#lg-err'));
    }],
  ] },

  { id: 'UI_23', name: 'Nhật ký hiển thị các thao tác nhạy cảm', setup: async () => { await login('quanly', 'Admin@123'); }, steps: [
    ['Mở “Quản lý › Nhật ký hủy/sửa”: bảng thời gian, người thực hiện, thao tác, đối tượng, chi tiết; mới nhất ở trên', async () => {
      await adminTab('audit');
      const head = () => qa('.main table.tbl thead th').map(T).join(' | ');
      const ids = () => qa('.main table.tbl tbody tr').map(r => num(T(r.cells[0])));
      const rows = () => qa('.main table.tbl tbody tr').map(r => [...r.cells].slice(2, 5).map(T).join(' · '));
      return check(() => lc(head()) === '# | thời gian | người thực hiện | thao tác | đối tượng | chi tiết' && ids().length > 1 && ids().every((v, i, a) => i === 0 || a[i - 1] > v)
        && rows().some(r => r.startsWith('quanly · Hủy món đã khóa')) && rows().some(r => r.startsWith('nhanvien2 · Hủy món đã khóa')) && rows().some(r => r.startsWith('quanly · Khóa tài khoản')),
        () => head() + ' || ' + rows().slice(0, 6).join(' / '));
    }],
  ] },

  { id: 'UI_25', name: 'Giao diện trên màn hình điện thoại', setup: async () => { FR.style.width = '375px'; FR.style.height = '812px'; await sleep(400); }, steps: [
    ...[['Bàn & Order', () => nav('tables')], ['Màn order Bàn 6', () => openTable(6)], ['Hóa đơn', () => nav('invoices')], ['Doanh thu', () => nav('revenue')],
      ['Quản lý › Thực đơn', () => adminTab('menu')], ['Quản lý › Tài khoản & phân quyền', () => adminTab('users')], ['Quản lý › Nhật ký hủy/sửa', () => adminTab('audit')], ['Quản lý › Cửa hàng & ngân hàng', () => adminTab('settings')]]
      .map(([name, open]) => [`Khổ 375 × 812, mở ${name}: không bị cuộn ngang`, async () => {
        await open(); await sleep(250);
        const e = D().documentElement;
        return [e.scrollWidth <= e.clientWidth + 1, `rộng nội dung ${e.scrollWidth}px / khung ${e.clientWidth}px`];
      }]),
  ], cleanup: async () => { FR.style.width = ''; FR.style.height = ''; await sleep(300); } },

  { id: 'UI_27', name: 'Đổi tài khoản ngân hàng nhận chuyển khoản', steps: [
    ['“Quản lý › Cửa hàng & ngân hàng”: Vietcombank, 1012345678, “nguyen van min”, “Lưu thay đổi”: đã lưu, QR xem trước cập nhật, tên chủ TK viết hoa', async () => {
      await adminTab('settings');
      await choose('#s-bank', '970436'); await type('#s-acc', '1012345678'); await type('#s-accname', 'nguyen van min');
      clearToasts(); await click('#settings-form button[type="submit"]');
      const kv = () => tx('.main .qr-wrap .kv');
      return check(() => toasts().includes('Đã lưu thông tin cửa hàng') && kv().includes('Ngân hàng Vietcombank') && kv().includes('Số TK 1012345678') && kv().includes('Chủ TK NGUYEN VAN MIN'), () => toasts().join(' / ') + ' | ' + kv());
    }],
    ['Mở một order (Bàn 6), “Tính tiền”, chọn “Chuyển khoản”: thông tin và mã QR dùng tài khoản mới', async () => {
      await nav('tables'); await openTable(6); V.od6 = (await api('GET', '/api/tables')).data.find(t => t.id === 6).orderNo;
      await click('[data-act="checkout"]'); await click('[data-act="pay-method"][data-m="Transfer"]');
      const qd = ((await api('GET', `/api/orders/${V.od6}/provisional`)).data?.qr?.qrData) || '';
      return check(() => tx('.modal .kv').includes('Ngân hàng Vietcombank') && tx('.modal .kv').includes('Số TK 1012345678') && tx('.modal .kv').includes('Chủ TK NGUYEN VAN MIN') && qd.includes('970436') && qd.includes('1012345678'),
        () => tx('.modal .kv') + ' | VietQR: ' + qd);
    }],
  ], cleanup: closeModal },

  { id: 'UI_28', name: 'Quản lý thêm, sửa, ngừng bán và xóa topping', setup: async () => { await closeModal(); if (!q('.nav [data-v="admin"]')) await login('quanly', 'Admin@123'); }, steps: [
    ['“Quản lý › Topping”, “+ Thêm topping”: Thạch cà phê, giá 6.000, “Lưu”: thông báo đã lưu, bảng có dòng mới', async () => {
      await adminTab('topping'); await click('button.primary[data-act="top-edit"]');
      await type('#t-name', 'Thạch cà phê'); await type('#t-price', '6000');
      clearToasts(); await click('[data-act="top-save"]');
      return check(() => toasts().includes('Đã lưu topping') && rowOf('Thạch cà phê') && T(rowOf('Thạch cà phê').cells[1]) === '6.000đ', () => toasts().join(' / ') + tx('#t-err') + ' | ' + T(rowOf('Thạch cà phê')));
    }],
    ['Bấm “Sửa”, đổi giá thành 7.000, “Lưu”: dòng Thạch cà phê ghi 7.000đ', async () => {
      await click(rowOf('Thạch cà phê').querySelector('[data-act="top-edit"]'));
      await type('#t-price', '7000'); await click('[data-act="top-save"]');
      return check(() => !modal() && T(rowOf('Thạch cà phê').cells[1]) === '7.000đ', () => T(rowOf('Thạch cà phê')) + tx('#t-err'));
    }],
    ['Mở Bàn 5, bấm Trà sữa truyền thống: hộp thoại có Thạch cà phê giá 7k', async () => {
      await nav('tables'); await openTable(5); await click(mcard('Trà sữa truyền thống'));
      const [ok, seen] = await check(() => T(byText('[data-act="p-top"]', 'Thạch cà phê')).includes('7'), () => qa('[data-act="p-top"]').map(T).join(' | '));
      await closeModal(); return [ok, seen];
    }],
    ['Tắt công tắc “Đang bán” của Thạch cà phê, mở lại hộp thoại chọn món: không còn Thạch cà phê', async () => {
      await adminTab('topping'); await click(rowOf('Thạch cà phê').querySelector('input[data-change="top-active"]'));
      await waitFor(() => rowOf('Thạch cà phê') && !rowOf('Thạch cà phê').querySelector('input').checked);
      const off = !rowOf('Thạch cà phê').querySelector('input').checked;
      await nav('tables'); await openTable(5); await click(mcard('Trà sữa truyền thống'));
      const [ok, seen] = await check(() => qa('[data-act="p-top"]').length > 0 && !byText('[data-act="p-top"]', 'Thạch cà phê'), () => qa('[data-act="p-top"]').map(T).join(' | '));
      await closeModal(); return [off && ok, 'công tắc tắt=' + off + ' | topping chọn được: ' + seen];
    }],
    ['Bấm “Xóa” rồi xác nhận: bảng không còn dòng Thạch cà phê', async () => {
      await adminTab('topping'); await click(rowOf('Thạch cà phê').querySelector('[data-act="top-del"]'));
      const ask = tx('.modal'); await click('[data-act="confirm-ok"]');
      const names = () => qa('.main table.tbl tbody tr').map(r => T(r.cells[0])).join(', ');
      const [ok, seen] = await check(() => !modal() && qa('.main table.tbl tbody tr').length > 0 && !rowOf('Thạch cà phê'), names);
      return [ok && ask.includes('Xóa Thạch cà phê?'), 'hỏi: ' + ask + ' | còn: ' + seen];
    }],
  ], cleanup: closeModal },

  { id: 'UI_29', name: 'Quản lý thêm, đổi tên và xóa bàn', steps: [
    ['“Quản lý › Bàn”, bấm “+ Thêm bàn”: thông báo “Đã thêm Bàn 11”, bảng có thêm một dòng Trống', async () => {
      await adminTab('tables'); V.n29 = qa('.main table.tbl tbody tr').length;
      clearToasts(); await click('[data-act="table-add"]');
      return check(() => toasts().includes('Đã thêm Bàn 11') && qa('.main table.tbl tbody tr').length === V.n29 + 1 && T(rowOf('Bàn 11').cells[1]) === 'Trống', () => toasts().join(' / ') + ' | ' + qa('.main table.tbl tbody tr').length + ' dòng | ' + T(rowOf('Bàn 11')));
    }],
    ['Bấm “Đổi tên”, nhập “Bàn 1” (trùng), “Lưu”: báo tên bàn đã tồn tại, hộp thoại vẫn mở', async () => {
      await click(rowOf('Bàn 11').querySelector('[data-act="table-rename"]'));
      await type('#tb-name', 'Bàn 1'); await click('[data-act="table-save"]');
      return check(() => tx('#tb-err').includes('Tên bàn đã tồn tại') && !!modal(), () => tx('#tb-err'));
    }],
    ['Nhập “Bàn VIP”, “Lưu”: bảng và sơ đồ bàn hiện “Bàn VIP”', async () => {
      await type('#tb-name', 'Bàn VIP'); await click('[data-act="table-save"]');
      const inList = !!(await waitFor(() => !modal() && rowOf('Bàn VIP')));
      await nav('tables');
      const [ok, seen] = await check(() => qa('.tcard').some(c => T(c).includes('Bàn VIP')), () => T(qa('.tcard').find(c => T(c).includes('Bàn VIP'))));
      return [inList && ok, 'bảng có Bàn VIP=' + inList + ' | thẻ: ' + seen];
    }],
    ['Bàn đang có order (Bàn 1): nút “Xóa” bị mờ, không bấm được', async () => {
      await adminTab('tables');
      const b = () => rowOf('Bàn 1').querySelector('[data-act="table-del"]');
      return check(() => T(rowOf('Bàn 1')).includes('Đang phục vụ') && b().disabled, () => T(rowOf('Bàn 1')) + ' | nút Xóa bị khóa=' + b().disabled);
    }],
    ['Bấm “Xóa” ở Bàn VIP rồi xác nhận: bảng và sơ đồ bàn không còn Bàn VIP', async () => {
      await click(rowOf('Bàn VIP').querySelector('[data-act="table-del"]'));
      const ask = tx('.modal'); await click('[data-act="confirm-ok"]');
      const gone = !!(await waitFor(() => !modal() && qa('.main table.tbl tbody tr').length === V.n29 && !rowOf('Bàn VIP')));
      await nav('tables');
      const [ok, seen] = await check(() => qa('.tcard').length === V.n29 && !qa('.tcard').some(c => T(c).includes('Bàn VIP')), () => qa('.tcard').length + ' thẻ bàn');
      return [gone && ok && ask.includes('Xóa Bàn VIP?'), 'hỏi: ' + ask + ' | bảng đã xóa=' + gone + ' | ' + seen];
    }],
  ], cleanup: closeModal },
];

/* ---------- Bộ chạy ---------- */
export async function runAll({ frame, onCase, onStep, shouldStop }) {
  FR = frame; printed = 0;
  const started = new Date().toISOString();
  const results = [];
  for (const c of CASES) {
    if (shouldStop && shouldStop()) break;
    const r = { id: c.id, name: c.name, status: 'Đạt', steps: [] };
    onCase && onCase(c.id, 'running', r);
    try { if (c.setup) await c.setup(); }
    catch (e) { r.steps.push({ desc: 'Chuẩn bị tiền điều kiện', ok: false, seen: 'Lỗi: ' + e.message }); }
    for (const [desc, fn] of c.steps) {
      if (shouldStop && shouldStop()) break;
      let ok = false, seen = '';
      try { [ok, seen] = await fn(); ok = !!ok; } catch (e) { ok = false; seen = 'Lỗi script: ' + e.message; }
      r.steps.push({ desc, ok, seen: String(seen ?? '') });
      onStep && onStep(c.id, r.steps[r.steps.length - 1]);
    }
    try { if (c.cleanup) await c.cleanup(); } catch { }
    if (r.steps.some(s => !s.ok)) r.status = 'Không đạt';
    results.push(r);
    onCase && onCase(c.id, r.status, r);
  }
  // Trả dữ liệu về như ban đầu để giao diện dùng tiếp bình thường
  try { await seed(); } catch { }
  results.sort((a, b) => a.id.localeCompare(b.id));
  const out = { started, finished: new Date().toISOString(), userAgent: navigator.userAgent, viewport: FR.clientWidth + 'x' + FR.clientHeight, total: results.length, passed: results.filter(r => r.status === 'Đạt').length, results };
  try { const s = await fetch('/api/test/ui-results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(out) }); out.savedTo = (await s.json()).file; } catch { }
  return out;
}
