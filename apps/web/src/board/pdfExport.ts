/**
 * A minimal PDF writer: one JPEG image per page, filling it. No dependency.
 *
 * Why raster pages: slides are drawn by the editor's own canvas renderer, so what is in the PDF is
 * exactly what is on screen, fonts included. The trade-off is that text in the PDF is an image (not
 * selectable or searchable). The slide text is still real text in the SVG and JSON exports.
 */
export interface PdfPage {
  jpeg: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
  widthPt: number;
  heightPt: number;
}

const enc = new TextEncoder();
const num = (n: number): string => String(Math.round(n * 100) / 100);

export function buildPdf(pages: readonly PdfPage[]): Uint8Array {
  if (pages.length === 0) throw new Error('A PDF needs at least one page.');
  const chunks: Uint8Array[] = [];
  const offsets: number[] = []; // offsets[i] = byte offset of object i+1
  let length = 0;
  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const beginObject = (n: number) => {
    offsets[n - 1] = length;
    push(`${n} 0 obj\n`);
  };

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // binary marker comment

  // 1 = catalog, 2 = pages, then per page: page, content, image
  const pageObj = (i: number) => 3 + i * 3;
  beginObject(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  beginObject(2);
  push(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] >>\nendobj\n`,
  );

  pages.forEach((p, i) => {
    const pageN = pageObj(i);
    const contentN = pageN + 1;
    const imageN = pageN + 2;
    beginObject(pageN);
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.widthPt)} ${num(p.heightPt)}] ` +
        `/Resources << /XObject << /Im0 ${imageN} 0 R >> >> /Contents ${contentN} 0 R >>\nendobj\n`,
    );
    const content = `q ${num(p.widthPt)} 0 0 ${num(p.heightPt)} 0 0 cm /Im0 Do Q\n`;
    beginObject(contentN);
    push(`<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);
    beginObject(imageN);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${p.pixelWidth} /Height ${p.pixelHeight} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`,
    );
    push(p.jpeg);
    push('\nendstream\nendobj\n');
  });

  const count = offsets.length + 1;
  const xrefAt = length;
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, '0')} 00000 n \n`;
  push(xref);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
