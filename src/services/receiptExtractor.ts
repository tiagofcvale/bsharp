export type ReceiptInputKind = 'text' | 'pdf' | 'image';

export interface ReceiptExtractionProgress {
  stage: 'reading' | 'pdf' | 'preprocessing' | 'ocr';
  progress: number; // 0..1
  label: string;
}

export interface ReceiptExtractionResult {
  rawText: string;
  kind: ReceiptInputKind;
  fileName?: string;
}

export function detectReceiptFileKind(
  file: Pick<File, 'name' | 'type'>,
): ReceiptInputKind {
  const lowerName = file.name.toLowerCase();
  const lowerType = file.type.toLowerCase();
  if (lowerName.endsWith('.pdf') || lowerType === 'application/pdf') {
    return 'pdf';
  }
  if (
    lowerType.startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp|heic|heif)$/.test(lowerName)
  ) {
    return 'image';
  }
  return 'text';
}

interface PositionedTextToken {
  str: string;
  x: number;
  y: number;
}

/**
 * Groups PDF.js text items by vertical row (`y` within 3pt tolerance)
 * and sorts left-to-right by `x` so multi-column receipt lines stay intact.
 */
export function reconstructPdfLines(tokens: readonly PositionedTextToken[]): string {
  const clean = tokens.filter((t) => t.str.trim().length > 0);
  if (clean.length === 0) return '';

  // PDF y-axis grows upward, so higher y comes earlier on the page
  const sorted = [...clean].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PositionedTextToken[][] = [];

  for (const token of sorted) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - token.y) <= 3.5) {
      lastRow.push(token);
    } else {
      rows.push([token]);
    }
  }

  return rows
    .map((row) =>
      row
        .sort((a, b) => a.x - b.x)
        .map((t) => t.str.trim())
        .join(' '),
    )
    .join('\n');
}

async function extractTextFromPdfFile(
  file: File,
  onProgress?: (info: ReceiptExtractionProgress) => void,
): Promise<string> {
  onProgress?.({ stage: 'pdf', progress: 0.15, label: 'Loading PDF reader…' });
  const [pdfjs, buffer] = await Promise.all([
    import('pdfjs-dist'),
    file.arrayBuffer(),
  ]);

  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();
  }

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    onProgress?.({
      stage: 'pdf',
      progress: 0.2 + (pageNum / pdf.numPages) * 0.75,
      label: `Reading PDF page ${pageNum} of ${pdf.numPages}…`,
    });
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const tokens: PositionedTextToken[] = [];

    for (const item of textContent.items) {
      if ('str' in item && typeof item.str === 'string' && Array.isArray(item.transform)) {
        tokens.push({
          str: item.str,
          x: Number(item.transform[4]) || 0,
          y: Number(item.transform[5]) || 0,
        });
      }
    }

    const pageLines = reconstructPdfLines(tokens);
    if (pageLines) {
      pageTexts.push(pageLines);
    }
  }

  return pageTexts.join('\n');
}

async function preprocessReceiptImage(file: File): Promise<Blob | File> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const maxWidth = 1600;
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    // Grayscale + gentle contrast boost for thermal receipt paper
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const contrast = 1.35;
    const intercept = 128 * (1 - contrast);

    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const boosted = Math.max(0, Math.min(255, Math.round(lum * contrast + intercept)));
      data[i] = boosted;
      data[i + 1] = boosted;
      data[i + 2] = boosted;
    }
    ctx.putImageData(imageData, 0, 0);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    return blob ?? file;
  } catch {
    return file;
  }
}

async function extractTextFromReceiptImage(
  file: File,
  onProgress?: (info: ReceiptExtractionProgress) => void,
): Promise<string> {
  onProgress?.({
    stage: 'preprocessing',
    progress: 0.1,
    label: 'Enhancing receipt image…',
  });
  const prepared = await preprocessReceiptImage(file);

  onProgress?.({
    stage: 'ocr',
    progress: 0.2,
    label: 'Loading offline OCR engine…',
  });
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(['por', 'eng'], undefined, {
    logger: (msg) => {
      if (typeof msg.progress === 'number') {
        onProgress?.({
          stage: 'ocr',
          progress: 0.2 + msg.progress * 0.78,
          label:
            msg.status === 'recognizing text'
              ? `Reading receipt text (${Math.round(msg.progress * 100)}%)…`
              : 'Preparing OCR model…',
        });
      }
    },
  });

  try {
    const result = await worker.recognize(prepared);
    return result.data.text ?? '';
  } finally {
    await worker.terminate();
  }
}

/**
 * Extracts raw text lines from a digital receipt (`.txt`, `.pdf`, or photo image)
 * 100% locally in the browser using lazy-loaded `pdfjs-dist` or `tesseract.js`.
 */
export async function extractReceiptTextFromFile(
  file: File,
  onProgress?: (info: ReceiptExtractionProgress) => void,
): Promise<ReceiptExtractionResult> {
  const kind = detectReceiptFileKind(file);

  if (kind === 'text') {
    onProgress?.({ stage: 'reading', progress: 0.5, label: 'Reading text file…' });
    const rawText = await file.text();
    onProgress?.({ stage: 'reading', progress: 1, label: 'Done' });
    return { rawText, kind, fileName: file.name };
  }

  if (kind === 'pdf') {
    const rawText = await extractTextFromPdfFile(file, onProgress);
    onProgress?.({ stage: 'pdf', progress: 1, label: 'Done' });
    return { rawText, kind, fileName: file.name };
  }

  const rawText = await extractTextFromReceiptImage(file, onProgress);
  onProgress?.({ stage: 'ocr', progress: 1, label: 'Done' });
  return { rawText, kind, fileName: file.name };
}
