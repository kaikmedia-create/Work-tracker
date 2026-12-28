/** Explicit opt-in to tests that download external WASM or query live providers. */
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1',
  'tests/official.test.mjs', 'tests/official-live.test.mjs',
  'tests/fidelity-live.test.mjs', 'tests/official-browser.test.mjs'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  env: {...process.env, RELIEF_NETWORK_TESTS:'1', RELIEF_LIVE:'1'},
  stdio:'inherit'
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
