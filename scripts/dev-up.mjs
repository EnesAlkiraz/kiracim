import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const rootDir = process.cwd();
const isWindows = process.platform === 'win32';
const npmCmd = isWindows ? 'npm.cmd' : 'npm';

function runStep(command, args, label) {
  console.log(`\n[kiracim] ${label}...`);
  const result = spawnSync(command, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWindows && command.endsWith('.cmd'),
  });
  if (result.status !== 0) {
    throw new Error(`${label} başarısız oldu (çıkış kodu: ${result.status ?? 'bilinmiyor'}).`);
  }
}

function waitForPostgres(maxAttempts = 30) {
  console.log('\n[kiracim] PostgreSQL hazır olana kadar bekleniyor...');
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const check = spawnSync(
      'docker',
      [
        'compose',
        'exec',
        '-T',
        'postgres',
        'pg_isready',
        '-U',
        'kiracim_admin',
        '-d',
        'kiracim_local',
      ],
      { cwd: rootDir, stdio: 'ignore' },
    );
    if (check.status === 0) {
      console.log('[kiracim] PostgreSQL hazır.');
      return;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
  }
  throw new Error('PostgreSQL zaman aşımına uğradı.');
}

function main() {
  const envPath = join(rootDir, '.env');
  const envExamplePath = join(rootDir, '.env.example');
  if (!existsSync(envPath) && existsSync(envExamplePath)) {
    copyFileSync(envExamplePath, envPath);
    console.log('[kiracim] .env dosyası .env.example şablonundan oluşturuldu.');
  }

  runStep('docker', ['compose', 'up', '-d'], 'Veritabanı ve yerel S3 (MinIO) başlatılıyor');
  waitForPostgres();
  runStep(npmCmd, ['run', 'build', '--workspace=@kiracim/shared'], 'Ortak paket derleniyor');
  runStep(npmCmd, ['run', 'db:migrate'], 'Veritabanı migrationları uygulanıyor');
  runStep(npmCmd, ['run', 'db:seed'], 'Sentetik Türkçe test verisi yükleniyor');

  console.log('\n[kiracim] API ve Mobil geliştirme sunucuları başlatılıyor...');
  const children = [
    spawn(npmCmd, ['run', 'dev:api'], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: isWindows,
    }),
    spawn(npmCmd, ['run', 'dev:mobile'], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: isWindows,
    }),
  ];

  const shutdown = () => {
    for (const child of children) {
      if (!child.killed) {
        child.kill('SIGTERM');
      }
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  for (const child of children) {
    child.on('exit', (code) => {
      if (code && code !== 0) {
        console.error(`[kiracim] Alt süreç çıkış kodu ${code} ile durdu.`);
      }
    });
  }
}

try {
  main();
} catch (err) {
  console.error('[kiracim] Başlatma hatası:', err instanceof Error ? err.message : err);
  process.exit(1);
}
