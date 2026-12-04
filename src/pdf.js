// Lädt pdf.js erst bei Bedarf (Import / Vorschau), damit der Start schnell bleibt.
import { IS_ARTIFACT } from './config.js';

let pdfjsPromise;
export function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      if (IS_ARTIFACT) {
        // In der Claude-Vorschau gibt es nur eine Datei: Worker als Blob starten.
        const { default: src } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?raw');
        const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        pdfjs.GlobalWorkerOptions.workerPort = new Worker(url, { type: 'module' });
      } else {
        const { default: url } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
        pdfjs.GlobalWorkerOptions.workerSrc = url;
      }
      return pdfjs;
    })().catch((e) => { pdfjsPromise = null; throw e; });
  }
  return pdfjsPromise;
}

export async function renderPdf(bytes, container) {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  container.innerHTML = '';
  const width = container.clientWidth || 600;
  const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: (width / base.width) * ratio });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    canvas.style.width = '100%';
    canvas.setAttribute('aria-label', `PDF-Seite ${p}`);
    container.appendChild(canvas);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  }
  await doc.destroy();
}
