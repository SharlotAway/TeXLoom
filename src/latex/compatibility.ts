import type { Diagnostic } from '../types';

export const tabuCompatibilityLabel = ['tabu 兼容性', 'tabu compatibility'] as const;

export const tabuCompatibilityAdvice = [
  '日志指向旧版 tabu 宏包与当前 LaTeX 表格内核的兼容问题。普通 l/c/r 列可改用 tabular。带 X 列或指定总宽度的表格优先用 tabularx，并改写 X[...] 列参数。跨页的 longtabu 可考虑 longtable。迁移时检查 \\tabucline、\\tabulinesep 和自定义列宽。',
  'The log points to a compatibility issue between legacy tabu and the current LaTeX table implementation. Use tabular for simple l/c/r columns. For X columns or a set total width, prefer tabularx and rewrite the X[...] arguments. Consider longtable for multi-page longtabu tables. Review \\tabucline, \\tabulinesep and custom widths when migrating.',
] as const;

export function pointsToTabuCompatibility(diagnostic: Diagnostic): boolean {
  return diagnostic.severity === 'error' && (/\\tabu@[a-z]|Package tabu Error:.*incompatib/i.test(diagnostic.raw) ||
    (/\bUndefined control sequence\b/i.test(diagnostic.message) && /\\(?:begin|end)\s*\{(?:long)?tabu\}/i.test(diagnostic.raw)));
}
