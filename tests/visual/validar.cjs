const { spawn } = require('node:child_process');
const env = { ...process.env, PP_VISUAL_PORT: process.env.PP_VISUAL_PORT ?? '4180' };
const servidor = spawn(process.execPath, ['tests/visual/servir.cjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
let iniciado = false;
servidor.on('exit', (code) => { if (!iniciado) process.exit(code || 1); });
servidor.stdout.on('data', (data) => {
  if (iniciado || !String(data).includes('QA isolado pronto')) return;
  iniciado = true;
  const teste = spawn(process.execPath, ['tests/visual/comparar.cjs'], { env, stdio: 'inherit' });
  teste.on('exit', (code) => { servidor.kill('SIGTERM'); process.exitCode = code ?? 1; });
});
process.on('SIGINT', () => { servidor.kill('SIGTERM'); process.exit(130); });
