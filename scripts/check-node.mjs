import { readFileSync } from 'node:fs';

const {
  engines: { node: expectedNodeVersion },
} = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const currentNodeVersion = process.versions.node;
const [currentMajor, currentMinor] = currentNodeVersion.split('.').map(Number);

const match = expectedNodeVersion.match(/^>=\s*(\d+)\.(\d+)\.(\d+)$/);
if (!match) {
  console.error(`无法解析 package.json 中的 node 版本要求: ${expectedNodeVersion}`);
  process.exit(1);
}
const [, minMajor, minMinor] = match.map(Number);

if (currentMajor < minMajor || (currentMajor === minMajor && currentMinor < minMinor)) {
  console.error(`Node.js 版本必须 >= ${expectedNodeVersion}，当前版本是 ${currentNodeVersion}`);
  process.exit(1);
}
