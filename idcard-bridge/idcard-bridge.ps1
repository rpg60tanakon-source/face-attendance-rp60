# Thai ID card bridge for face-attendance-rp60
# Reads Thai national ID card via PC/SC (winscard.dll) and serves it to the web app on localhost.
# Only prefix / first name / last name / photo are returned. Citizen ID, birth date and address are never read.
# Only the web app origins below may call it.

$Port = 47811
$Version = '1.0'
$AllowedOrigins = @(
  'https://resplendent-nougat-bf0375.netlify.app',
  'http://localhost:3456',
  'http://127.0.0.1:3456'
)

$src = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class ThaiIdCard {
  [StructLayout(LayoutKind.Sequential)] public struct IO_REQ { public uint proto; public uint len; }
  [DllImport("winscard.dll")] static extern int SCardEstablishContext(uint scope, IntPtr r1, IntPtr r2, out IntPtr ctx);
  [DllImport("winscard.dll")] static extern int SCardReleaseContext(IntPtr ctx);
  [DllImport("winscard.dll", CharSet = CharSet.Unicode, EntryPoint = "SCardListReadersW")]
  static extern int SCardListReaders(IntPtr ctx, string groups, char[] readers, ref int len);
  [DllImport("winscard.dll", CharSet = CharSet.Unicode, EntryPoint = "SCardConnectW")]
  static extern int SCardConnect(IntPtr ctx, string reader, uint share, uint proto, out IntPtr card, out uint active);
  [DllImport("winscard.dll")] static extern int SCardDisconnect(IntPtr card, uint disp);
  [DllImport("winscard.dll")]
  static extern int SCardTransmit(IntPtr card, ref IO_REQ pci, byte[] send, int sendLen, IntPtr recvPci, byte[] recv, ref int recvLen);
  [DllImport("winscard.dll", CharSet = CharSet.Unicode, EntryPoint = "SCardStatusW")]
  static extern int SCardStatus(IntPtr card, char[] names, ref int namesLen, out uint state, out uint proto, byte[] atr, ref int atrLen);

  const int NO_READERS = unchecked((int)0x8010002E);

  static IntPtr Ctx() {
    IntPtr ctx; int rc = SCardEstablishContext(2, IntPtr.Zero, IntPtr.Zero, out ctx);
    if (rc != 0) throw new Exception("PC/SC context error 0x" + rc.ToString("X8"));
    return ctx;
  }

  static string[] ListReaders(IntPtr ctx) {
    int len = 4096; var buf = new char[len];
    int rc = SCardListReaders(ctx, null, buf, ref len);
    if (rc == NO_READERS) return new string[0];
    if (rc != 0) throw new Exception("list readers error 0x" + rc.ToString("X8"));
    return new string(buf, 0, len).Split(new[] { '\0' }, StringSplitOptions.RemoveEmptyEntries);
  }

  // status: { readers: [...], card: reader name or null }
  public static Dictionary<string, object> Status() {
    var r = new Dictionary<string, object>();
    IntPtr ctx = Ctx();
    try {
      var readers = ListReaders(ctx);
      r["readers"] = readers;
      r["card"] = null;
      foreach (var name in readers) {
        IntPtr card; uint proto;
        if (SCardConnect(ctx, name, 2, 3, out card, out proto) == 0) {
          SCardDisconnect(card, 0);
          r["card"] = name;
          break;
        }
      }
    } finally { SCardReleaseContext(ctx); }
    return r;
  }

  static byte[] Tx(IntPtr card, uint proto, byte[] apdu, out int sw) {
    var pci = new IO_REQ { proto = proto, len = 8 };
    var buf = new byte[600]; int len = buf.Length;
    int rc = SCardTransmit(card, ref pci, apdu, apdu.Length, IntPtr.Zero, buf, ref len);
    if (rc != 0) throw new Exception("transmit error 0x" + rc.ToString("X8"));
    if (len < 2) throw new Exception("short response");
    sw = (buf[len - 2] << 8) | buf[len - 1];
    var data = new byte[len - 2]; Array.Copy(buf, data, len - 2);
    return data;
  }

  static byte[] Cmd(IntPtr card, uint proto, byte[] getResp, byte[] apdu) {
    int sw; var d = Tx(card, proto, apdu, out sw);
    if ((sw >> 8) == 0x61) {
      var gr = new byte[] { getResp[0], getResp[1], getResp[2], getResp[3], (byte)(sw & 0xFF) };
      d = Tx(card, proto, gr, out sw);
    }
    if (sw != 0x9000) throw new Exception("card status " + sw.ToString("X4"));
    return d;
  }

  static byte[] Field(IntPtr card, uint proto, byte[] gr, int offset, int len) {
    return Cmd(card, proto, gr, new byte[] { 0x80, 0xB0, (byte)(offset >> 8), (byte)(offset & 0xFF), 0x02, 0x00, (byte)len });
  }

  // returns { prefix, first_name, last_name, photo (base64 jpeg, optional) }
  public static Dictionary<string, object> Read(bool withPhoto) {
    var r = new Dictionary<string, object>();
    IntPtr ctx = Ctx();
    try {
      IntPtr card = IntPtr.Zero; uint proto = 0;
      foreach (var name in ListReaders(ctx)) {
        if (SCardConnect(ctx, name, 2, 3, out card, out proto) == 0) break;
        card = IntPtr.Zero;
      }
      if (card == IntPtr.Zero) throw new Exception("NO_CARD");
      try {
        int nl = 256; var names = new char[nl]; uint st, pr; var atr = new byte[40]; int al = atr.Length;
        SCardStatus(card, names, ref nl, out st, out pr, atr, ref al);
        var gr = (al > 1 && atr[0] == 0x3B && atr[1] == 0x67)
          ? new byte[] { 0x00, 0xC0, 0x00, 0x01 } : new byte[] { 0x00, 0xC0, 0x00, 0x00 };

        try {
          Cmd(card, proto, gr, new byte[] { 0x00, 0xA4, 0x04, 0x00, 0x08, 0xA0, 0x00, 0x00, 0x00, 0x54, 0x48, 0x00, 0x01 });
        } catch { throw new Exception("NOT_THAI_ID"); }

        var tis = Encoding.GetEncoding(874);
        // Thai full name: prefix#first#middle#last
        var th = tis.GetString(Field(card, proto, gr, 0x0011, 0x64)).Trim('\0', ' ');
        var p = th.Split('#');
        r["prefix"] = p.Length > 0 ? p[0].Trim() : "";
        r["first_name"] = p.Length > 1 ? p[1].Trim() : "";
        r["middle_name"] = p.Length > 2 ? p[2].Trim() : "";
        r["last_name"] = p.Length > 3 ? p[3].Trim() : "";

        if (withPhoto) {
          var photo = new List<byte>();
          for (int i = 0; i < 20; i++) photo.AddRange(Field(card, proto, gr, 0x017B + i * 0xFF, 0xFF));
          var arr = photo.ToArray();
          int end = arr.Length;
          for (int i = arr.Length - 2; i >= 0; i--) { if (arr[i] == 0xFF && arr[i + 1] == 0xD9) { end = i + 2; break; } }
          r["photo"] = Convert.ToBase64String(arr, 0, end);
        }
      } finally { SCardDisconnect(card, 0); }
    } finally { SCardReleaseContext(ctx); }
    return r;
  }
}
'@
Add-Type -TypeDefinition $src

function Send-Json($res, $code, $obj) {
  $json = $obj | ConvertTo-Json -Compress -Depth 4
  $bytes = [Text.Encoding]::UTF8.GetBytes($json)
  $res.StatusCode = $code
  $res.ContentType = 'application/json; charset=utf-8'
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
  $res.Close()
}

$listener = New-Object Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Prefixes.Add("http://localhost:$Port/")
try { $listener.Start() }
catch {
  Write-Host "Cannot start on port $Port (maybe already running): $($_.Exception.Message)"
  exit 1
}
Write-Host "Thai ID card bridge v$Version running at http://127.0.0.1:$Port  (close this window to stop)"

while ($listener.IsListening) {
  try { $ctx = $listener.GetContext() } catch { break }
  $req = $ctx.Request; $res = $ctx.Response
  try {
    $origin = $req.Headers['Origin']
    $allowed = $origin -and ($AllowedOrigins -contains $origin)
    if ($allowed) {
      $res.Headers['Access-Control-Allow-Origin'] = $origin
      $res.Headers['Vary'] = 'Origin'
      $res.Headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS'
      $res.Headers['Access-Control-Allow-Headers'] = '*'
      $res.Headers['Access-Control-Allow-Private-Network'] = 'true'
    }
    if ($req.HttpMethod -eq 'OPTIONS') { $res.StatusCode = 204; $res.Close(); continue }
    if (-not $allowed) { Send-Json $res 403 @{ ok = $false; error = 'origin not allowed' }; continue }

    switch ($req.Url.AbsolutePath) {
      '/status' {
        $s = [ThaiIdCard]::Status()
        Send-Json $res 200 @{ ok = $true; version = $Version; readers = $s['readers']; card = [bool]$s['card'] }
      }
      '/read' {
        try {
          $d = [ThaiIdCard]::Read($req.QueryString['photo'] -eq '1')
          $d['ok'] = $true
          Send-Json $res 200 $d
        } catch {
          $m = $_.Exception.InnerException.Message; if (-not $m) { $m = $_.Exception.Message }
          Send-Json $res 200 @{ ok = $false; error = $m }
        }
      }
      default { Send-Json $res 404 @{ ok = $false; error = 'not found' } }
    }
  } catch {
    try { Send-Json $res 500 @{ ok = $false; error = $_.Exception.Message } } catch {}
  }
}
