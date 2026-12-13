import { useEffect, useMemo, useState } from 'react';
import type { Diagnostic } from '../types';
import { useText } from '../preferences';
import { basename, projectRelativePath } from '../path';
import { pointsToTabuCompatibility, tabuCompatibilityAdvice } from '../latex/compatibility';

export default function ProblemsPanel({
  root,
  diagnostics,
  onJump,
  onRepair,
  repairing,
}: {
  root: string | null;
  diagnostics: Diagnostic[];
  onJump: (d: Diagnostic) => void;
  onRepair?: (file: string) => void;
  repairing: boolean;
}) {
  const t = useText();
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [hideLayout, setHideLayout] = useState(false);
  const [limit, setLimit] = useState(200);
  useEffect(() => setLimit(200), [diagnostics]);
  const errors = useMemo(() => diagnostics.filter((d) => d.severity === 'error'), [diagnostics]);
  const warnings = useMemo(() => diagnostics.filter((d) => d.severity === 'warning'), [diagnostics]);
  const tabuError = useMemo(() => errors.find(pointsToTabuCompatibility), [errors]);
  const visible = useMemo(() => onlyErrors ? errors : [...errors, ...warnings.filter((d) =>
    !hideLayout || !/^\s*(?:Overfull|Underfull)\b/i.test(d.message))], [errors, warnings, onlyErrors, hideLayout]);
  if (!diagnostics.length) {
    return <div className="problems problems-empty">{t('没有错误或警告 ✓', 'No errors or warnings ✓')}</div>;
  }
  return (
    <>
      <div className="build-controls">
        <button className="pane-btn" aria-pressed={!onlyErrors} onClick={() => { setOnlyErrors(false); setLimit(200); }}>{t('全部', 'All')} ({diagnostics.length})</button>
        <button className="pane-btn" aria-pressed={onlyErrors} onClick={() => { setOnlyErrors(true); setLimit(200); }}>{t('仅看错误', 'Errors only')} <span className="problem-sev error">({errors.length})</span></button>
        <span className="problem-sev warning">{t('警告', 'Warnings')} ({warnings.length})</span>
        <label><input type="checkbox" checked={hideLayout} onChange={(event) => { setHideLayout(event.target.checked); setLimit(200); }} />{t('隐藏排版警告（Overfull/Underfull）', 'Hide layout warnings (Overfull/Underfull)')}</label>
      </div>
      <div className="problems">
        {visible.slice(0, limit).map((d) => {
          const missing = /\bFile\s+[`'‘“"]?([\w.+-]+\.(?:sty|cls))[’'”"]?\s+not found\b/i.exec(d.message)?.[1];
          return <div className="problem-entry" key={JSON.stringify([d.severity, d.file, d.line, d.message])}>
            <button className="problem-row" onClick={() => onJump(d)} disabled={!d.file} title={d.message}>
              <span className={'problem-sev ' + d.severity}>{d.severity === 'error' ? t('错误', 'Error') : t('警告', 'Warning')}</span>
              <span className="problem-msg">{d.message}</span>
              <span className="problem-loc" title={d.file}>
                {(root && projectRelativePath(root, d.file)) ?? basename(d.file)}{d.line ? ':' + d.line : ''}
              </span>
              <span aria-hidden="true">→</span>
            </button>
            {(d.raw.includes('\n') || d === tabuError) && <details className="problem-detail">
              <summary>{d === tabuError ? t('详情与修改建议', 'Details and suggested fix') : t('查看详情', 'Details')}</summary><pre>{d.raw}</pre>
              {d === tabuError && <p>{t(...tabuCompatibilityAdvice)}</p>}
            </details>}
            {missing && onRepair && <button className="pane-btn problem-repair" disabled={repairing}
              onClick={() => onRepair(missing)}>{t('安装缺失宏包', 'Install missing package')}</button>}
          </div>;
        })}
        {!visible.length && <div className="problems-empty">{t('没有符合筛选条件的问题。', 'No problems match the filters.')}</div>}
        {visible.length > limit && <div className="build-controls">
          <span>{t(`已显示 ${limit} / ${visible.length} 条`, `Showing ${limit} of ${visible.length}`)}</span>
          <button className="pane-btn" onClick={() => setLimit(limit + 200)}>{t('再显示 200 条', 'Show 200 more')}</button>
          <button className="pane-btn" onClick={() => setLimit(visible.length)}>{t('显示全部', 'Show all')}</button>
        </div>}
      </div>
    </>
  );
}
