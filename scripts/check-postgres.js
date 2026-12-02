const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { randomUUID } = require('node:crypto');
const run = promisify(execFile);

async function main() {
  let containerId;
  try {
    const database = `training_platform_test_${randomUUID().replaceAll('-', '')}`;
    const result = await run('docker', ['run', '--detach', '--rm',
      '--env', 'POSTGRES_PASSWORD=local-test-only', '--env', `POSTGRES_DB=${database}`,
      '--publish', '127.0.0.1::5432', 'postgres:16-alpine']);
    containerId = result.stdout.trim();
    if (!/^[a-f0-9]{64}$/.test(containerId)) throw new Error('Docker не вернул ID тестового контейнера');
    for (let attempt = 0; ; attempt += 1) {
      try { await run('docker', ['exec', containerId, 'pg_isready', '-U', 'postgres', '-d', database]); break; }
      catch (error) {
        if (attempt >= 60) throw error;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    const details = JSON.parse((await run('docker', ['inspect', containerId])).stdout)[0];
    const port = details.NetworkSettings.Ports['5432/tcp'][0].HostPort;
    console.log('Проверки на отдельной PostgreSQL 16. Рабочие базы и тома не используются.');
    const exitCode = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--test', '--test-concurrency=1'], {
        stdio: 'inherit', env: { ...process.env, LOG_LEVEL: 'silent',
          TEST_DATABASE_URL: `postgres://postgres:local-test-only@127.0.0.1:${port}/${database}` },
      });
      child.on('error', reject);
      child.on('exit', (code) => resolve(code ?? 1));
    });
    process.exitCode = exitCode;
  } finally {
    if (containerId && /^[a-f0-9]{64}$/.test(containerId)) {
      await run('docker', ['stop', '--time', '5', containerId]);
      console.log('Временный тестовый контейнер удалён вместе с тестовыми данными.');
    }
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
