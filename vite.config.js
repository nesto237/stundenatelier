import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Zwei Ziele:
//  npm run build           → dist/           (GitHub Pages, echte PWA unter /stundenatelier/)
//  npm run build:artifact  → dist-artifact/  (eine einzige HTML-Datei für die Claude-Vorschau)
const PWA_HEAD = `<link rel="manifest" href="./manifest.webmanifest" />
<link rel="icon" type="image/png" sizes="192x192" href="./icons/icon-192.png" />
<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-title" content="Stundenatelier" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />`;

export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact';
  return {
    base: artifact ? './' : '/stundenatelier/',
    define: { 'import.meta.env.VITE_TARGET': JSON.stringify(artifact ? 'artifact' : 'pwa') },
    publicDir: artifact ? false : 'public',
    plugins: [
      { name: 'pwa-head', transformIndexHtml: (html) => html.replace('<!--pwa-->', artifact ? '' : PWA_HEAD) },
      ...(artifact ? [viteSingleFile()] : []),
    ],
    build: { outDir: artifact ? 'dist-artifact' : 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2500 },
  };
});
