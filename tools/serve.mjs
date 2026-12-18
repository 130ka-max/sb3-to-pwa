// 変換ツールの画面を、この PC のブラウザで開けるように配信する。実行: npm start  (止めるときは Ctrl+C)
import { startServer } from './browser.mjs';

const port = Number(process.env.PORT) || 8765;
const { base } = await startServer({}, { port });
console.log(`変換ツール: ${base}/`);
console.log('止めるときは Ctrl+C');
