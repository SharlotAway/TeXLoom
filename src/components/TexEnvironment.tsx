import { useEffect, useState } from 'react';
import type { TexEnvironmentInfo, TexProgress } from '../types';
import { useText } from '../preferences';

export default function TexEnvironment({ missing }: { missing?: string[] }) {
  const t = useText();
  const [info, setInfo] = useState<TexEnvironmentInfo>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<TexProgress>();
  const [status, setStatus] = useState('');
  useEffect(() => {
    let mounted = true;
    void window.api.detectTex().then((value) => { if (mounted) setInfo(value); })
      .catch((error) => { if (mounted) setStatus(String(error)); });
    const unsubscribe = window.api.onTexProgress(setProgress);
    return () => { mounted = false; unsubscribe(); };
  }, []);

  async function perform(operation: () => Promise<TexEnvironmentInfo>, success: string) {
    setBusy(true);
    setStatus('');
    try { setInfo(await operation()); setStatus(success); }
    catch (error) { setStatus(String(error)); }
    finally { setBusy(false); setProgress(undefined); }
  }

  return <section className="tex-settings">
    <h3>{t('TeX 环境', 'TeX environment')}</h3>
    {missing?.length ? <p role="status">{t(`缺少编译所需工具（${missing.join(', ')}）。配置完成后可重新编译。`,
      `Required build tools are missing (${missing.join(', ')}). Compile again after setting up TeX.`)}</p> : null}
    <div className="build-controls">
      <button className="pane-btn" disabled={busy} onClick={() => void perform(window.api.chooseTexBin, t('已检查所选目录。', 'Selected directory checked.'))}>
        {missing?.length ? t('我已有 TeX Live / MiKTeX，选择 bin 目录', 'I have TeX Live / MiKTeX — choose the bin folder') : t('选择 bin 目录…', 'Choose bin folder…')}
      </button>
      <button className="pane-btn" disabled={busy} onClick={() => void perform(() => window.api.detectTex(true), t('重新检测完成。', 'Detection refreshed.'))}>{t('重新检测', 'Detect again')}</button>
      {info?.bin && <button className="pane-btn" disabled={busy} onClick={() => void perform(window.api.resetTexBin, t('已恢复自动探测。', 'Automatic detection restored.'))}>{t('恢复自动探测', 'Use automatic detection')}</button>}
    </div>
    <p>{t('自定义目录', 'Custom bin folder')} · {info?.bin || t('自动探测', 'Automatic')}</p>
    {info && <dl className="tex-tool-paths">
      {Object.entries(info.tools).map(([tool, location]) => <div key={tool}><dt>{tool}</dt><dd title={location ?? undefined}>{location ?? t('未找到', 'Not found')}</dd></div>)}
    </dl>}
    <div className="build-controls">
      {info?.canInstall && <button className="pane-btn" disabled={busy} onClick={() => {
        setProgress({ phase: 'download', received: 0, total: 0 });
        void perform(window.api.installTinyTex, t('TinyTeX 已安装，可重新编译。', 'TinyTeX installed. You can compile again.'));
      }}>{t('一键安装轻量 TeX（TinyTeX，下载约 70 MB）', 'Install lightweight TeX (TinyTeX, approx. 70 MB download)')}</button>}
      {info?.tools.tlmgr && <>
        <button className="pane-btn" disabled={busy} onClick={() => void perform(() => window.api.setTexMirror('tuna'), t('已切换到清华 CTAN 镜像。', 'Switched to the Tsinghua CTAN mirror.'))}>{t('切换到清华 CTAN 镜像', 'Use Tsinghua CTAN mirror')}</button>
        <button className="pane-btn" disabled={busy} onClick={() => void perform(() => window.api.setTexMirror('default'), t('已切回默认 CTAN 镜像。', 'Restored the default CTAN mirror.'))}>{t('使用默认 CTAN 镜像', 'Use default CTAN mirror')}</button>
      </>}
    </div>
    {progress && <label className="tex-progress">{progress.phase === 'download'
      ? t(`正在下载 TinyTeX（${(progress.received / 1048576).toFixed(1)} MB）`, `Downloading TinyTeX (${(progress.received / 1048576).toFixed(1)} MB)`)
      : progress.phase === 'extract' ? t('正在解压 TinyTeX…', 'Extracting TinyTeX…') : t('正在安装编译工具…', 'Installing build tools…')}
      <progress max={progress.phase === 'download' && progress.total ? progress.total : 1}
        value={progress.phase === 'download' && progress.total ? progress.received : undefined} />
    </label>}
    {busy && !progress && <p role="status">{t('正在配置 TeX 环境…', 'Configuring TeX…')}</p>}
    {status && <p role="status">{status}</p>}
  </section>;
}
