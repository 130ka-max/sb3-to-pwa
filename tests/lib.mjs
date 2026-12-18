// テストの共通部品。中身は tools/browser.mjs (コマンドの変換と共通)。
import { join } from 'node:path';
import { ROOT } from '../tools/browser.mjs';

export { ROOT, loadPlaywright, launch, startServer, checker, extractZip } from '../tools/browser.mjs';
export const OUT = join(ROOT, 'tests', 'out');
export const fixture = (name) => join(ROOT, 'tests', 'fixtures', name);
