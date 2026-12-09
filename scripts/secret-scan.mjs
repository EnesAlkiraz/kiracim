import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SECRET_PATTERNS = [
  { name: 'AWS Access Key ID', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'Private Key Block', regex: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g },
  { name: 'GitHub Token', regex: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g },
  { name: 'Stripe Live Key', regex: /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/g },
  { name: 'Slack Token', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  {
    name: 'Hardcoded Secret Assignment',
    regex:
      /\b(?:JWT_ACCESS_SECRET|APP_ENCRYPTION_KEY|S3_SECRET_KEY|DATABASE_URL)\s*=\s*(?!CHANGE_ME|0{32,}|postgresql:\/\/kiracim_app:CHANGE_ME|postgresql:\/\/kiracim_admin:CHANGE_ME)['"]?[A-Za-z0-9+/=_-]{24,}['"]?/g,
  },
];

const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.expo', 'coverage']);
const IGNORE_FILES = new Set(['package-lock.json', 'sbom.json', 'scripts/secret-scan.mjs']);

function walkFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    if (IGNORE_DIRS.has(entry)) continue;
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (stat.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

function getStagedFiles() {
  const output = execSync('git diff --cached --name-only --diff-filter=ACM', {
    encoding: 'utf8',
  });
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const args = process.argv.slice(2);
const stagedOnly = args.includes('--staged');
const rootDir = process.cwd();

const filesToScan = stagedOnly
  ? getStagedFiles().map((rel) => join(rootDir, rel))
  : walkFiles(rootDir);

const findings = [];

for (const filePath of filesToScan) {
  const relPath = relative(rootDir, filePath).replace(/\\/g, '/');
  if (IGNORE_FILES.has(relPath)) continue;
  if (/\.(png|jpg|jpeg|gif|ico|pdf|woff2?|ttf|lock)$/i.test(relPath)) continue;

  let content;
  try {
    content = readFileSync(filePath, 'utf8');
  } catch {
    continue;
  }

  for (const pattern of SECRET_PATTERNS) {
    pattern.regex.lastIndex = 0;
    if (pattern.regex.test(content)) {
      findings.push({ file: relPath, rule: pattern.name });
    }
  }
}

if (findings.length > 0) {
  console.error('Gizli anahtar / kimlik bilgisi şüphesi tespit edildi:');
  for (const finding of findings) {
    console.error(`  - ${finding.file}: ${finding.rule}`);
  }
  process.exit(1);
}

console.log(`Secret taraması temiz (${filesToScan.length} dosya tarandı).`);
