// Shared helpers for locating TeX Live tools and running child processes.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const windows = process.platform === 'win32';
const names = ['latexmk', 'xelatex', 'pdflatex', 'lualatex', 'synctex', 'tlmgr'];
const tinyTexBin = (root) => path.join(root, 'bin', 'windows');
const managedTinyTex = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'TeXLoom', 'tinytex');
let customBin = '';
let cache;

function resetToolCache() { cache = undefined; }

function setTexBin(bin) {
  customBin = bin;
  resetToolCache();
}

function texLiveBins() {
  const drives = [...new Set([process.env.SystemDrive, ...'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((letter) => letter + ':')].filter(Boolean))];
  const roots = drives.flatMap((drive) => [path.join(drive + '\\', 'texlive'), path.join(drive + '\\', 'Apps', 'texlive')]);
  return roots.flatMap((root) => {
    try {
      return fs.readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && /^\d{4}$/.test(entry.name))
        .map((entry) => ({ year: Number(entry.name), bin: tinyTexBin(path.join(root, entry.name)) }));
    } catch { return []; }
  }).sort((a, b) => b.year - a.year).map(({ bin }) => bin);
}

function toolIn(bin, name) {
  const suffixes = windows ? (name === 'tlmgr' ? ['.exe', '.bat', '.cmd'] : ['.exe']) : [''];
  for (const suffix of suffixes) {
    const file = path.join(bin, name + suffix);
    try { if (fs.statSync(file).isFile()) return file; } catch {}
  }
  return null;
}

function detectTexTools() {
  if (cache) return cache;
  const dirs = [customBin, ...(process.env.PATH || '').split(path.delimiter).map((dir) => dir.trim().replace(/^"(.*)"$/, '$1'))];
  if (windows) {
    dirs.push(managedTinyTex && tinyTexBin(managedTinyTex),
      process.env.APPDATA && tinyTexBin(path.join(process.env.APPDATA, 'TinyTeX')),
      ...texLiveBins(),
      ...[process.env.LOCALAPPDATA, process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)
        .flatMap((base) => ['miktex/bin/x64', 'miktex/bin'].map((bin) => path.join(base, 'MiKTeX', bin))));
  }
  const bins = [...new Set(dirs.filter((dir) => dir && path.isAbsolute(dir)))];
  cache = Object.fromEntries(names.map((name) => [name, bins.map((bin) => toolIn(bin, name)).find(Boolean) ?? null]));
  return cache;
}

function findTool(name) { return detectTexTools()[name] || name; }

function texEnvironment(...tools) {
  const bins = [...new Set(tools.filter(Boolean).map((tool) => path.dirname(tool)))];
  const env = { ...process.env };
  const key = windows ? Object.keys(env).find((name) => name.toLowerCase() === 'path') ?? 'PATH' : 'PATH';
  return { ...env, [key]: [...bins, env[key] || ''].join(path.delimiter) };
}

function runProcess(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const { signal } = opts;
    if (signal?.aborted) return resolve({ code: -1, stdout: '', stderr: '', error: null, timedOut: false, cancelled: true });
    let child;
    try {
      child = spawn(cmd, args, {
        cwd: opts.cwd,
        env: opts.env ?? process.env,
        windowsHide: true,
        detached: !windows,
      });
    } catch (e) {
      resolve({ code: -1, stdout: '', stderr: '', error: e.message, timedOut: false });
      return;
    }
    let stdout = '';
    let stderr = '';
    let reason;
    let termination = Promise.resolve();
    let settled = false;
    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      void termination.then(() => resolve({ ...payload, timedOut: reason === 'timeout', cancelled: reason === 'abort' }));
    };
    const stop = (cause) => {
      if (reason || settled) return;
      reason = cause;
      if (!child.pid) return;
      if (!windows) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch {}
        return;
      }
      termination = new Promise((done) => {
        const fallback = () => { try { child.kill('SIGKILL'); } catch {} done(); };
        try {
          const killer = spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'),
            ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true, stdio: 'ignore' });
          killer.once('error', fallback);
          killer.once('close', (code) => code === 0 ? done() : fallback());
        } catch { fallback(); }
      });
    };
    const abort = () => stop('abort');
    const timer = setTimeout(() => stop('timeout'), opts.timeout || 180000);
    signal?.addEventListener('abort', abort, { once: true });
    child.stdout.setEncoding('utf8').on('data', (data) => { stdout += data; });
    child.stderr.setEncoding('utf8').on('data', (data) => { stderr += data; });
    child.on('error', (e) => finish({ code: -1, stdout, stderr, error: e.message }));
    child.on('close', (code) => finish({ code: code ?? -1, stdout, stderr, error: null }));
  });
}

module.exports = { findTool, runProcess, resetToolCache, setTexBin, detectTexTools, toolIn, texEnvironment, tinyTexBin, managedTinyTex };
