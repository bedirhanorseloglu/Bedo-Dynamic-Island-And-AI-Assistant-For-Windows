const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ELECTRON_DIR = path.join(ROOT, 'node_modules', 'electron');
const DIST_DIR = path.join(ELECTRON_DIR, 'dist');
const ELECTRON_EXE = path.join(DIST_DIR, 'electron.exe');
const BEDO_EXE = path.join(DIST_DIR, 'Bedo.exe');
const ICON_PATH = path.join(ROOT, 'build', 'icon.ico');
const ICON_HASH_FILE = path.join(DIST_DIR, '.bedo-icon-hash');
const MUI_CACHE_KEY = 'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache';

function computeIconHash(iconPath) {
  if (!fs.existsSync(iconPath)) return '';
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(iconPath)).digest('hex');
  } catch {
    return '';
  }
}

function findRceditBinary() {
  const candidates = [
    path.join(ROOT, 'node_modules', 'electron-winstaller', 'vendor', 'rcedit.exe'),
    path.join(ROOT, 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe'),
    path.join(ROOT, 'node_modules', 'rcedit', 'bin', 'rcedit.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || '';
}

async function ensureElectronBinaryPresent() {
  if (process.platform !== 'win32') return false;
  if (!fs.existsSync(ELECTRON_DIR)) return false;

  const pkg = JSON.parse(fs.readFileSync(path.join(ELECTRON_DIR, 'package.json'), 'utf8'));
  const versionFile = path.join(DIST_DIR, 'version');
  const currentVer = fs.existsSync(versionFile)
    ? fs.readFileSync(versionFile, 'utf8').trim().replace(/^v/, '')
    : '';

  if ((fs.existsSync(ELECTRON_EXE) || fs.existsSync(BEDO_EXE)) && currentVer === pkg.version) {
    if (!fs.existsSync(ELECTRON_EXE) && fs.existsSync(BEDO_EXE)) {
      fs.copyFileSync(BEDO_EXE, ELECTRON_EXE);
    }
    return true;
  }

  const { downloadArtifact } = require('@electron/get');
  const zipPath = await downloadArtifact({
    version: pkg.version,
    artifactName: 'electron',
    checksums: require(path.join(ELECTRON_DIR, 'checksums.json')),
    platform: 'win32',
    arch: process.arch,
  });

  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  const psExtract = [
    'Add-Type -AssemblyName System.IO.Compression.FileSystem;',
    `[System.IO.Compression.ZipFile]::ExtractToDirectory('${zipPath.replace(/'/g, "''")}', '${DIST_DIR.replace(/'/g, "''")}');`,
  ].join(' ');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psExtract], {
    windowsHide: true,
    stdio: 'inherit',
  });
  return fs.existsSync(ELECTRON_EXE);
}

function readVersionFields(exePath) {
  if (!fs.existsSync(exePath)) return { fileDescription: '', companyName: '' };
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $vi = (Get-Item -LiteralPath $env:BEDO_CHECK_EXE).VersionInfo; @{ fileDescription = [string]$vi.FileDescription; companyName = [string]$vi.CompanyName } | ConvertTo-Json -Compress',
      ],
      {
        windowsHide: true,
        encoding: 'utf8',
        env: { ...process.env, BEDO_CHECK_EXE: exePath },
      }
    );
    const parsed = JSON.parse(String(out || '{}').trim());
    return {
      fileDescription: String(parsed.fileDescription || '').trim(),
      companyName: String(parsed.companyName || '').trim(),
    };
  } catch {
    return { fileDescription: '', companyName: '' };
  }
}

function readFileDescription(exePath) {
  return readVersionFields(exePath).fileDescription;
}

function syncWindowsMuiCacheAndShortcuts(productName, author) {
  for (const exePath of [BEDO_EXE, ELECTRON_EXE]) {
    try {
      execFileSync(
        'reg.exe',
        ['add', MUI_CACHE_KEY, '/v', `${exePath}.FriendlyAppName`, '/t', 'REG_SZ', '/d', productName, '/f'],
        { windowsHide: true, stdio: 'ignore' }
      );
      execFileSync(
        'reg.exe',
        ['add', MUI_CACHE_KEY, '/v', `${exePath}.ApplicationCompany`, '/t', 'REG_SZ', '/d', author, '/f'],
        { windowsHide: true, stdio: 'ignore' }
      );
    } catch {}
  }

  // Update workspace shortcuts (Desktop & Startup) via UTF-8 BOM script + env vars (safe for Unicode paths like "Masaüstü")
  const psUpdateShortcuts = `\uFEFF
$ws = New-Object -ComObject WScript.Shell
$bedoExe = $env:BEDO_BRAND_EXE
$oldExe = $env:BEDO_OLD_EXE
$ico = $env:BEDO_ICON_PATH
$root = $env:BEDO_ROOT_PATH
$shortcutCandidates = @(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Bedo.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Startup')) 'Bedo.lnk')
)
foreach ($lnk in $shortcutCandidates) {
  if (Test-Path -LiteralPath $lnk) {
    $sc = $ws.CreateShortcut($lnk)
    if ($sc.TargetPath -ieq $oldExe -or $sc.TargetPath -ieq $bedoExe) {
      $sc.TargetPath = $bedoExe
      if (-not $sc.WorkingDirectory) { $sc.WorkingDirectory = $root }
      if (Test-Path -LiteralPath $ico) { $sc.IconLocation = "$ico,0" }
      $sc.Save()
    }
  }
}
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class ShellRef { [DllImport("shell32.dll")] public static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2); }'
[ShellRef]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
`;
  const tmpPs1 = path.join(os.tmpdir(), `bedo-shortcuts-${process.pid}-${Date.now()}.ps1`);
  try {
    fs.writeFileSync(tmpPs1, psUpdateShortcuts, 'utf8');
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpPs1], {
      windowsHide: true,
      stdio: 'ignore',
      env: {
        ...process.env,
        BEDO_BRAND_EXE: BEDO_EXE,
        BEDO_OLD_EXE: ELECTRON_EXE,
        BEDO_ICON_PATH: ICON_PATH,
        BEDO_ROOT_PATH: ROOT,
      },
    });
  } catch {} finally {
    try { fs.unlinkSync(tmpPs1); } catch {}
  }
}

async function main() {
  if (process.platform !== 'win32') return;
  const present = await ensureElectronBinaryPresent();
  if (!present) return;

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const productName = pkg.productName || 'Bedo';
  const author = pkg.author || 'Bedirhan Örseloğlu';

  const rcedit = findRceditBinary();
  const force = process.argv.includes('--force');
  const currentIconHash = computeIconHash(ICON_PATH);
  const stampedIconHash = fs.existsSync(ICON_HASH_FILE)
    ? fs.readFileSync(ICON_HASH_FILE, 'utf8').trim()
    : '';
  const bedoFields = readVersionFields(BEDO_EXE);
  const elecFields = readVersionFields(ELECTRON_EXE);
  const needsBrand =
    force ||
    bedoFields.fileDescription !== productName ||
    bedoFields.companyName !== author ||
    elecFields.fileDescription !== productName ||
    elecFields.companyName !== author ||
    (currentIconHash && stampedIconHash !== currentIconHash);

  if (rcedit && needsBrand) {
    // Stage to pure-ASCII temp directory so ANSI-only rcedit builds never choke on Unicode paths (e.g. "Masaüstü")
    const stamp = `${process.pid}-${Date.now()}`;
    const tmpExe = path.join(os.tmpdir(), `bedo-rcedit-${stamp}.exe`);
    const tmpIco = path.join(os.tmpdir(), `bedo-rcedit-${stamp}.ico`);
    try {
      const srcExe = fs.existsSync(ELECTRON_EXE) ? ELECTRON_EXE : BEDO_EXE;
      fs.copyFileSync(srcExe, tmpExe);
      const args = [
        tmpExe,
        '--set-version-string',
        'FileDescription',
        productName,
        '--set-version-string',
        'ProductName',
        productName,
        '--set-version-string',
        'CompanyName',
        author,
        '--set-version-string',
        'InternalName',
        `${productName}.exe`,
        '--set-version-string',
        'OriginalFilename',
        `${productName}.exe`,
      ];
      if (fs.existsSync(ICON_PATH)) {
        fs.copyFileSync(ICON_PATH, tmpIco);
        args.push('--set-icon', tmpIco);
      }

      execFileSync(rcedit, args, { windowsHide: true, stdio: 'inherit' });
      try {
        fs.copyFileSync(tmpExe, BEDO_EXE);
        fs.copyFileSync(tmpExe, ELECTRON_EXE);
        if (currentIconHash) {
          fs.writeFileSync(ICON_HASH_FILE, currentIconHash, 'utf8');
        }
        console.log(`[brand-dev-electron] Branded dev runtime as "${productName}.exe".`);
      } catch (copyErr) {
        if (copyErr?.code === 'EBUSY' || copyErr?.code === 'EPERM') {
          console.warn('[brand-dev-electron] Bedo.exe is currently running; close it and re-run to update the dev exe icon.');
        } else {
          throw copyErr;
        }
      }
    } finally {
      try { fs.unlinkSync(tmpExe); } catch {}
      try { fs.unlinkSync(tmpIco); } catch {}
    }
  } else if (!fs.existsSync(BEDO_EXE) && fs.existsSync(ELECTRON_EXE)) {
    fs.copyFileSync(ELECTRON_EXE, BEDO_EXE);
  }

  if (fs.existsSync(BEDO_EXE)) {
    fs.writeFileSync(path.join(ELECTRON_DIR, 'path.txt'), 'Bedo.exe', 'utf8');
  }
  syncWindowsMuiCacheAndShortcuts(productName, author);
}

if (require.main === module) {
  main().catch((err) => {
    console.warn('[brand-dev-electron] Warning:', err?.message || err);
  });
}

module.exports = { main, readFileDescription, findRceditBinary };
