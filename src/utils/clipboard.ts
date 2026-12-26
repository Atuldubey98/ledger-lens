import type { ColumnMeta, DataRow } from '../types/api';

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function escapeTsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  return raw.replace(/[\t\n\r]+/g, ' ');
}

export function rowsToDelimited(
  columns: ColumnMeta[],
  rows: DataRow[],
  delimiter: 'csv' | 'tsv'
): string {
  const sep = delimiter === 'csv' ? ',' : '\t';
  const escaper = delimiter === 'csv' ? escapeCsvCell : escapeTsvCell;
  const header = columns.map((col) => escaper(col.label)).join(sep);
  const body = rows.map((row) =>
    columns.map((col) => escaper(row[col.key])).join(sep)
  );
  return [header, ...body].join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return fallbackCopyText(text);
    }
  }
  return fallbackCopyText(text);
}

function fallbackCopyText(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let success = false;
  try {
    success = document.execCommand('copy');
  } catch {
    success = false;
  }
  document.body.removeChild(textarea);
  return success;
}

export async function copyChartSvgAsPng(
  container: HTMLElement | null,
  title = 'ledgerlens-chart'
): Promise<'copied' | 'downloaded' | 'failed'> {
  if (!container) {
    return 'failed';
  }

  const svgElement = container.querySelector('svg.recharts-surface');
  if (!svgElement) {
    return 'failed';
  }

  const rect = svgElement.getBoundingClientRect();
  const width = Math.max(Math.round(rect.width), 320);
  const height = Math.max(Math.round(rect.height), 220);

  const cloned = svgElement.cloneNode(true) as SVGSVGElement;
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('width', String(width));
  cloned.setAttribute('height', String(height));
  cloned.setAttribute('viewBox', cloned.getAttribute('viewBox') ?? `0 0 ${width} ${height}`);

  const serialized = new XMLSerializer().serializeToString(cloned);
  const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to load serialized SVG'));
      img.src = objectUrl;
    });

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return 'failed';
    }

    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    );

    if (!pngBlob) {
      return 'failed';
    }

    if (
      typeof ClipboardItem !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function'
    ) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        return 'copied';
      } catch {
        triggerPngDownload(pngBlob, title);
        return 'downloaded';
      }
    }

    triggerPngDownload(pngBlob, title);
    return 'downloaded';
  } catch {
    return 'failed';
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function triggerPngDownload(blob: Blob, title: string): void {
  const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
