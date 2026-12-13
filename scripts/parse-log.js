// With a file argument, print diagnostics from a real log. Otherwise run regressions.
const { parseLog } = require('../electron/compiler');
const fs = require('fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const [logPath, mainPath] = process.argv.slice(2);
if (logPath) {
  const log = fs.readFileSync(logPath, 'utf8');
  console.log(JSON.stringify(parseLog(log, path.resolve(mainPath || 'main.tex')), null, 1));
} else {
  const main = path.resolve('main.tex');
  const child = path.resolve('sections', 'file b.tex');
  const grandchild = path.resolve('sections', 'table.tex');
  const log = [
    '(./main.tex (./sections/file b.tex (./sections/table.tex',
    './sections/table.tex:280: Undefined control sequence.',
    '<recently read> \\tabu@command',
    'l.280 \\end{tabu}',
    '        TeX stopped expanding the command.',
    'one', 'two', 'three', 'beyond the context limit',
    './sections/table.tex:282: Missing number, treated as zero.',
    'l.282 \\end{tabu}',
    'Package tabu Warning: Check the table on input line 283.',
    ')',
    'LaTeX Warning: Child warning on input line 19.',
    ')',
    ...Array.from({ length: 1086 }, (_, index) => `Underfull \\hbox (badness 10000) in paragraph at lines ${index + 1}--${index + 2}`),
  ].join('\n');
  const diagnostics = parseLog(log, main);
  const [first, second, warning, parent] = diagnostics;
  assert.equal(first.file, grandchild);
  assert.equal(first.line, 280);
  assert.match(first.raw, /l\.280 \\end\{tabu\}/);
  assert.match(first.raw, /tabu@command/);
  assert.equal(first.raw.split('\n').length, 7);
  assert.doesNotMatch(first.raw, /beyond/);
  assert.equal(second.raw.split('\n').length, 2);
  assert.equal(warning.file, grandchild);
  assert.equal(parent.file, child);
  assert.equal(parent.line, 19);
  assert.equal(diagnostics.length, 1090);
  assert.equal(diagnostics.at(-1).file, main);
  assert.equal(diagnostics.at(-1).line, 1086);
  console.log('Log parsing passed: multiline context, nested files and 1,086 layout warnings.');
}
