import fs from 'fs';
import path from 'path';
import { isSharedMode } from '@/lib/rbac';

const SRC = path.resolve(__dirname, '..');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return files(full);
  return /\.(js|jsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
});

test('the retired shared_assistants switch is not read by application code', () => {
  const offenders = files(SRC)
    .filter((file) => /(featureOn|featureEnabled)\(\s*\w+\s*,\s*['"]shared_assistants['"]/.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(SRC, file));
  expect(offenders).toEqual([]);
});

test('outbound calls always use the shared agent regardless of the retired switch', () => {
  expect(isSharedMode({ features: { shared_assistants: true } })).toBe(true);
  expect(isSharedMode({ features: { shared_assistants: false } })).toBe(true);
  expect(isSharedMode({ features: {} })).toBe(true);
  expect(isSharedMode(null)).toBe(true);
});
