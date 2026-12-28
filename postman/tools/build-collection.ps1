# Sinh QuanMIN_ORDER_API.postman_collection.json và QuanMIN-Local.postman_environment.json từ cases.txt
# Chạy: powershell -ExecutionPolicy Bypass -File postman\tools\build-collection.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$outDir = Split-Path -Parent $here
$lines = [IO.File]::ReadAllLines((Join-Path $here 'cases.txt'), [Text.Encoding]::UTF8)

function Esc([string]$s) { return $s.Replace('\', '\\').Replace("'", "\'") }

$folders = New-Object System.Collections.ArrayList
$folder = $null; $req = $null
function Close-Request {
    if ($script:req -ne $null) { [void]$script:folder.item.Add($script:req.Build()) }
    $script:req = $null
}

class Req {
    [string]$Name; [string]$Method; [string]$Path; [string]$Auth; [string]$Body; [string]$Pre
    [System.Collections.ArrayList]$Tests = (New-Object System.Collections.ArrayList)
    [System.Collections.ArrayList]$Sets = (New-Object System.Collections.ArrayList)
    [object] Build() {
        $exec = New-Object System.Collections.ArrayList
        [void]$exec.Add("const j = (() => { try { return pm.response.json(); } catch (e) { return {}; } })();")
        foreach ($t in $this.Tests) { [void]$exec.Add("pm.test('" + $t[0] + "', function () { " + $t[1] + "; });") }
        foreach ($s in $this.Sets) { [void]$exec.Add("pm.environment.set('" + $s[0] + "', " + $s[1] + ");") }
        $events = New-Object System.Collections.ArrayList
        if ($this.Pre) { [void]$events.Add([ordered]@{ listen = 'prerequest'; script = [ordered]@{ type = 'text/javascript'; exec = @($this.Pre) } }) }
        [void]$events.Add([ordered]@{ listen = 'test'; script = [ordered]@{ type = 'text/javascript'; exec = @($exec) } })
        $headers = New-Object System.Collections.ArrayList
        if ($this.Auth -like 'raw:*') { [void]$headers.Add([ordered]@{ key = 'Authorization'; value = $this.Auth.Substring(4) }) }
        elseif ($this.Auth -eq 'fake') { [void]$headers.Add([ordered]@{ key = 'Authorization'; value = 'Bearer token-gia-123456' }) }
        elseif ($this.Auth) { [void]$headers.Add([ordered]@{ key = 'Authorization'; value = 'Bearer {{' + $this.Auth + '}}' }) }
        $request = [ordered]@{ method = $this.Method; header = @($headers); url = '{{baseUrl}}' + $this.Path }
        if (-not [string]::IsNullOrEmpty($this.Body)) {
            [void]$headers.Add([ordered]@{ key = 'Content-Type'; value = 'application/json' })
            $request.header = @($headers)
            $request.body = [ordered]@{ mode = 'raw'; raw = $this.Body; options = [ordered]@{ raw = [ordered]@{ language = 'json' } } }
        }
        return [ordered]@{ name = $this.Name; event = @($events); request = $request }
    }
}

foreach ($raw in $lines) {
    $l = $raw.Trim()
    if ($l -eq '') { continue }
    if ($l.StartsWith('## ')) { Close-Request; $req = [Req]::new(); $req.Name = $l.Substring(3).Trim(); $req.Body = $null; continue }
    if ($l.StartsWith('# ')) { Close-Request; $folder = [ordered]@{ name = $l.Substring(2).Trim(); item = (New-Object System.Collections.ArrayList) }; [void]$folders.Add($folder); continue }
    if ($l.StartsWith('> ')) { $p = $l.Substring(2).Split(' ', 2); $req.Method = $p[0]; $req.Path = $p[1]; continue }
    $i = $l.IndexOf(':'); $key = $l.Substring(0, $i); $val = $l.Substring($i + 1).Trim()
    switch ($key) {
        'auth' { $req.Auth = $val }
        'body' { $req.Body = $val }
        'pre' { $req.Pre = $val }
        'st' { [void]$req.Tests.Add(@("Status $val", "pm.response.to.have.status($val)")) }
        't' { $k = $val.IndexOf(' | '); [void]$req.Tests.Add(@((Esc $val.Substring(0, $k).Trim()), $val.Substring($k + 3).Trim())) }
        'set' { $k = $val.IndexOf(' | '); [void]$req.Sets.Add(@($val.Substring(0, $k).Trim(), $val.Substring($k + 3).Trim())) }
        default { throw "Dòng không hợp lệ: $raw" }
    }
}
Close-Request

$collection = [ordered]@{
    info = [ordered]@{
        _postman_id = '5d0c6a52-3f3e-4c2b-9b1e-7a3c1f0e9a01'
        name = 'QuanMIN ORDER API'
        description = 'Bộ kiểm thử API hệ thống ORDER Quán MIN: 280 ca kiểm thử + 38 request chuẩn bị dữ liệu (SETUP_xx). Chạy tuần tự từ đầu; SETUP_00 khởi tạo lại dữ liệu mẫu.'
        schema = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
    }
    event = @([ordered]@{ listen = 'test'; script = [ordered]@{ type = 'text/javascript'; exec = @(
        "pm.test('Thời gian phản hồi < 1000 ms', () => pm.expect(pm.response.responseTime).to.be.below(1000));",
        "pm.test('Content-Type là application/json', () => pm.expect(pm.response.headers.get('Content-Type')).to.include('application/json'));"
    ) } })
    item = @($folders)
}

$vars = 'baseUrl','tokenQL','tokenNV','tokenNV2','tokenNV3','orderNo','orderNo2','orderNo3','orderNo4','orderNo5','orderNo6','orderNo7','orderNo10','lineId','lineId2','lineId3','lineIdB2','lineE2','longNote','invoiceNo','invoiceNo2','invoiceTotal','revenueBefore','revenueBefore2','orderNoB1','orderPaid','invoiceNoB1','orderNoB3','invoiceNoB2','orderNoB4','orderNoB6','orderNoB7','note200','tableNew','tableDel','orderCx','orderTp','orderMn','invoiceMn','tokenQL2'
$env = [ordered]@{
    id = '0b6f3c4e-8f2a-4d7e-a1c9-2e5b7d9f1a22'
    name = 'QuanMIN-Local'
    values = @($vars | ForEach-Object { [ordered]@{ key = $_; value = $(if ($_ -eq 'baseUrl') { 'http://localhost:5080' } else { '' }); type = 'default'; enabled = $true } })
    _postman_variable_scope = 'environment'
}

$utf8 = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText((Join-Path $outDir 'QuanMIN_ORDER_API.postman_collection.json'), ($collection | ConvertTo-Json -Depth 30), $utf8)
[IO.File]::WriteAllText((Join-Path $outDir 'QuanMIN-Local.postman_environment.json'), ($env | ConvertTo-Json -Depth 10), $utf8)

$all = $folders | ForEach-Object { $_.item }
$cases = @($all | Where-Object { $_.name -notlike 'SETUP_*' }).Count
$setup = @($all | Where-Object { $_.name -like 'SETUP_*' }).Count
Write-Host "Đã sinh collection: $($folders.Count) thư mục, $cases ca kiểm thử, $setup request chuẩn bị"
