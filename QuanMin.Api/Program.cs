// QuanMin.Api — API và giao diện mẫu của hệ thống ORDER Quán MIN
// Dữ liệu lưu trong bộ nhớ: khởi động lại máy chủ là mất dữ liệu (xem mục 3.6 của báo cáo).
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http.Json;

var builder = WebApplication.CreateBuilder(args);
builder.Services.Configure<JsonOptions>(o =>
{
    // Giữ nguyên tiếng Việt trong JSON, không mã hóa \uXXXX
    o.SerializerOptions.Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping;
});
var app = builder.Build();

var S = new Store(app.Configuration);
S.Reset();
if (app.Configuration.GetValue("Demo:SeedDemoOnStartup", true)) S.SeedDemo();

// BUG-API-001 / BUG-API-002 (mục 6.1.4): mặc định KHÔNG bật để hệ thống chạy đúng như lần kiểm thử trong báo cáo.
// Đặt "Demo:FixBug001": true trong appsettings.json để áp dụng bản sửa rồi chạy lại bộ hồi quy (mục 6.1.5).
if (app.Configuration.GetValue("Demo:FixBug001", false))
{
    app.Use(async (ctx, next) =>
    {
        try { await next(); }
        catch (BadHttpRequestException) { await WriteError(ctx, 400, "Dữ liệu gửi lên không đúng định dạng JSON hoặc sai kiểu dữ liệu"); }
        catch (Exception) { await WriteError(ctx, 500, "Máy chủ gặp lỗi, vui lòng thử lại"); }
    });
}

app.UseDefaultFiles();
app.UseStaticFiles();

IResult E(int code, string msg) => Results.Json(new { error = msg }, statusCode: code);

IResult Guard(HttpContext ctx, Func<User, IResult> handler, bool managerOnly = false)
{
    lock (S.Sync)
    {
        var u = S.Authenticate(ctx);
        if (u == null) return E(401, "Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ");
        if (managerOnly && u.Role != Roles.QuanLy) return E(403, "Chức năng chỉ dành cho Quản lý");
        return handler(u);
    }
}

// ---------- Hệ thống ----------
app.MapGet("/api/health", () => Results.Json(new { status = "UP", time = DateTime.Now }));
app.MapPost("/api/test/reset", () => { lock (S.Sync) S.Reset(); return Results.Json(new { message = "Đã khởi tạo lại dữ liệu mẫu" }); });
app.MapPost("/api/test/seed-demo", () => { lock (S.Sync) { S.Reset(); S.SeedDemo(); } return Results.Json(new { message = "Đã tạo dữ liệu trình diễn" }); });
// Nhận kết quả của trang kiểm thử giao diện tự động (wwwroot/test) và lưu ra QuanMin/giaodien/ket_qua_giao_dien.json
app.MapPost("/api/test/ui-results", async (HttpContext ctx) =>
{
    using var rd = new StreamReader(ctx.Request.Body, Encoding.UTF8);
    var body = await rd.ReadToEndAsync();
    try { System.Text.Json.JsonDocument.Parse(body).Dispose(); } catch { return E(400, "Kết quả không phải JSON"); }
    var dir = Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "..", "giaodien"));
    Directory.CreateDirectory(dir);
    var file = Path.Combine(dir, "ket_qua_giao_dien.json");
    await File.WriteAllTextAsync(file, body, new UTF8Encoding(false));
    return Results.Json(new { message = "Đã lưu kết quả", file });
});

// ---------- Đăng nhập ----------
app.MapPost("/api/auth/login", (LoginReq? req) => { lock (S.Sync) return S.Login(req); });
app.MapPost("/api/auth/logout", (HttpContext ctx) => Guard(ctx, u => S.Logout(ctx)));
app.MapGet("/api/auth/me", (HttpContext ctx) => Guard(ctx, u => Results.Json(Dto.User(u))));

// ---------- Tài khoản và quyền ----------
app.MapGet("/api/users", (HttpContext ctx) => Guard(ctx, u => Results.Json(S.Users.Select(Dto.User)), true));
app.MapPost("/api/users", (HttpContext ctx, UserReq? req) => Guard(ctx, u => S.CreateUser(u, req), true));
app.MapPatch("/api/users/{username}/status", (HttpContext ctx, string username, StatusReq? req) => Guard(ctx, u => S.SetUserStatus(u, username, req), true));
app.MapPost("/api/users/{username}/permissions", (HttpContext ctx, string username, PermReq? req) => Guard(ctx, u => S.Grant(u, username, req?.Permission), true));
app.MapDelete("/api/users/{username}/permissions/{permission}", (HttpContext ctx, string username, string permission) => Guard(ctx, u => S.Revoke(u, username, permission), true));

// ---------- Bàn, thực đơn, topping ----------
app.MapGet("/api/tables", (HttpContext ctx) => Guard(ctx, u => Results.Json(S.TableList())));
app.MapGet("/api/menu", (HttpContext ctx) => Guard(ctx, u => Results.Json(S.Menu.Select(Dto.Menu))));
app.MapGet("/api/menu/{id:int}", (HttpContext ctx, int id) => Guard(ctx, u =>
{
    var m = S.Menu.FirstOrDefault(x => x.Id == id);
    return m == null ? E(404, "Không tìm thấy món") : Results.Json(Dto.Menu(m));
}));
app.MapPost("/api/menu", (HttpContext ctx, MenuReq? req) => Guard(ctx, u => S.CreateMenu(req), true));
app.MapPut("/api/menu/{id:int}", (HttpContext ctx, int id, MenuReq? req) => Guard(ctx, u => S.UpdateMenu(id, req), true));
app.MapDelete("/api/menu/{id:int}", (HttpContext ctx, int id) => Guard(ctx, u => S.DeleteMenu(id), true));
app.MapGet("/api/toppings", (HttpContext ctx) => Guard(ctx, u => Results.Json(S.Toppings.Select(Dto.Topping))));
app.MapPost("/api/toppings", (HttpContext ctx, ToppingReq? req) => Guard(ctx, u => S.CreateTopping(req), true));
app.MapPut("/api/toppings/{id:int}", (HttpContext ctx, int id, ToppingReq? req) => Guard(ctx, u => S.UpdateTopping(id, req), true));
app.MapDelete("/api/toppings/{id:int}", (HttpContext ctx, int id) => Guard(ctx, u => S.DeleteTopping(id), true));

// ---------- Quản lý bàn, tài khoản, cửa hàng (phục vụ màn hình Quản lý) ----------
app.MapPost("/api/tables", (HttpContext ctx, TableReq? req) => Guard(ctx, u => S.AddTable(req), true));
app.MapPut("/api/tables/{id:int}", (HttpContext ctx, int id, TableReq? req) => Guard(ctx, u => S.RenameTable(id, req), true));
app.MapDelete("/api/tables/{id:int}", (HttpContext ctx, int id) => Guard(ctx, u => S.DeleteTable(id), true));
app.MapPut("/api/users/{username}", (HttpContext ctx, string username, UserReq? req) => Guard(ctx, u => S.UpdateUser(u, username, req), true));
app.MapGet("/api/settings", (HttpContext ctx) => Guard(ctx, u => Results.Json(S.Settings)));
app.MapPut("/api/settings", (HttpContext ctx, ShopSettings? req) => Guard(ctx, u => S.UpdateSettings(req), true));
app.MapPost("/api/admin/clear-sales", (HttpContext ctx) => Guard(ctx, u => { S.ClearSales(); return Results.Json(new { message = "Đã xóa toàn bộ order và hóa đơn" }); }, true));

// ---------- Order ----------
app.MapGet("/api/orders", (HttpContext ctx) => Guard(ctx, u => Results.Json(S.Orders.Where(o => o.IsActive).Select(o => Dto.Order(o, S)))));
app.MapPost("/api/orders", (HttpContext ctx, CreateOrderReq? req) => Guard(ctx, u => S.CreateOrder(u, req)));
app.MapGet("/api/orders/{no}", (HttpContext ctx, string no) => Guard(ctx, u =>
{
    var o = S.FindOrder(no);
    return o == null ? E(404, "Không tìm thấy order") : Results.Json(Dto.Order(o, S));
}));
app.MapPost("/api/orders/{no}/items", (HttpContext ctx, string no, LineReq? req) => Guard(ctx, u => S.AddLine(u, no, req)));
app.MapPut("/api/orders/{no}/items/{lineId:int}", (HttpContext ctx, string no, int lineId, LineReq? req) => Guard(ctx, u => S.UpdateLine(u, no, lineId, req)));
app.MapDelete("/api/orders/{no}/items/{lineId:int}", (HttpContext ctx, string no, int lineId, string? reason) => Guard(ctx, u => S.DeleteLine(u, no, lineId, reason)));
app.MapPost("/api/orders/{no}/hold", (HttpContext ctx, string no) => Guard(ctx, u => S.Hold(u, no)));
app.MapPost("/api/orders/{no}/cancel", (HttpContext ctx, string no, ReasonReq? req) => Guard(ctx, u => S.CancelOrder(u, no, req?.Reason)));
app.MapPost("/api/orders/{no}/move", (HttpContext ctx, string no, MoveReq? req) => Guard(ctx, u => S.Move(u, no, req?.ToTableId)));
app.MapPost("/api/orders/{no}/merge", (HttpContext ctx, string no, MergeReq? req) => Guard(ctx, u => S.Merge(u, no, req?.FromOrderNo)));
app.MapGet("/api/orders/{no}/provisional", (HttpContext ctx, string no) => Guard(ctx, u => S.Provisional(no)));
app.MapPost("/api/orders/{no}/payments", (HttpContext ctx, string no, PayReq? req) => Guard(ctx, u => S.Pay(u, no, req)));

// ---------- Hóa đơn ----------
app.MapGet("/api/invoices", (HttpContext ctx, string? orderNo, string? date) => Guard(ctx, u => S.ListInvoices(orderNo, date)));
app.MapGet("/api/invoices/{no}", (HttpContext ctx, string no) => Guard(ctx, u =>
{
    var inv = S.FindInvoice(no);
    return inv == null ? E(404, "Không tìm thấy hóa đơn") : Results.Json(Dto.Invoice(inv, S));
}));
app.MapPost("/api/invoices/{no}/print", (HttpContext ctx, string no) => Guard(ctx, u => S.Print(u, no)));
app.MapPut("/api/invoices/{no}", (HttpContext ctx, string no, InvoiceEditReq? req) => Guard(ctx, u => S.EditInvoice(u, no, req), true));
app.MapPost("/api/invoices/{no}/cancel", (HttpContext ctx, string no, ReasonReq? req) => Guard(ctx, u => S.CancelInvoice(u, no, req?.Reason), true));

// ---------- Doanh thu, báo cáo, nhật ký ----------
app.MapGet("/api/revenue/daily", (HttpContext ctx, string? date) => Guard(ctx, u => S.Revenue(date), true));
app.MapGet("/api/reports/top-items", (HttpContext ctx, string? date) => Guard(ctx, u => S.TopItems(date), true));
app.MapGet("/api/audit", (HttpContext ctx) => Guard(ctx, u => Results.Json(S.Audit.OrderByDescending(a => a.Id)), true));

app.MapFallback("/api/{**rest}", () => E(404, "Không tìm thấy đường dẫn API"));

try { app.Run(); }
catch (IOException ex) when (ex.InnerException is Microsoft.AspNetCore.Connections.AddressInUseException)
{
    Console.WriteLine();
    Console.WriteLine("Cổng 5080 đang được một chương trình khác sử dụng (thường là QuanMin.Api đã chạy sẵn).");
    Console.WriteLine("- Nếu hệ thống đã chạy: mở http://localhost:5080");
    Console.WriteLine("- Muốn khởi động lại: chạy file chay.bat trong thư mục QuanMin (tự tắt bản cũ rồi chạy lại).");
    Environment.ExitCode = 1;
}

static async Task WriteError(HttpContext ctx, int code, string msg)
{
    if (ctx.Response.HasStarted) return;
    ctx.Response.Clear();
    ctx.Response.StatusCode = code;
    await ctx.Response.WriteAsJsonAsync(new { error = msg });
}

// ======================================================================
// Dữ liệu yêu cầu (request body)
// ======================================================================
record LoginReq(string? Username, string? Password);
record UserReq(string? Username, string? Password, string? FullName, string? Role);
record StatusReq(string? Status);
record PermReq(string? Permission);
record MenuReq(string? Name, string? Category, Dictionary<string, int>? Prices, string? Status);
record ToppingReq(string? Name, int? Price, bool? Active);
record TableReq(string? Name);
record CreateOrderReq(int? TableId);
record LineReq(int? MenuItemId, string? Size, int? Quantity, List<int>? ToppingIds, string? Note);
record ReasonReq(string? Reason);
record MoveReq(int? ToTableId);
record MergeReq(string? FromOrderNo);
record PayReq(string? Method, List<int>? Denominations, int? CashReceived);
record InvoiceEditReq(List<InvoiceLineEdit>? Lines, List<int>? RemoveLineIds, string? Method, string? Reason);
class ShopSettings
{
    public string ShopName { get; set; } = "Quán MIN";
    public string Address { get; set; } = "";
    public string Phone { get; set; } = "";
    public string BankBin { get; set; } = "970422";
    public string BankName { get; set; } = "MB Bank";
    public string AccountNo { get; set; } = "0123456789";
    public string AccountName { get; set; } = "QUAN MIN";
}
class HistoryEntry { public DateTime At { get; set; } public string By { get; set; } = ""; public string Action { get; set; } = ""; public string Detail { get; set; } = ""; }
record InvoiceLineEdit(int? LineId, int? Quantity);

// ======================================================================
// Thực thể
// ======================================================================
static class Roles { public const string NhanVien = "NhanVien"; public const string QuanLy = "QuanLy"; }
static class Perms { public const string EditLockedOrder = "EditLockedOrder"; }

class User
{
    public string Username { get; set; } = "";
    public string Password { get; set; } = "";
    public string FullName { get; set; } = "";
    public string Role { get; set; } = Roles.NhanVien;
    public string Status { get; set; } = "Active";
    public HashSet<string> Permissions { get; set; } = new();
    public bool CanEditLocked => Role == Roles.QuanLy || Permissions.Contains(Perms.EditLockedOrder);
}
class TableInfo { public int Id { get; set; } public string Name { get; set; } = ""; }
class MenuItem
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Category { get; set; } = "Khác";
    public Dictionary<string, int> Prices { get; set; } = new();
    public string Status { get; set; } = "DangBan";
}
class Topping { public int Id { get; set; } public string Name { get; set; } = ""; public int Price { get; set; } public bool Active { get; set; } = true; }
class LineTopping { public int Id { get; set; } public string Name { get; set; } = ""; public int Price { get; set; } }
class OrderLine
{
    public int LineId { get; set; }
    public int MenuItemId { get; set; }
    public string Name { get; set; } = "";
    public string Size { get; set; } = "M";
    public int BasePrice { get; set; }
    public List<LineTopping> Toppings { get; set; } = new();
    public int Quantity { get; set; }
    public string Note { get; set; } = "";
    public bool Locked { get; set; }
    public int UnitPrice => BasePrice + Toppings.Sum(t => t.Price);
    public int LineTotal => UnitPrice * Quantity;
    public OrderLine Clone() => new()
    {
        LineId = LineId, MenuItemId = MenuItemId, Name = Name, Size = Size, BasePrice = BasePrice,
        Toppings = Toppings.Select(t => new LineTopping { Id = t.Id, Name = t.Name, Price = t.Price }).ToList(),
        Quantity = Quantity, Note = Note, Locked = Locked
    };
}
class Order
{
    public string No { get; set; } = "";
    public int TableId { get; set; }
    public string Status { get; set; } = "Open"; // Open | Held | Paid | Cancelled | Merged
    public string CreatedBy { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime? HeldAt { get; set; }
    public List<OrderLine> Lines { get; set; } = new();
    public int NextLineId { get; set; } = 1;
    public string? InvoiceNo { get; set; }
    public string? CancelReason { get; set; }
    public string? CancelledBy { get; set; }
    public string? MergedInto { get; set; }
    public bool IsActive => Status == "Open" || Status == "Held";
    public int Total => Lines.Sum(l => l.LineTotal);
}
class Invoice
{
    public string No { get; set; } = "";
    public string OrderNo { get; set; } = "";
    public int TableId { get; set; }
    public string TableName { get; set; } = "";
    public DateTime PaidAt { get; set; }
    public string Cashier { get; set; } = "";
    public string Method { get; set; } = "Cash";
    public List<OrderLine> Lines { get; set; } = new();
    public int? CashReceived { get; set; }
    public List<int> Denominations { get; set; } = new();
    public int Change { get; set; }
    public string Status { get; set; } = "Paid"; // Paid | Cancelled
    public int PrintCount { get; set; }
    public string? EditedBy { get; set; }
    public DateTime? EditedAt { get; set; }
    public string? CancelReason { get; set; }
    public string? CancelledBy { get; set; }
    public DateTime? CancelledAt { get; set; }
    public List<HistoryEntry> History { get; set; } = new();
    public int Total => Lines.Sum(l => l.LineTotal);
}
class AuditEntry
{
    public int Id { get; set; }
    public DateTime Time { get; set; }
    public string User { get; set; } = "";
    public string Action { get; set; } = "";
    public string Target { get; set; } = "";
    public string Detail { get; set; } = "";
}

// ======================================================================
// Chuyển đổi dữ liệu trả về (không bao giờ trả mật khẩu)
// ======================================================================
static class Dto
{
    public static object User(User u) => new { username = u.Username, fullName = u.FullName, role = u.Role, status = u.Status, permissions = u.Permissions.OrderBy(p => p).ToList() };
    public static object Menu(MenuItem m) => new { id = m.Id, name = m.Name, category = m.Category, prices = m.Prices, status = m.Status };
    public static object Topping(Topping t) => new { id = t.Id, name = t.Name, price = t.Price, active = t.Active };
    public static object Line(OrderLine l) => new
    {
        lineId = l.LineId, menuItemId = l.MenuItemId, name = l.Name, size = l.Size, basePrice = l.BasePrice,
        toppings = l.Toppings.Select(t => new { id = t.Id, name = t.Name, price = t.Price }),
        unitPrice = l.UnitPrice, quantity = l.Quantity, lineTotal = l.LineTotal, note = l.Note, locked = l.Locked
    };
    public static object Order(Order o, Store s) => new
    {
        orderNo = o.No, tableId = o.TableId, tableName = s.TableName(o.TableId), status = o.Status,
        createdBy = o.CreatedBy, createdAt = o.CreatedAt, heldAt = o.HeldAt,
        lines = o.Lines.Select(Line), itemCount = o.Lines.Sum(l => l.Quantity), total = o.Total,
        invoiceNo = o.InvoiceNo, cancelReason = o.CancelReason, cancelledBy = o.CancelledBy, mergedInto = o.MergedInto
    };
    public static object Invoice(Invoice i, Store s) => new
    {
        invoiceNo = i.No, orderNo = i.OrderNo, tableId = i.TableId, tableName = i.TableName, paidAt = i.PaidAt,
        cashier = i.Cashier, method = i.Method, lines = i.Lines.Select(Line), total = i.Total,
        cashReceived = i.CashReceived, denominations = i.Denominations, change = i.Change, qr = s.Qr(i.Total),
        status = i.Status, printCount = i.PrintCount, editedBy = i.EditedBy, editedAt = i.EditedAt,
        cancelReason = i.CancelReason, cancelledBy = i.CancelledBy, cancelledAt = i.CancelledAt,
        history = i.History.Select(h => new { at = h.At, by = h.By, action = h.Action, detail = h.Detail })
    };
}

// ======================================================================
// Kho dữ liệu trong bộ nhớ và nghiệp vụ
// ======================================================================
class Store
{
    public readonly object Sync = new();
    static readonly string[] Sizes = { "S", "M", "L" };
    static readonly HashSet<int> ValidDenominations = new() { 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000 };
    static readonly Regex UsernameRx = new("^[a-z0-9_]{4,20}$");
    const string QrContent = "Thanh toan min";

    readonly IConfiguration cfg;
    public List<User> Users = new();
    public List<TableInfo> Tables = new();
    public List<MenuItem> Menu = new();
    public List<Topping> Toppings = new();
    public List<Order> Orders = new();
    public List<Invoice> Invoices = new();
    public List<AuditEntry> Audit = new();
    public ShopSettings Settings = new();
    readonly Dictionary<string, string> sessions = new(); // token -> username
    int orderSeq, invoiceSeq, menuSeq, toppingSeq, auditSeq;

    public Store(IConfiguration cfg) { this.cfg = cfg; }

    static IResult E(int code, string msg) => Results.Json(new { error = msg }, statusCode: code);
    IResult Ok(object body) => Results.Json(body);
    IResult Created(object body) => Results.Json(body, statusCode: 201);

    // ---------- Dữ liệu mẫu ----------
    public void Reset()
    {
        Users = new()
        {
            new User { Username = "quanly", Password = "Admin@123", FullName = "Quản lý Quán MIN", Role = Roles.QuanLy },
            new User { Username = "nhanvien1", Password = "Nv@123", FullName = "Nhân viên 1", Role = Roles.NhanVien },
            new User { Username = "nhanvien2", Password = "Nv@123", FullName = "Nhân viên 2", Role = Roles.NhanVien },
        };
        Tables = Enumerable.Range(1, 10).Select(i => new TableInfo { Id = i, Name = "Bàn " + i }).ToList();
        menuSeq = 0; toppingSeq = 0; orderSeq = 0; invoiceSeq = 0; auditSeq = 0;
        Menu = new()
        {
            NewMenu("Trà sữa truyền thống", "Trà sữa", 25000, 30000, 35000),
            NewMenu("Trà đào cam sả", "Trà", 30000, 35000, 40000),
            NewMenu("Cà phê sữa", "Cà phê", 20000, 25000, 30000),
            NewMenu("Sinh tố bơ", "Sinh tố", 35000, 40000, 45000),
        };
        Toppings = new()
        {
            new Topping { Id = ++toppingSeq, Name = "Trân châu đen", Price = 5000 },
            new Topping { Id = ++toppingSeq, Name = "Thạch dừa", Price = 5000 },
            new Topping { Id = ++toppingSeq, Name = "Pudding trứng", Price = 8000 },
            new Topping { Id = ++toppingSeq, Name = "Kem cheese", Price = 10000 },
        };
        Orders = new(); Invoices = new(); Audit = new();
        sessions.Clear();
        Settings = new ShopSettings
        {
            ShopName = "Quán MIN", Address = "12 Nguyễn Trãi, Quận 1, TP.HCM", Phone = "0909 123 456",
            BankBin = cfg["Bank:Bin"] ?? "970422", BankName = cfg["Bank:BankName"] ?? "MB Bank",
            AccountNo = cfg["Bank:AccountNo"] ?? "0123456789", AccountName = cfg["Bank:AccountName"] ?? "QUAN MIN"
        };
    }
    public void ClearSales()
    {
        Orders = new(); Invoices = new(); orderSeq = 0; invoiceSeq = 0;
    }
    MenuItem NewMenu(string name, string cat, int s, int m, int l) =>
        new() { Id = ++menuSeq, Name = name, Category = cat, Prices = new() { ["S"] = s, ["M"] = m, ["L"] = l } };

    // Dữ liệu trình diễn cho giao diện (POST /api/test/seed-demo), đi qua đúng các nghiệp vụ như người dùng thật
    public void SeedDemo()
    {
        var ql = Users[0]; var nv1 = Users[1];
        string Open(int table) { CreateOrder(nv1, new CreateOrderReq(table)); return Orders.Last().No; }
        int Add(string no, int menu, string size, int qty, string? note = null, params int[] tops)
        {
            AddLine(nv1, no, new LineReq(menu, size, qty, tops.ToList(), note));
            return FindOrder(no)!.Lines.Last().LineId;
        }
        // Hóa đơn của 6 ngày trước (dữ liệu mẫu cho biểu đồ 7 ngày)
        var rnd = new Random(2026);
        string[] sz = { "S", "M", "M", "L" }; string[] notes = { "", "", "", "Ít đá", "Giảm ngọt", "Không đường" };
        for (int dd = 6; dd >= 1; dd--)
        {
            var times = Enumerable.Range(0, 6 + rnd.Next(8)).Select(_ => DateTime.Today.AddDays(-dd).AddHours(7 + rnd.Next(15)).AddMinutes(rnd.Next(60))).OrderBy(t => t).ToList();
            foreach (var at in times)
            {
                var staff = Users[1 + rnd.Next(2)];
                var no = Open(1 + rnd.Next(10));
                for (int k = 0, cnt = 1 + rnd.Next(3); k < cnt; k++)
                {
                    var tops = rnd.Next(4) == 0 ? new[] { 1 + rnd.Next(4) } : Array.Empty<int>();
                    Add(no, 1 + rnd.Next(4), sz[rnd.Next(sz.Length)], rnd.Next(5) == 0 ? 2 : 1, notes[rnd.Next(notes.Length)], tops);
                }
                var o = FindOrder(no)!; var total = o.Total;
                var cashGiven = new[] { 50000, 100000, 200000, 500000 }.FirstOrDefault(v => v >= total);
                Pay(staff, no, rnd.Next(100) < 55 ? new PayReq("Cash", null, cashGiven == 0 ? total : cashGiven) : new PayReq("Transfer", null, null));
                var inv = Invoices.Last(); inv.PaidAt = at; inv.History[0].At = at; o.CreatedAt = at.AddMinutes(-12);
            }
        }
        // Hóa đơn đã thanh toán trong ngày
        var a = Open(2); Add(a, 3, "M", 2, "Ít đá"); Add(a, 1, "M", 1, null, 1);
        Pay(nv1, a, new PayReq("Cash", new() { 100000 }, null));
        var b = Open(5); Add(b, 2, "L", 2);
        Pay(nv1, b, new PayReq("Transfer", null, null));
        var c = Open(7); Add(c, 1, "L", 3, "Giảm ngọt", 1, 3); var cancelLine = Add(c, 1, "S", 1);
        Hold(nv1, c);
        DeleteLine(ql, c, cancelLine, "khách đổi ý");
        Pay(nv1, c, new PayReq("Cash", new() { 200000 }, null));
        Grant(ql, "nhanvien2", Perms.EditLockedOrder);
        // Bàn đang phục vụ
        var d = Open(1); Add(d, 1, "L", 2, "Giảm đá, giảm ngọt", 1, 3); Add(d, 3, "M", 1, "Ít đá"); Hold(nv1, d);
        var e = Open(4); Add(e, 2, "M", 2, null, 2); Add(e, 4, "L", 1, "Không đường");
        var f = Open(9); Add(f, 3, "L", 2); Hold(nv1, f);
        Menu.First(m => m.Id == 4).Status = "NgungBan";
    }

    // ---------- Phiên đăng nhập ----------
    public User? Authenticate(HttpContext ctx)
    {
        var h = ctx.Request.Headers.Authorization.ToString();
        if (!h.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return null;
        var token = h[7..].Trim();
        if (!sessions.TryGetValue(token, out var username)) return null;
        var u = Users.FirstOrDefault(x => x.Username == username);
        return u != null && u.Status == "Active" ? u : null;
    }
    public IResult Login(LoginReq? req)
    {
        if (string.IsNullOrWhiteSpace(req?.Username) || string.IsNullOrEmpty(req?.Password))
            return E(400, "Vui lòng nhập tên đăng nhập và mật khẩu");
        var u = Users.FirstOrDefault(x => x.Username == req.Username.Trim());
        if (u == null || u.Password != req.Password) return E(401, "Sai tên đăng nhập hoặc mật khẩu");
        if (u.Status != "Active") return E(403, "Tài khoản đã bị khóa");
        var token = Guid.NewGuid().ToString("N");
        sessions[token] = u.Username;
        return Ok(new { token, username = u.Username, fullName = u.FullName, role = u.Role, permissions = u.Permissions.OrderBy(p => p).ToList() });
    }
    public IResult Logout(HttpContext ctx)
    {
        var token = ctx.Request.Headers.Authorization.ToString()[7..].Trim();
        sessions.Remove(token);
        return Ok(new { message = "Đã đăng xuất" });
    }

    // ---------- Tài khoản ----------
    User? FindUser(string username) => Users.FirstOrDefault(x => x.Username == username);
    public IResult CreateUser(User by, UserReq? r)
    {
        if (r?.Username == null || !UsernameRx.IsMatch(r.Username)) return E(400, "Tên đăng nhập gồm 4–20 ký tự a-z, 0-9 hoặc _");
        if (r.Password == null || r.Password.Length < 6) return E(400, "Mật khẩu tối thiểu 6 ký tự");
        if (string.IsNullOrWhiteSpace(r.FullName)) return E(400, "Vui lòng nhập họ tên");
        if (r.Role != Roles.NhanVien && r.Role != Roles.QuanLy) return E(400, "Vai trò chỉ nhận NhanVien hoặc QuanLy");
        if (FindUser(r.Username) != null) return E(409, "Tên đăng nhập đã tồn tại");
        var u = new User { Username = r.Username, Password = r.Password, FullName = r.FullName.Trim(), Role = r.Role };
        Users.Add(u);
        Log(by, "TaoTaiKhoan", u.Username, $"{u.FullName} - {u.Role}");
        return Created(Dto.User(u));
    }
    public IResult UpdateUser(User by, string username, UserReq? r)
    {
        var u = FindUser(username);
        if (u == null) return E(404, "Không tìm thấy tài khoản");
        if (r == null) return E(400, "Không có dữ liệu cần sửa");
        if (r.FullName != null && string.IsNullOrWhiteSpace(r.FullName)) return E(400, "Vui lòng nhập họ tên");
        if (r.Password != null && r.Password.Length > 0 && r.Password.Length < 6) return E(400, "Mật khẩu tối thiểu 6 ký tự");
        if (r.Role != null && r.Role != Roles.NhanVien && r.Role != Roles.QuanLy) return E(400, "Vai trò chỉ nhận NhanVien hoặc QuanLy");
        if (r.Role != null && r.Role != u.Role && u.Username == by.Username) return E(400, "Không thể tự đổi vai trò của chính mình");
        var changes = new List<string>();
        if (r.FullName != null && r.FullName.Trim() != u.FullName) { u.FullName = r.FullName.Trim(); changes.Add("họ tên"); }
        if (r.Role != null && r.Role != u.Role) { u.Role = r.Role; changes.Add("vai trò " + r.Role); }
        if (!string.IsNullOrEmpty(r.Password)) { u.Password = r.Password; changes.Add("đặt lại mật khẩu"); }
        if (changes.Count > 0) Log(by, "SuaTaiKhoan", u.Username, string.Join(", ", changes));
        return Ok(Dto.User(u));
    }
    public IResult SetUserStatus(User by, string username, StatusReq? r)
    {
        var u = FindUser(username);
        if (u == null) return E(404, "Không tìm thấy tài khoản");
        if (r?.Status != "Active" && r?.Status != "Locked") return E(400, "Trạng thái chỉ nhận Active hoặc Locked");
        if (u.Username == by.Username && r.Status == "Locked") return E(400, "Không thể tự khóa tài khoản của chính mình");
        if (u.Status != r.Status)
        {
            u.Status = r.Status;
            if (u.Status == "Locked")
                foreach (var t in sessions.Where(kv => kv.Value == u.Username).Select(kv => kv.Key).ToList()) sessions.Remove(t);
            Log(by, u.Status == "Locked" ? "KhoaTaiKhoan" : "MoKhoaTaiKhoan", u.Username, u.FullName);
        }
        return Ok(Dto.User(u));
    }
    public IResult Grant(User by, string username, string? perm)
    {
        if (perm != Perms.EditLockedOrder) return E(400, "Quyền không hợp lệ, chỉ nhận EditLockedOrder");
        var u = FindUser(username);
        if (u == null) return E(404, "Không tìm thấy tài khoản");
        if (u.Permissions.Add(perm)) Log(by, "CapQuyen", u.Username, perm);
        return Ok(Dto.User(u));
    }
    public IResult Revoke(User by, string username, string perm)
    {
        if (perm != Perms.EditLockedOrder) return E(400, "Quyền không hợp lệ, chỉ nhận EditLockedOrder");
        var u = FindUser(username);
        if (u == null) return E(404, "Không tìm thấy tài khoản");
        if (u.Permissions.Remove(perm)) Log(by, "ThuHoiQuyen", u.Username, perm);
        return Ok(Dto.User(u));
    }

    // ---------- Bàn ----------
    public string TableName(int id) => Tables.FirstOrDefault(t => t.Id == id)?.Name ?? $"Bàn {id}";
    Order? ActiveOrderOf(int tableId) => Orders.FirstOrDefault(o => o.TableId == tableId && o.IsActive);
    public IEnumerable<object> TableList() => Tables.Select(t =>
    {
        var o = ActiveOrderOf(t.Id);
        return (object)new
        {
            id = t.Id, name = t.Name, status = o == null ? "Trong" : "CoKhach",
            orderNo = o?.No, orderStatus = o?.Status, itemCount = o?.Lines.Sum(l => l.Quantity) ?? 0,
            total = o?.Total ?? 0, createdBy = o?.CreatedBy, createdAt = o?.CreatedAt
        };
    });
    public IResult AddTable(TableReq? r)
    {
        var id = Tables.Count == 0 ? 1 : Tables.Max(t => t.Id) + 1;
        var name = string.IsNullOrWhiteSpace(r?.Name) ? "Bàn " + id : r.Name.Trim();
        if (Tables.Any(t => string.Equals(t.Name, name, StringComparison.OrdinalIgnoreCase))) return E(409, "Tên bàn đã tồn tại");
        var t = new TableInfo { Id = id, Name = name };
        Tables.Add(t);
        return Created(new { id = t.Id, name = t.Name });
    }
    public IResult RenameTable(int id, TableReq? r)
    {
        var t = Tables.FirstOrDefault(x => x.Id == id);
        if (t == null) return E(404, "Bàn không tồn tại");
        if (string.IsNullOrWhiteSpace(r?.Name)) return E(400, "Vui lòng nhập tên bàn");
        if (Tables.Any(x => x.Id != id && string.Equals(x.Name, r.Name.Trim(), StringComparison.OrdinalIgnoreCase))) return E(409, "Tên bàn đã tồn tại");
        t.Name = r.Name.Trim();
        return Ok(new { id = t.Id, name = t.Name });
    }
    public IResult DeleteTable(int id)
    {
        var t = Tables.FirstOrDefault(x => x.Id == id);
        if (t == null) return E(404, "Bàn không tồn tại");
        if (ActiveOrderOf(id) != null) return E(409, "Bàn đang có order, không thể xóa");
        Tables.Remove(t);
        return Ok(new { message = "Đã xóa " + t.Name });
    }
    public IResult UpdateSettings(ShopSettings? r)
    {
        if (r == null) return E(400, "Không có dữ liệu");
        var acc = (r.AccountNo ?? "").Replace(" ", "");
        if (!Regex.IsMatch(acc, @"^\d{6,19}$")) return E(400, "Số tài khoản chỉ gồm 6–19 chữ số");
        if (!Regex.IsMatch(r.BankBin ?? "", @"^\d{6}$")) return E(400, "Mã ngân hàng (BIN) gồm 6 chữ số");
        if (string.IsNullOrWhiteSpace(r.AccountName)) return E(400, "Vui lòng nhập tên chủ tài khoản");
        Settings = new ShopSettings
        {
            ShopName = string.IsNullOrWhiteSpace(r.ShopName) ? "Quán MIN" : r.ShopName.Trim(), Address = (r.Address ?? "").Trim(), Phone = (r.Phone ?? "").Trim(),
            BankBin = r.BankBin!, BankName = string.IsNullOrWhiteSpace(r.BankName) ? "Ngân hàng" : r.BankName.Trim(), AccountNo = acc, AccountName = r.AccountName.Trim().ToUpperInvariant()
        };
        return Ok(Settings);
    }

    // ---------- Thực đơn ----------
    static string? CheckPrices(Dictionary<string, int>? p)
    {
        if (p == null || !Sizes.All(p.ContainsKey) || p.Count != 3) return "Món phải có đủ giá 3 size S, M, L";
        if (p.Values.Any(v => v <= 0)) return "Giá phải lớn hơn 0";
        if (!(p["S"] <= p["M"] && p["M"] <= p["L"])) return "Giá phải tăng dần theo size: S ≤ M ≤ L";
        return null;
    }
    public IResult CreateMenu(MenuReq? r)
    {
        if (string.IsNullOrWhiteSpace(r?.Name)) return E(400, "Vui lòng nhập tên món");
        var err = CheckPrices(r.Prices); if (err != null) return E(400, err);
        if (r.Status != null && r.Status != "DangBan" && r.Status != "NgungBan") return E(400, "Trạng thái chỉ nhận DangBan hoặc NgungBan");
        if (Menu.Any(m => string.Equals(m.Name, r.Name.Trim(), StringComparison.OrdinalIgnoreCase))) return E(409, "Tên món đã tồn tại");
        var m = new MenuItem
        {
            Id = ++menuSeq, Name = r.Name.Trim(), Category = string.IsNullOrWhiteSpace(r.Category) ? "Khác" : r.Category.Trim(),
            Prices = new() { ["S"] = r.Prices!["S"], ["M"] = r.Prices["M"], ["L"] = r.Prices["L"] }, Status = r.Status ?? "DangBan"
        };
        Menu.Add(m);
        return Created(Dto.Menu(m));
    }
    public IResult UpdateMenu(int id, MenuReq? r)
    {
        var m = Menu.FirstOrDefault(x => x.Id == id);
        if (m == null) return E(404, "Không tìm thấy món");
        if (r == null || (r.Name == null && r.Category == null && r.Prices == null && r.Status == null)) return E(400, "Không có dữ liệu cần sửa");
        if (r.Status != null && r.Status != "DangBan" && r.Status != "NgungBan") return E(400, "Trạng thái chỉ nhận DangBan hoặc NgungBan");
        if (r.Prices != null) { var err = CheckPrices(r.Prices); if (err != null) return E(400, err); }
        if (r.Name != null)
        {
            if (string.IsNullOrWhiteSpace(r.Name)) return E(400, "Tên món không được để trống");
            if (Menu.Any(x => x.Id != id && string.Equals(x.Name, r.Name.Trim(), StringComparison.OrdinalIgnoreCase))) return E(409, "Tên món đã tồn tại");
        }
        if (r.Name != null) m.Name = r.Name.Trim();
        if (!string.IsNullOrWhiteSpace(r.Category)) m.Category = r.Category.Trim();
        if (r.Prices != null) m.Prices = new() { ["S"] = r.Prices["S"], ["M"] = r.Prices["M"], ["L"] = r.Prices["L"] };
        if (r.Status != null) m.Status = r.Status;
        return Ok(Dto.Menu(m));
    }
    public IResult DeleteMenu(int id)
    {
        var m = Menu.FirstOrDefault(x => x.Id == id);
        if (m == null) return E(404, "Không tìm thấy món");
        Menu.Remove(m);
        return Ok(new { message = "Đã xóa món " + m.Name });
    }
    public IResult UpdateTopping(int id, ToppingReq? r)
    {
        var t = Toppings.FirstOrDefault(x => x.Id == id);
        if (t == null) return E(404, "Không tìm thấy topping");
        if (r == null || (r.Name == null && r.Price == null && r.Active == null)) return E(400, "Không có dữ liệu cần sửa");
        if (r.Name != null && string.IsNullOrWhiteSpace(r.Name)) return E(400, "Tên topping không được để trống");
        if (r.Price != null && r.Price <= 0) return E(400, "Giá topping phải lớn hơn 0");
        if (r.Name != null && Toppings.Any(x => x.Id != id && string.Equals(x.Name, r.Name.Trim(), StringComparison.OrdinalIgnoreCase))) return E(409, "Tên topping đã tồn tại");
        if (r.Name != null) t.Name = r.Name.Trim();
        if (r.Price != null) t.Price = r.Price.Value;
        if (r.Active != null) t.Active = r.Active.Value;
        return Ok(Dto.Topping(t));
    }
    public IResult DeleteTopping(int id)
    {
        var t = Toppings.FirstOrDefault(x => x.Id == id);
        if (t == null) return E(404, "Không tìm thấy topping");
        Toppings.Remove(t);
        return Ok(new { message = "Đã xóa topping " + t.Name });
    }
    public IResult CreateTopping(ToppingReq? r)
    {
        if (string.IsNullOrWhiteSpace(r?.Name)) return E(400, "Vui lòng nhập tên topping");
        if (r.Price == null || r.Price <= 0) return E(400, "Giá topping phải lớn hơn 0");
        if (Toppings.Any(t => string.Equals(t.Name, r.Name.Trim(), StringComparison.OrdinalIgnoreCase))) return E(409, "Tên topping đã tồn tại");
        var t = new Topping { Id = ++toppingSeq, Name = r.Name.Trim(), Price = r.Price.Value };
        Toppings.Add(t);
        return Created(Dto.Topping(t));
    }

    // ---------- Order ----------
    public Order? FindOrder(string no) => Orders.FirstOrDefault(o => string.Equals(o.No, no, StringComparison.OrdinalIgnoreCase));
    IResult OrderResult(Order o) => Ok(Dto.Order(o, this));
    static IResult NotActive(Order o) => E(409, o.Status switch
    {
        "Paid" => "Order đã thanh toán",
        "Cancelled" => "Order đã bị hủy",
        "Merged" => "Order đã được gộp vào order khác",
        _ => "Order không còn phục vụ"
    });

    public IResult CreateOrder(User u, CreateOrderReq? r)
    {
        if (r?.TableId == null) return E(400, "Vui lòng chọn bàn");
        if (Tables.All(t => t.Id != r.TableId)) return E(404, "Bàn không tồn tại");
        if (ActiveOrderOf(r.TableId.Value) != null) return E(409, "Bàn đang có order chưa thanh toán");
        var o = new Order { No = "OD" + (++orderSeq).ToString("D4"), TableId = r.TableId.Value, CreatedBy = u.Username, CreatedAt = DateTime.Now };
        Orders.Add(o);
        return Results.Json(Dto.Order(o, this), statusCode: 201);
    }

    IResult? BuildLine(LineReq? r, out OrderLine line)
    {
        line = new OrderLine();
        if (r?.MenuItemId == null) return E(400, "Vui lòng chọn món");
        if (r.Size == null || !Sizes.Contains(r.Size)) return E(400, "Size chỉ nhận S, M hoặc L");
        if (r.Quantity == null || r.Quantity < 1 || r.Quantity > 100) return E(400, "Số lượng phải từ 1 đến 100");
        var m = Menu.FirstOrDefault(x => x.Id == r.MenuItemId);
        if (m == null) return E(404, "Món không có trong thực đơn");
        if (m.Status != "DangBan") return E(409, "Món đang tạm ngừng bán");
        var tops = new List<LineTopping>();
        foreach (var id in r.ToppingIds ?? new())
        {
            var t = Toppings.FirstOrDefault(x => x.Id == id);
            if (t == null) return E(400, $"Topping {id} không tồn tại");
            if (!t.Active) return E(400, $"Topping {t.Name} đang ngừng bán");
            tops.Add(new LineTopping { Id = t.Id, Name = t.Name, Price = t.Price });
        }
        var note = r.Note ?? "";
        if (note.Length > 200) return E(400, "Ghi chú tối đa 200 ký tự");
        line = new OrderLine { MenuItemId = m.Id, Name = m.Name, Size = r.Size, BasePrice = m.Prices[r.Size], Toppings = tops, Quantity = r.Quantity.Value, Note = note };
        return null;
    }
    static string Describe(OrderLine l) => $"{l.Name} {l.Size} x{l.Quantity}";

    public IResult AddLine(User u, string no, LineReq? r)
    {
        var o = FindOrder(no);
        if (o == null) return E(404, "Không tìm thấy order");
        if (!o.IsActive) return NotActive(o);
        var err = BuildLine(r, out var line); if (err != null) return err;
        line.LineId = o.NextLineId++;
        o.Lines.Add(line);
        return Created(Dto.Line(line));
    }
    public IResult UpdateLine(User u, string no, int lineId, LineReq? r)
    {
        var o = FindOrder(no);
        if (o == null) return E(404, "Không tìm thấy order");
        if (!o.IsActive) return NotActive(o);
        var old = o.Lines.FirstOrDefault(l => l.LineId == lineId);
        if (old == null) return E(404, "Không tìm thấy dòng món");
        if (old.Locked && !u.CanEditLocked) return E(403, "Món đã khóa, cần tài khoản Quản lý hoặc nhân viên được cấp quyền");
        var err = BuildLine(r, out var line); if (err != null) return err;
        var before = Describe(old);
        line.LineId = old.LineId; line.Locked = old.Locked;
        o.Lines[o.Lines.IndexOf(old)] = line;
        if (old.Locked) Log(u, "SuaMonDaKhoa", $"{o.No}/{lineId}", $"{before} → {Describe(line)}");
        return Ok(Dto.Line(line));
    }
    public IResult DeleteLine(User u, string no, int lineId, string? reason)
    {
        var o = FindOrder(no);
        if (o == null) return E(404, "Không tìm thấy order");
        if (!o.IsActive) return NotActive(o);
        var l = o.Lines.FirstOrDefault(x => x.LineId == lineId);
        if (l == null) return E(404, "Không tìm thấy dòng món");
        if (l.Locked && !u.CanEditLocked) return E(403, "Món đã khóa, cần tài khoản Quản lý hoặc nhân viên được cấp quyền");
        o.Lines.Remove(l);
        if (l.Locked) Log(u, "HuyMonDaKhoa", $"{o.No}/{lineId}", Describe(l) + (string.IsNullOrWhiteSpace(reason) ? "" : " - " + reason.Trim()));
        return OrderResult(o);
    }
    public IResult Hold(User u, string no)
    {
        var o = FindOrder(no);
        if (o == null) return E(404, "Không tìm thấy order");
        if (!o.IsActive) return NotActive(o);
        if (o.Lines.Count == 0) return E(400, "Order chưa có món, không thể cất hóa đơn");
        o.Status = "Held"; o.HeldAt = DateTime.Now;
        foreach (var l in o.Lines) l.Locked = true;
        return OrderResult(o);
    }
    public IResult CancelOrder(User u, string no, string? reason)
    {
        var o = FindOrder(no);
        if (o == null) return E(404, "Không tìm thấy order");
        if (!o.IsActive) return NotActive(o);
        if ((o.Status == "Held" || o.Lines.Any(l => l.Locked)) && !u.CanEditLocked)
            return E(403, "Order đã cất hóa đơn, cần tài khoản Quản lý hoặc nhân viên được cấp quyền");
        if (string.IsNullOrWhiteSpace(reason)) return E(400, "Vui lòng nhập lý do hủy order");
        o.Status = "Cancelled"; o.CancelReason = reason.Trim(); o.CancelledBy = u.Username;
        Log(u, "HuyOrder", o.No, o.CancelReason);
        return OrderResult(o);
    }
    public IResult Move(User u, string no, int? toTableId)
    {
        var o = FindOrder(no);
        if (o == null) return E(404, "Không tìm thấy order");
        if (toTableId == null) return E(400, "Vui lòng chọn bàn đích");
        if (!o.IsActive) return NotActive(o);
        if (toTableId == o.TableId) return E(400, "Bàn đích trùng bàn hiện tại");
        if (Tables.All(t => t.Id != toTableId)) return E(404, "Bàn đích không tồn tại");
        if (ActiveOrderOf(toTableId.Value) != null) return E(409, "Bàn đích đang có khách");
        o.TableId = toTableId.Value;
        return OrderResult(o);
    }
    public IResult Merge(User u, string no, string? fromNo)
    {
        var o = FindOrder(no);
        if (o == null) return E(404, "Không tìm thấy order");
        if (string.IsNullOrWhiteSpace(fromNo)) return E(400, "Vui lòng nhập số order cần gộp");
        if (string.Equals(fromNo.Trim(), o.No, StringComparison.OrdinalIgnoreCase)) return E(400, "Không thể gộp order với chính nó");
        var from = FindOrder(fromNo.Trim());
        if (from == null) return E(404, "Không tìm thấy order cần gộp");
        if (!o.IsActive) return NotActive(o);
        if (!from.IsActive) return NotActive(from);
        foreach (var l in from.Lines) { l.LineId = o.NextLineId++; o.Lines.Add(l); }
        from.Lines.Clear(); from.Status = "Merged"; from.MergedInto = o.No;
        return OrderResult(o);
    }
    public IResult Provisional(string no)
    {
        var o = FindOrder(no);
        if (o == null) return E(404, "Không tìm thấy order");
        if (!o.IsActive) return NotActive(o);
        if (o.Lines.Count == 0) return E(400, "Order chưa có món");
        return Ok(new
        {
            orderNo = o.No, tableId = o.TableId, tableName = TableName(o.TableId), status = o.Status,
            lines = o.Lines.Select(Dto.Line), total = o.Total, qr = Qr(o.Total),
            note = "Phiếu tạm tính chưa phải hóa đơn, order vẫn giữ nguyên trạng thái."
        });
    }

    // ---------- Thanh toán ----------
    public IResult Pay(User u, string no, PayReq? r)
    {
        var o = FindOrder(no);
        if (o == null) return E(404, "Không tìm thấy order");
        if (!o.IsActive) return NotActive(o);
        if (r?.Method != "Cash" && r?.Method != "Transfer") return E(400, "Phương thức thanh toán chỉ nhận Cash hoặc Transfer");
        if (o.Lines.Count == 0) return E(400, "Order chưa có món, không thể thanh toán");
        var total = o.Total;
        int? received = null; var denoms = new List<int>();
        if (r.Method == "Cash")
        {
            if (r.Denominations is { Count: > 0 })
            {
                if (r.Denominations.Any(d => !ValidDenominations.Contains(d))) return E(400, "Mệnh giá tiền không hợp lệ");
                denoms = r.Denominations.ToList(); received = denoms.Sum();
            }
            else if (r.CashReceived != null) received = r.CashReceived;
            else return E(400, "Vui lòng nhập tiền khách đưa");
            if (received < total) return E(400, "Tiền khách đưa không đủ");
        }
        foreach (var l in o.Lines) l.Locked = true;
        var inv = new Invoice
        {
            No = "HD" + (++invoiceSeq).ToString("D4"), OrderNo = o.No, TableId = o.TableId, TableName = TableName(o.TableId),
            PaidAt = DateTime.Now, Cashier = u.Username, Method = r.Method, Lines = o.Lines.Select(l => l.Clone()).ToList(),
            CashReceived = received, Denominations = denoms, Change = r.Method == "Cash" ? received!.Value - total : 0,
            Status = "Paid", PrintCount = 1
        };
        inv.History.Add(new HistoryEntry { At = inv.PaidAt, By = u.Username, Action = "Thanh toán", Detail = $"{total:N0} đ · {(r.Method == "Cash" ? "tiền mặt" : "chuyển khoản")}".Replace(",", ".") });
        Invoices.Add(inv);
        o.Status = "Paid"; o.InvoiceNo = inv.No;
        return Created(Dto.Invoice(inv, this));
    }

    // ---------- Hóa đơn ----------
    public Invoice? FindInvoice(string no) => Invoices.FirstOrDefault(i => string.Equals(i.No, no, StringComparison.OrdinalIgnoreCase));
    public IResult ListInvoices(string? orderNo, string? date)
    {
        IEnumerable<Invoice> list = Invoices;
        if (!string.IsNullOrWhiteSpace(orderNo))
        {
            list = list.Where(i => string.Equals(i.OrderNo, orderNo.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
            if (!list.Any()) return E(404, "Không tìm thấy hóa đơn của order này");
        }
        if (!string.IsNullOrWhiteSpace(date))
        {
            if (!TryDate(date, out var d)) return E(400, "Ngày phải có dạng yyyy-MM-dd");
            list = list.Where(i => i.PaidAt.Date == d);
        }
        return Ok(list.OrderByDescending(i => i.PaidAt).Select(i => Dto.Invoice(i, this)));
    }
    public IResult Print(User u, string no)
    {
        var inv = FindInvoice(no);
        if (inv == null) return E(404, "Không tìm thấy hóa đơn");
        if (inv.Status == "Cancelled") return E(409, "Hóa đơn đã hủy, không thể in");
        inv.PrintCount++;
        inv.History.Add(new HistoryEntry { At = DateTime.Now, By = u.Username, Action = "In lại", Detail = $"Lần in thứ {inv.PrintCount}" });
        return Ok(new { invoiceNo = inv.No, orderNo = inv.OrderNo, printCount = inv.PrintCount, content = ReceiptText(inv) });
    }
    string ReceiptText(Invoice i)
    {
        var vi = CultureInfo.GetCultureInfo("vi-VN");
        string M(int v) => v.ToString("N0", vi) + " đ";
        var sb = new StringBuilder();
        sb.AppendLine("QUÁN MIN - HÓA ĐƠN THANH TOÁN");
        sb.AppendLine($"Số hóa đơn: {i.No}");
        sb.AppendLine($"Số order: {i.OrderNo}");
        sb.AppendLine($"Thời gian: {i.PaidAt:HH:mm:ss dd/MM/yyyy}");
        sb.AppendLine($"Bàn: {i.TableName}");
        sb.AppendLine("--------------------------------");
        foreach (var l in i.Lines)
        {
            sb.AppendLine($"{l.Name} ({l.Size}) x{l.Quantity}  {M(l.LineTotal)}");
            if (l.Toppings.Count > 0) sb.AppendLine("  + " + string.Join(", ", l.Toppings.Select(t => t.Name)));
            if (!string.IsNullOrEmpty(l.Note)) sb.AppendLine("  Ghi chú: " + l.Note);
        }
        sb.AppendLine("--------------------------------");
        sb.AppendLine($"TỔNG TIỀN: {M(i.Total)}");
        sb.AppendLine($"Thanh toán: {(i.Method == "Cash" ? "Tiền mặt" : "Chuyển khoản")}");
        if (i.Method == "Cash") { sb.AppendLine($"Khách đưa: {M(i.CashReceived ?? 0)}"); sb.AppendLine($"Tiền thừa: {M(i.Change)}"); }
        sb.AppendLine($"Mã QR: {Qr(i.Total).qrData}");
        sb.AppendLine($"Lần in: {i.PrintCount}");
        return sb.ToString();
    }
    public IResult EditInvoice(User u, string no, InvoiceEditReq? r)
    {
        var inv = FindInvoice(no);
        if (inv == null) return E(404, "Không tìm thấy hóa đơn");
        if (inv.Status == "Cancelled") return E(409, "Hóa đơn đã hủy, không thể sửa");
        var lines = r?.Lines ?? new();
        var removes = r?.RemoveLineIds ?? new();
        var method = r?.Method;
        if (lines.Count == 0 && removes.Count == 0 && method == null) return E(400, "Vui lòng gửi danh sách dòng cần sửa");
        if (method != null && method != "Cash" && method != "Transfer") return E(400, "Phương thức thanh toán chỉ nhận Cash hoặc Transfer");
        foreach (var e in lines)
        {
            if (e.LineId == null) return E(400, "Thiếu lineId");
            if (inv.Lines.All(l => l.LineId != e.LineId)) return E(404, $"Dòng {e.LineId} không có trong hóa đơn");
            if (e.Quantity == null || e.Quantity < 1 || e.Quantity > 100) return E(400, "Số lượng phải từ 1 đến 100");
        }
        foreach (var id in removes) if (inv.Lines.All(l => l.LineId != id)) return E(404, $"Dòng {id} không có trong hóa đơn");
        if (inv.Lines.All(l => removes.Contains(l.LineId))) return E(400, "Không thể bỏ hết món, hãy dùng chức năng hủy hóa đơn");
        var old = inv.Total; var oldMethod = inv.Method;
        foreach (var e in lines) inv.Lines.First(l => l.LineId == e.LineId).Quantity = e.Quantity!.Value;
        inv.Lines.RemoveAll(l => removes.Contains(l.LineId));
        if (method != null) inv.Method = method;
        if (inv.Method == "Cash")
        {
            if ((inv.CashReceived ?? 0) < inv.Total) { inv.CashReceived = inv.Total; inv.Denominations = new(); }
            inv.Change = inv.CashReceived!.Value - inv.Total;
        }
        else { inv.CashReceived = null; inv.Denominations = new(); inv.Change = 0; }
        inv.EditedBy = u.Username; inv.EditedAt = DateTime.Now;
        var detail = $"Tổng {old:N0} → {inv.Total:N0}".Replace(",", ".") + (oldMethod != inv.Method ? $", đổi sang {(inv.Method == "Cash" ? "tiền mặt" : "chuyển khoản")}" : "") + (string.IsNullOrWhiteSpace(r?.Reason) ? "" : ". " + r.Reason.Trim());
        inv.History.Add(new HistoryEntry { At = inv.EditedAt.Value, By = u.Username, Action = "Sửa hóa đơn", Detail = detail });
        Log(u, "SuaHoaDon", inv.No, detail);
        return Ok(Dto.Invoice(inv, this));
    }
    public IResult CancelInvoice(User u, string no, string? reason)
    {
        var inv = FindInvoice(no);
        if (inv == null) return E(404, "Không tìm thấy hóa đơn");
        if (inv.Status == "Cancelled") return E(409, "Hóa đơn đã bị hủy trước đó");
        if (string.IsNullOrWhiteSpace(reason)) return E(400, "Vui lòng nhập lý do hủy hóa đơn");
        inv.Status = "Cancelled"; inv.CancelReason = reason.Trim(); inv.CancelledBy = u.Username; inv.CancelledAt = DateTime.Now;
        inv.History.Add(new HistoryEntry { At = inv.CancelledAt.Value, By = u.Username, Action = "Hủy hóa đơn", Detail = inv.CancelReason });
        Log(u, "HuyHoaDon", inv.No, inv.CancelReason);
        return Ok(Dto.Invoice(inv, this));
    }

    // ---------- Doanh thu và báo cáo ----------
    static bool TryDate(string? s, out DateTime d)
    {
        d = DateTime.Today;
        if (string.IsNullOrWhiteSpace(s)) return true;
        return Regex.IsMatch(s, @"^\d{4}-\d{2}-\d{2}$") && DateTime.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out d);
    }
    public IResult Revenue(string? date)
    {
        if (!TryDate(date, out var d)) return E(400, "Ngày phải có dạng yyyy-MM-dd");
        var day = Invoices.Where(i => i.PaidAt.Date == d).ToList();
        var paid = day.Where(i => i.Status == "Paid").ToList();
        var cancelled = day.Where(i => i.Status == "Cancelled").ToList();
        return Ok(new
        {
            date = d.ToString("yyyy-MM-dd"), invoiceCount = paid.Count, total = paid.Sum(i => i.Total),
            cash = paid.Where(i => i.Method == "Cash").Sum(i => i.Total), transfer = paid.Where(i => i.Method == "Transfer").Sum(i => i.Total),
            cancelledCount = cancelled.Count, cancelledTotal = cancelled.Sum(i => i.Total), editedCount = day.Count(i => i.EditedBy != null),
            invoices = day.OrderByDescending(i => i.PaidAt).Select(i => new { invoiceNo = i.No, orderNo = i.OrderNo, tableName = i.TableName, paidAt = i.PaidAt, method = i.Method, total = i.Total, status = i.Status, edited = i.EditedBy != null })
        });
    }
    public IResult TopItems(string? date)
    {
        if (!TryDate(date, out var d)) return E(400, "Ngày phải có dạng yyyy-MM-dd");
        var lines = Invoices.Where(i => i.PaidAt.Date == d && i.Status == "Paid").SelectMany(i => i.Lines);
        var items = lines.GroupBy(l => l.MenuItemId)
            .Select(g => new { menuItemId = g.Key, name = g.First().Name, quantity = g.Sum(l => l.Quantity), revenue = g.Sum(l => l.LineTotal) })
            .OrderByDescending(x => x.quantity).ThenByDescending(x => x.revenue).ToList();
        return Ok(new { date = d.ToString("yyyy-MM-dd"), items, totalRevenue = items.Sum(x => x.revenue) });
    }

    // ---------- QR VietQR ----------
    public record QrInfo(string bankBin, string bankName, string bankAccount, string accountName, int amount, string content, string qrData, string imageUrl);
    public QrInfo Qr(int amount)
    {
        var bin = Settings.BankBin; var acc = Settings.AccountNo;
        var name = Settings.AccountName; var bank = Settings.BankName;
        static string Tlv(string id, string v) => id + v.Length.ToString("D2") + v;
        var merchant = Tlv("00", "A000000727") + Tlv("01", Tlv("00", bin) + Tlv("01", acc)) + Tlv("02", "QRIBFTTA");
        var p = Tlv("00", "01") + Tlv("01", "12") + Tlv("38", merchant) + Tlv("53", "704") + Tlv("54", amount.ToString())
              + Tlv("58", "VN") + Tlv("62", Tlv("08", QrContent)) + "6304";
        p += Crc16(p);
        var url = $"https://img.vietqr.io/image/{bin}-{acc}-compact2.png?amount={amount}&addInfo={Uri.EscapeDataString(QrContent)}&accountName={Uri.EscapeDataString(name)}";
        return new QrInfo(bin, bank, acc, name, amount, QrContent, p, url);
    }
    static string Crc16(string s)
    {
        int c = 0xFFFF;
        foreach (var ch in Encoding.ASCII.GetBytes(s))
        {
            c ^= ch << 8;
            for (int i = 0; i < 8; i++) c = (c & 0x8000) != 0 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF;
        }
        return c.ToString("X4");
    }

    // ---------- Nhật ký ----------
    void Log(User u, string action, string target, string detail) =>
        Audit.Add(new AuditEntry { Id = ++auditSeq, Time = DateTime.Now, User = u.Username, Action = action, Target = target, Detail = detail });
}
