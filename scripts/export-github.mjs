import fs from 'fs';
import path from 'path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const outDirs = [path.join(root, 'github-pages'), path.join(root, 'docs')];

if (!fs.existsSync(distDir)) {
  console.error('Missing dist/. Run npm run build first.');
  process.exit(1);
}

let html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');

// Remove the GitHub root-fallback redirect script from the standalone bundle
html = html.replace(
  /<script>\s*\/\/ Nếu repo được deploy trực tiếp[\s\S]*?<\/script>\s*/g,
  ''
);

// Inline local Vite stylesheet links (only ./assets/...)
html = html.replace(
  /<link\s+rel="stylesheet"[^>]*href="(\.?\/assets\/[^"]+)"[^>]*>/g,
  (match, href) => {
    const rel = href.replace(/^\.\//, '').replace(/^\//, '');
    const filePath = path.join(distDir, rel);
    if (!fs.existsSync(filePath)) return match;
    const css = fs.readFileSync(filePath, 'utf8');
    return `<style>${css}</style>`;
  }
);

// Extract & inline local Vite module scripts (only ./assets/...)
const inlinedScripts = [];
html = html.replace(
  /<script\s+type="module"[^>]*src="(\.?\/assets\/[^"]+)"[^>]*><\/script>\s*/g,
  (match, src) => {
    const rel = src.replace(/^\.\//, '').replace(/^\//, '');
    const filePath = path.join(distDir, rel);
    if (!fs.existsSync(filePath)) return match;
    const js = fs
      .readFileSync(filePath, 'utf8')
      .replace(/<\/script>/gi, '<\\/script>');
    inlinedScripts.push(`<script type="module">${js}</script>`);
    return '';
  }
);

if (inlinedScripts.length) {
  html = html.replace('</body>', () => `${inlinedScripts.join('\n')}\n  </body>`);
}

const exportedAssets = [
  'config.js',
  'icon.png',
  'icon-192.png',
  'apple-touch-icon.png',
  'favicon.svg',
  'favicon-32x32.png',
  'favicon-16x16.png',
  'og-image.png',
  'manifest.webmanifest',
  'Code.gs',
];

for (const outDir of outDirs) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
  for (const asset of exportedAssets) {
    const srcPath = path.join(root, 'public', asset);
    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, path.join(outDir, asset));
    }
  }
}

console.log(
  `Exported ready-to-upload GitHub Pages bundle to /github-pages and /docs (${exportedAssets.join(', ')})`
);
