import { useEffect, useMemo, useState } from 'react';
import type { CompileResult } from '../types';
import { useText } from '../preferences';

export default function CompileLog({ result, repairOutput }: { result: CompileResult | null; repairOutput: string | null }) {
  const t = useText();
  const [source, setSource] = useState<'output' | 'log' | 'repair'>(repairOutput === null ? 'output' : 'repair');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => { if (repairOutput !== null) setSource('repair'); }, [repairOutput]);
  const text = source === 'repair' ? repairOutput ?? '' : source === 'log' ? result?.log ?? ''
    : [result?.output, result?.error].filter(Boolean).join('\n');
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? text.split(/\r?\n/).filter((line) => line.toLowerCase().includes(needle)) : null;
  }, [text, query]);

  async function openLog(reveal: boolean) {
    try { setStatus(await window.api.openCompileLog(reveal)); }
    catch (error) { setStatus(String(error)); }
  }

  return <>
    <div className="build-controls">
      <label>{t('日志来源', 'Log source')}
        <select value={source} onChange={(event) => { setSource(event.target.value as typeof source); setStatus(''); }}>
          <option value="output">{t('编译输出', 'Compiler output')}</option>
          <option value="log">{t('TeX 原始日志 (.log)', 'Raw TeX log (.log)')}</option>
          {repairOutput !== null && <option value="repair">{t('宏包安装输出', 'Package installation output')}</option>}
        </select>
      </label>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
        aria-label={t('搜索日志', 'Search log')} placeholder={t('按关键词筛选日志', 'Filter log by keyword')} />
      {matches && <span role="status">{t(`${matches.length} 行匹配`, `${matches.length} matching lines`)}</span>}
      <button className="pane-btn" disabled={!text} onClick={() => {
        void window.api.copyText(text).then(() => setStatus(t('日志已复制。', 'Log copied.'))).catch((error) => setStatus(String(error)));
      }}>{t('复制日志', 'Copy log')}</button>
      <button className="pane-btn" disabled={!result?.logPath} onClick={() => void openLog(false)}>{t('打开 .log 文件', 'Open .log file')}</button>
      <button className="pane-btn" disabled={!result?.logPath} onClick={() => void openLog(true)}>{t('在文件夹中显示', 'Show in folder')}</button>
      {status && <span role="status" title={status}>{status}</span>}
    </div>
    <pre className="compile-log" tabIndex={0}>{matches
      ? matches.join('\n') || t('没有匹配的日志行。', 'No matching log lines.')
      : text || t('暂无日志。', 'No log available.')}</pre>
  </>;
}
