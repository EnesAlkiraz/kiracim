import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const indexPath = path.join(dist, 'index.html');
const publicDir = path.join(root, 'public');

function copyIfPresent(from, to) {
  if (!existsSync(from)) return;
  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(from, to);
}

copyIfPresent(path.join(publicDir, 'manifest.json'), path.join(dist, 'manifest.json'));
copyIfPresent(path.join(publicDir, 'favicon.png'), path.join(dist, 'favicon.png'));
copyIfPresent(path.join(publicDir, 'apple-touch-icon.png'), path.join(dist, 'apple-touch-icon.png'));
copyIfPresent(path.join(publicDir, 'assets', 'icon-192.png'), path.join(dist, 'assets', 'icon-192.png'));
copyIfPresent(path.join(publicDir, 'assets', 'icon-512.png'), path.join(dist, 'assets', 'icon-512.png'));
copyIfPresent(path.join(publicDir, 'assets', 'icon.png'), path.join(dist, 'assets', 'icon.png'));
copyIfPresent(path.join(root, 'assets', 'favicon.png'), path.join(dist, 'favicon.png'));
copyIfPresent(path.join(root, 'assets', 'apple-touch-icon.png'), path.join(dist, 'apple-touch-icon.png'));
copyIfPresent(path.join(root, 'assets', 'icon.png'), path.join(dist, 'assets', 'icon.png'));

const pwaHead = [
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, shrink-to-fit=no" />',
  '<meta name="theme-color" content="#0b1220" />',
  '<meta name="background-color" content="#0b1220" />',
  '<link rel="manifest" href="/manifest.json" />',
  '<link rel="icon" type="image/png" href="/favicon.png" />',
  '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
  '<meta name="apple-mobile-web-app-title" content="Kiracım" />',
  '<style id="kiracim-pwa">html,body{background-color:#0b1220;}</style>',
].join('\n');

let html = readFileSync(indexPath, 'utf8');
html = html.replace(/<meta name="viewport"[^>]*>/i, '');
html = html.replace(/<meta name="theme-color"[^>]*>/gi, '');
html = html.replace(/<link rel="manifest"[^>]*>/gi, '');
html = html.replace(/<link rel="apple-touch-icon"[^>]*>/gi, '');
html = html.replace(/<link rel="icon"[^>]*>/gi, '');
html = html.replace(/<meta name="apple-mobile-web-app-capable"[^>]*>/gi, '');
html = html.replace(/<meta name="mobile-web-app-capable"[^>]*>/gi, '');
html = html.replace(/<meta name="apple-mobile-web-app-status-bar-style"[^>]*>/gi, '');
html = html.replace(/<meta name="apple-mobile-web-app-title"[^>]*>/gi, '');
html = html.replace(/<style id="kiracim-pwa">[\s\S]*?<\/style>/i, '');
html = html.replace('</head>', `${pwaHead}\n</head>`);
writeFileSync(indexPath, html);
