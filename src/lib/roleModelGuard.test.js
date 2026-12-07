import fs from 'fs';
import path from 'path';

const sourceRoot = path.resolve(__dirname, '..');
const sourceFiles = [];
const walk = (directory) => {
  fs.readdirSync(directory, { withFileTypes: true }).forEach((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(fullPath);
    if (!/\.(js|jsx|ts|tsx)$/.test(entry.name) || /\.test\.[^.]+$/.test(entry.name)) return;
    sourceFiles.push(fullPath);
  });
};
walk(sourceRoot);

test('production source only declares the two supported account roles', () => {
  const forbiddenRole = /(?:role|roles|hasRole|ROLE_LABELS|ROLES)\s*(?:[.:=]|\([^)]*)[^\n]*(?:['"](?:manager|rep|sales_rep|admin|agent)['"]|\b(?:MANAGER|REP)\b)/i;
  const matches = sourceFiles.flatMap((file) => {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    return lines.map((line, index) => forbiddenRole.test(line) ? `${path.relative(sourceRoot, file)}:${index + 1}` : null).filter(Boolean);
  });
  expect(matches).toEqual([]);
});
