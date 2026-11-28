import { spawn, spawnSync } from 'node:child_process';

if (process.platform !== 'darwin') {
  console.error('Ce test nécessite macOS.');
  process.exit(1);
}
const build = spawnSync('cargo', ['build', '--features', 'native-smoke-test'], {
  cwd: 'src-tauri', stdio: 'inherit',
  env: { ...process.env, TAURI_CONFIG: '{"build":{"devUrl":"http://127.0.0.1:49188"}}' }
});
if (build.status !== 0) process.exit(1);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '49188', '--strictPort']);
const ready = await new Promise(resolve => {
  const timer = setTimeout(() => resolve(false), 10000);
  server.stdout.on('data', data => {
    if (data.toString().includes('Local:')) { clearTimeout(timer); resolve(true); }
  });
  server.stderr.on('data', data => process.stderr.write(data));
  server.on('exit', () => { clearTimeout(timer); resolve(false); });
});
if (!ready) {
  server.kill('SIGTERM');
  console.error('Serveur du test natif indisponible.');
  process.exit(1);
}
const trayOnly = process.argv.includes('--tray-only');
const child = spawn('src-tauri/target/debug/winterlight', [], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: trayOnly ? { ...process.env, WINTERLIGHT_TRAY_SMOKE: '1' } : process.env
});
let output = '';
child.stdout.on('data', data => { output += data; process.stdout.write(data); });
child.stderr.on('data', data => { output += data; process.stderr.write(data); });
const timeout = setTimeout(() => { console.error('Délai du test natif dépassé.'); child.kill('SIGTERM'); }, 30000);
child.on('close', code => {
  clearTimeout(timeout);
  server.kill('SIGTERM');
  process.exit(code === 0 && output.includes(trayOnly ? 'NATIVE_TRAY_OK' : 'NATIVE_SMOKE_OK') ? 0 : 1);
});
