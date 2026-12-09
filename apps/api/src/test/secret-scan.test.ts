import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Secret tarama kapısı', () => {
  it('bilerek eklenen sahte gizli anahtarı yakalar ve mevcut repoyu temiz geçirir', () => {
    const repoRoot = resolve(process.cwd(), '../..');
    const scannerPath = join(repoRoot, 'scripts', 'secret-scan.mjs');

    // 1. Mevcut repo taraması temiz çıkmalıdır
    const cleanOutput = execFileSync(process.execPath, [scannerPath], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    expect(cleanOutput).toContain('Secret taraması temiz');

    // 2. Sahte secret içeren geçici dosya yakalanmalıdır
    const tempDir = mkdtempSync(join(repoRoot, 'tmp-secret-test-'));
    try {
      // Bilerek parçalanmış sahte AWS anahtar deseni (test dosyasının kendisi yakalanmasın)
      const fakeKey = ['AKIA', 'IOSFODNN7EXAMPL1'].join('');
      writeFileSync(join(tempDir, 'leak.txt'), `AWS_KEY=${fakeKey}\n`, 'utf8');

      let failed = false;
      try {
        execFileSync(process.execPath, [scannerPath], {
          cwd: repoRoot,
          encoding: 'utf8',
          stdio: 'pipe',
        });
      } catch (err) {
        failed = true;
        const stderr = (err as { stderr?: string }).stderr ?? '';
        expect(stderr).toContain('AWS Access Key ID');
      }
      expect(failed).toBe(true);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
