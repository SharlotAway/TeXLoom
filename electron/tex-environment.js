const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { detectTexTools, managedTinyTex, resetToolCache, runProcess, setTexBin, texEnvironment, tinyTexBin, toolIn } = require('./tex-tools');

// The official current Windows light bundle is a self-extracting archive.
const archive = 'https://github.com/rstudio/tinytex-releases/releases/download/v2026.12.04/TinyTeX-1-windows-v2026.12.04.exe';
const sha256 = '2b2293bfbdf03557b5a680f32a6aaee7f35ec9653a776c4e215522b83155e8c0';
const mirrors = {
  default: 'https://mirror.ctan.org/systems/texlive/tlnet',
  tuna: 'https://mirrors.tuna.tsinghua.edu.cn/CTAN/systems/texlive/tlnet',
};

function runTlmgr(tool, args) {
  const bin = path.dirname(tool);
  const env = texEnvironment(tool);
  if (!/\.(?:bat|cmd)$/i.test(tool)) return runProcess(tool, args, { env, timeout: 300000 });
  // Use TeX Live's bundled Perl directly, including for user paths with spaces.
  const root = path.resolve(bin, '..', '..');
  const perl = path.join(root, 'tlpkg', 'tlperl');
  const exe = path.join(perl, 'bin', 'perl.exe');
  const script = path.join(root, 'texmf-dist', 'scripts', 'texlive', 'tlmgr.pl');
  return runProcess(exe, [script, ...args], {
    env: { ...texEnvironment(exe, tool), PERL5LIB: path.join(perl, 'lib') }, timeout: 300000,
  });
}

async function runChecked(command, args, opts) {
  const result = await runProcess(command, args, opts);
  if (result.code !== 0) throw new Error(result.error || result.stderr.trim() || result.stdout.trim() || `Exit code ${result.code}`);
}

async function downloadTinyTex(fetch, target, progress) {
  const response = await fetch(archive, { signal: AbortSignal.timeout(900000) });
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || 0;
  const hash = createHash('sha256');
  let received = 0;
  let lastUpdate = 0;
  const meter = new Transform({ transform(chunk, _encoding, callback) {
    hash.update(chunk);
    received += chunk.length;
    if (Date.now() - lastUpdate > 150) {
      lastUpdate = Date.now();
      progress({ phase: 'download', received, total });
    }
    callback(null, chunk);
  } });
  progress({ phase: 'download', received, total });
  await pipeline(Readable.fromWeb(response.body), meter, fs.createWriteStream(target, { flags: 'wx' }));
  if (hash.digest('hex') !== sha256) throw new Error('TinyTeX SHA-256 verification failed.');
  progress({ phase: 'download', received, total: total || received });
}

async function installTinyTex(fetch, progress, destination = managedTinyTex) {
  if (process.platform !== 'win32' || !destination) throw new Error('TinyTeX installation is available on Windows only.');
  if (fs.existsSync(destination)) throw new Error('TeXLoom TinyTeX directory already exists.');
  const parent = path.dirname(destination);
  await fsp.mkdir(parent, { recursive: true });
  const staging = await fsp.mkdtemp(path.join(await fsp.realpath(parent), 'tinytex-install-'));
  try {
    const target = path.join(staging, 'TinyTeX.exe');
    await downloadTinyTex(fetch, target, progress);
    progress({ phase: 'extract' });
    await runChecked(target, ['-y'], { cwd: staging, timeout: 300000 });
    const extracted = path.join(staging, 'TinyTeX');
    const bin = tinyTexBin(extracted);
    const manager = toolIn(bin, 'tlmgr');
    if (!manager) throw new Error('TinyTeX extraction did not produce tlmgr.');
    if (!toolIn(bin, 'latexmk') || !toolIn(bin, 'xelatex')) {
      progress({ phase: 'packages' });
      const result = await runTlmgr(manager, ['install', 'latexmk', 'xetex']);
      if (result.code !== 0) throw new Error(result.error || result.stderr || result.stdout || 'tlmgr install failed.');
    }
    if (!toolIn(bin, 'latexmk') || !toolIn(bin, 'xelatex')) throw new Error('TinyTeX did not install latexmk and XeLaTeX.');
    await fsp.rename(extracted, destination);
    return tinyTexBin(destination);
  } finally {
    // Only remove the private staging directory created below the destination's parent.
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}

function registerTexEnvironment({ ipcMain, dialog, net, getWindow, send, config, translate, canModify }) {
  let bin = '';
  try {
    const saved = JSON.parse(fs.readFileSync(config, 'utf8')).bin;
    if (typeof saved === 'string' && path.isAbsolute(saved)) bin = saved;
  } catch {}
  setTexBin(bin);
  let busy = false;
  const status = () => ({ bin, tools: detectTexTools(), canInstall: Boolean(managedTinyTex && process.platform === 'win32' && !fs.existsSync(managedTinyTex)) });
  const save = (directory) => {
    fs.mkdirSync(path.dirname(config), { recursive: true });
    fs.writeFileSync(config + '.tmp', JSON.stringify({ bin: directory }), 'utf8');
    fs.renameSync(config + '.tmp', config);
    bin = directory;
    setTexBin(bin);
    return status();
  };
  const modify = async (operation) => {
    if (busy || !canModify()) throw new Error(translate('请等待当前编译或 TeX 操作结束。', 'Wait for the current build or TeX operation to finish.'));
    busy = true;
    try { return await operation(); } finally { busy = false; }
  };

  ipcMain.handle('tex:detect', (_event, refresh) => {
    if (refresh) resetToolCache();
    return status();
  });
  ipcMain.handle('tex:choose-bin', async (event) => {
    const result = await dialog.showOpenDialog(getWindow(event), { properties: ['openDirectory'], defaultPath: bin || undefined });
    if (result.canceled) return status();
    return modify(() => {
      const directory = result.filePaths[0];
      if (!['latexmk', 'xelatex', 'pdflatex', 'lualatex'].some((tool) => toolIn(directory, tool))) {
        throw new Error(translate('这个目录中没有找到 TeX 引擎或 latexmk。', 'No TeX engine or latexmk was found in that directory.'));
      }
      return save(directory);
    });
  });
  ipcMain.handle('tex:reset-bin', () => modify(() => save('')));
  ipcMain.handle('tex:install', (event) => modify(async () => {
    const window = getWindow(event);
    const directory = await installTinyTex((url, options) => net.fetch(url, options), (progress) => send(window, 'tex:progress', progress));
    return save(directory);
  }));
  ipcMain.handle('tex:mirror', (_event, mirror) => modify(async () => {
    const tool = detectTexTools().tlmgr;
    if (!tool || !Object.hasOwn(mirrors, mirror)) return status();
    const result = await runTlmgr(tool, ['option', 'repository', mirrors[mirror]]);
    if (result.code !== 0) throw new Error(result.error || result.stderr || result.stdout || 'tlmgr option failed.');
    return status();
  }));
  ipcMain.handle('tex:repair', (_event, filename, engine) => modify(async () => {
    const compiler = ['xelatex', 'pdflatex', 'lualatex'].includes(engine) && detectTexTools()[engine];
    const tool = compiler && toolIn(path.dirname(compiler), 'tlmgr');
    if (!tool || typeof filename !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.+-]*\.(?:sty|cls)$/i.test(filename)) return { success: false, output: '' };
    const escaped = filename.replace(/[.()+]/g, '\\$&');
    const search = await runTlmgr(tool, ['search', '--global', '--file', '/' + escaped + '$']);
    const output = search.stdout + search.stderr;
    const packages = [...new Set([...search.stdout.matchAll(/^([a-zA-Z0-9][\w.-]*):\s*$/gm)].map((match) => match[1]))];
    if (search.code !== 0 || packages.length !== 1) return { success: false, output: [output, search.error].filter(Boolean).join('\n') };
    const result = await runTlmgr(tool, ['install', packages[0]]);
    return { success: result.code === 0, output: [output, result.stdout, result.stderr, result.error].filter(Boolean).join('\n') };
  }));
  return () => busy;
}

module.exports = { registerTexEnvironment, installTinyTex };
