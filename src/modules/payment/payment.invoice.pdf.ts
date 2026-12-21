import type { InvoiceData } from './payment.interface.js';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 44;
const MARGIN_TOP = 34;
const MARGIN_BOTTOM = 58;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

type Rgb = [number, number, number];
type TextAlign = 'left' | 'center' | 'right';

const COLORS = {
  teal: [13, 148, 136] as Rgb,
  tealDark: [15, 118, 110] as Rgb,
  tealSoft: [240, 253, 250] as Rgb,
  emerald: [5, 150, 105] as Rgb,
  emeraldDark: [4, 120, 87] as Rgb,
  emeraldSoft: [236, 253, 245] as Rgb,
  slate900: [15, 23, 42] as Rgb,
  slate700: [51, 65, 85] as Rgb,
  slate600: [71, 85, 105] as Rgb,
  slate500: [100, 116, 139] as Rgb,
  slate200: [226, 232, 240] as Rgb,
  slate50: [248, 250, 252] as Rgb,
  white: [255, 255, 255] as Rgb,
};

const HELVETICA_WIDTHS: Record<string, number> = {
  ' ': 278,
  '!': 278,
  '"': 355,
  '#': 556,
  $: 556,
  '%': 889,
  '&': 667,
  "'": 191,
  '(': 333,
  ')': 333,
  '*': 389,
  '+': 584,
  ',': 278,
  '-': 333,
  '.': 278,
  '/': 278,
  ':': 278,
  ';': 278,
  '<': 584,
  '=': 584,
  '>': 584,
  '?': 556,
  '@': 1015,
  A: 667,
  B: 667,
  C: 722,
  D: 722,
  E: 667,
  F: 611,
  G: 778,
  H: 722,
  I: 278,
  J: 500,
  K: 667,
  L: 556,
  M: 833,
  N: 722,
  O: 778,
  P: 667,
  Q: 778,
  R: 722,
  S: 667,
  T: 611,
  U: 722,
  V: 667,
  W: 944,
  X: 667,
  Y: 667,
  Z: 611,
  '[': 278,
  '\\': 278,
  ']': 278,
  '^': 469,
  _: 556,
  '`': 333,
  a: 556,
  b: 556,
  c: 500,
  d: 556,
  e: 556,
  f: 278,
  g: 556,
  h: 556,
  i: 222,
  j: 222,
  k: 500,
  l: 222,
  m: 833,
  n: 556,
  o: 556,
  p: 556,
  q: 556,
  r: 333,
  s: 500,
  t: 278,
  u: 556,
  v: 500,
  w: 722,
  x: 500,
  y: 500,
  z: 500,
  '{': 334,
  '|': 260,
  '}': 334,
  '~': 584,
};

const HELVETICA_BOLD_OVERRIDES: Record<string, number> = {
  ' ': 278,
  '&': 722,
  '%': 889,
  '@': 975,
  A: 722,
  B: 722,
  C: 722,
  D: 722,
  E: 667,
  F: 611,
  G: 778,
  H: 722,
  I: 278,
  J: 556,
  K: 722,
  L: 611,
  M: 833,
  N: 722,
  O: 778,
  P: 667,
  Q: 778,
  R: 722,
  S: 667,
  T: 611,
  U: 722,
  V: 667,
  W: 944,
  X: 667,
  Y: 667,
  Z: 611,
  a: 556,
  b: 611,
  c: 556,
  d: 611,
  e: 556,
  f: 333,
  g: 611,
  h: 611,
  i: 278,
  j: 278,
  k: 556,
  l: 278,
  m: 889,
  n: 611,
  o: 611,
  p: 611,
  q: 611,
  r: 389,
  s: 556,
  t: 333,
  u: 611,
  v: 556,
  w: 778,
  x: 556,
  y: 556,
  z: 500,
};

const sanitizePdfText = (value: string): string => {
  return String(value ?? '')
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\t/g, '    ')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
};

const escapePdfText = (value: string): string => {
  let result = '';

  for (const char of sanitizePdfText(value)) {
    const code = char.charCodeAt(0);

    if (char === '\\' || char === '(' || char === ')') {
      result += `\\${char}`;
    } else if (code >= 32 && code <= 126) {
      result += char;
    } else if (code >= 160 && code <= 255) {
      result += `\\${code.toString(8).padStart(3, '0')}`;
    } else {
      result += ' ';
    }
  }

  return result;
};

const charWidth = (char: string, bold: boolean): number => {
  if (bold && HELVETICA_BOLD_OVERRIDES[char] !== undefined) {
    return HELVETICA_BOLD_OVERRIDES[char];
  }
  if (HELVETICA_WIDTHS[char] !== undefined) {
    return HELVETICA_WIDTHS[char];
  }
  return 556;
};

const measureText = (text: string, fontSize: number, bold: boolean): number => {
  let width = 0;
  for (const char of sanitizePdfText(text)) {
    width += charWidth(char, bold);
  }
  return (width / 1000) * fontSize;
};

const wrapText = (
  text: string,
  maxWidth: number,
  fontSize: number,
  bold: boolean,
): string[] => {
  const source = String(text ?? '').replace(/\r\n|\r/g, '\n');
  const paragraphs = source.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const cleanParagraph = sanitizePdfText(paragraph);
    const words = cleanParagraph.trim().split(/\s+/).filter(Boolean);

    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;

      if (measureText(candidate, fontSize, bold) <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
        current = '';
      }

      if (measureText(word, fontSize, bold) <= maxWidth) {
        current = word;
        continue;
      }

      let chunk = '';
      for (const char of word) {
        if (
          chunk &&
          measureText(`${chunk}${char}`, fontSize, bold) > maxWidth
        ) {
          lines.push(chunk);
          chunk = char;
        } else {
          chunk += char;
        }
      }
      current = chunk;
    }

    if (current) {
      lines.push(current);
    }
  }

  return lines.length > 0 ? lines : [''];
};

const formatRgb = (color: Rgb): string =>
  color.map((component) => (component / 255).toFixed(3)).join(' ');

const textOp = (
  text: string,
  x: number,
  baselineY: number,
  fontSize: number,
  bold: boolean,
  color: Rgb,
  align: TextAlign = 'left',
): string => {
  const safeText = sanitizePdfText(text);
  const width = measureText(safeText, fontSize, bold);
  let drawX = x;

  if (align === 'right') {
    drawX = x - width;
  } else if (align === 'center') {
    drawX = x - width / 2;
  }

  return `BT /${bold ? 'F2' : 'F1'} ${fontSize} Tf ${formatRgb(color)} rg ${drawX.toFixed(2)} ${baselineY.toFixed(2)} Td (${escapePdfText(safeText)}) Tj ET`;
};

class PdfCanvas {
  private pages: string[][] = [];
  private current: string[] = [];
  y = MARGIN_TOP;

  constructor(private readonly footerText: string) {
    this.addPage();
  }

  addPage(): void {
    this.current = [];
    this.pages.push(this.current);
    this.y = MARGIN_TOP;
  }

  hasRoom(height: number): boolean {
    return this.y + height <= PAGE_HEIGHT - MARGIN_BOTTOM;
  }

  rect(
    x: number,
    yTop: number,
    width: number,
    height: number,
    fill?: Rgb,
    stroke?: Rgb,
    lineWidth = 0.6,
  ): void {
    const bottom = PAGE_HEIGHT - yTop - height;
    const ops: string[] = [];

    if (fill) {
      ops.push(`${formatRgb(fill)} rg`);
    }
    if (stroke) {
      ops.push(`${formatRgb(stroke)} RG ${lineWidth} w`);
    }

    ops.push(
      `${x.toFixed(2)} ${bottom.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re`,
    );
    ops.push(fill && stroke ? 'B' : fill ? 'f' : 'S');
    this.current.push(`q ${ops.join(' ')} Q`);
  }

  line(
    x1: number,
    y1Top: number,
    x2: number,
    y2Top: number,
    color: Rgb,
    lineWidth = 0.6,
  ): void {
    const y1 = PAGE_HEIGHT - y1Top;
    const y2 = PAGE_HEIGHT - y2Top;
    this.current.push(
      `q ${formatRgb(color)} RG ${lineWidth} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`,
    );
  }

  text(
    content: string,
    x: number,
    yTop: number,
    fontSize = 10,
    bold = false,
    color: Rgb = COLORS.slate900,
    align: TextAlign = 'left',
  ): void {
    const baselineY = PAGE_HEIGHT - yTop - fontSize * 0.8;
    this.current.push(
      textOp(content, x, baselineY, fontSize, bold, color, align),
    );
  }

  toBuffer(): Buffer {
    const totalPages = this.pages.length;
    const pageContents = this.pages.map((ops, index) => {
      const footerLineY = 40;
      const footerBaseline = 26;
      const footerOps = [
        `q ${formatRgb(COLORS.slate200)} RG 0.6 w ${MARGIN_X} ${footerLineY + 16} m ${(PAGE_WIDTH - MARGIN_X).toFixed(2)} ${footerLineY + 16} l S Q`,
        textOp(
          this.footerText,
          MARGIN_X,
          footerBaseline,
          7.5,
          false,
          COLORS.slate500,
          'left',
        ),
        textOp(
          `Page ${index + 1} of ${totalPages}`,
          PAGE_WIDTH - MARGIN_X,
          footerBaseline,
          7.5,
          false,
          COLORS.slate500,
          'right',
        ),
      ];

      return [...ops, ...footerOps].join('\n');
    });

    const objects: string[] = [];
    const pageObjectIds = pageContents.map((_, index) => 5 + index * 2);

    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[2] =
      `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] ` +
      `/Count ${totalPages} >>`;
    objects[3] =
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[4] =
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

    pageContents.forEach((content, index) => {
      const pageId = 5 + index * 2;
      const contentId = pageId + 1;
      const length = Buffer.byteLength(content, 'latin1');

      objects[pageId] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
      objects[contentId] =
        `<< /Length ${length} >>\nstream\n${content}\nendstream`;
    });

    const chunks: Buffer[] = [];
    const header = Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1');
    chunks.push(header);
    let offset = header.length;
    const offsets: number[] = [];

    for (let id = 1; id < objects.length; id += 1) {
      offsets[id] = offset;
      const objectBuffer = Buffer.from(
        `${id} 0 obj\n${objects[id]}\nendobj\n`,
        'latin1',
      );
      chunks.push(objectBuffer);
      offset += objectBuffer.length;
    }

    const xrefOffset = offset;
    let xref = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;

    for (let id = 1; id < objects.length; id += 1) {
      xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
    }

    xref +=
      `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\n` +
      `startxref\n${xrefOffset}\n%%EOF\n`;
    chunks.push(Buffer.from(xref, 'latin1'));

    return Buffer.concat(chunks);
  }
}

const formatDisplayDate = (value?: string | Date | null): string => {
  if (!value) {
    return 'Not available';
  }

  const raw = typeof value === 'string' ? value.trim() : value.toISOString();
  if (!raw) {
    return 'Not available';
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [year, month, day] = raw.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      });
    }
  }

  const date = value instanceof Date ? value : new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return raw;
  }

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

const formatDateTime = (value?: string | Date | null): string => {
  if (!value) {
    return 'Not available';
  }

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  });
};

const formatTime = (value?: string | null): string => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value?.trim() ?? '');
  if (!match) {
    return value?.trim() || 'Not available';
  }

  const hour = Number(match[1]);
  const minute = match[2];
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${minute} ${period}`;
};

const formatMoney = (amount: number, currency: string): string => {
  const safeAmount =
    typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  const formatted = safeAmount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const code = (currency || 'usd').toUpperCase();
  return code === 'USD' ? `$${formatted}` : `${code} ${formatted}`;
};

const drawSectionTitle = (canvas: PdfCanvas, title: string): void => {
  canvas.rect(MARGIN_X, canvas.y + 1.5, 3, 9, COLORS.teal);
  canvas.text(
    title.toUpperCase(),
    MARGIN_X + 9,
    canvas.y,
    8.5,
    true,
    COLORS.tealDark,
  );
  canvas.y += 15;
};

const drawContinuationHeader = (
  canvas: PdfCanvas,
  invoice: InvoiceData,
): void => {
  canvas.y = 32;
  canvas.rect(MARGIN_X, canvas.y, 18, 18, COLORS.teal);
  canvas.text('M+', MARGIN_X + 9, canvas.y + 4, 8, true, COLORS.white, 'center');
  canvas.text(
    'MediFlow',
    MARGIN_X + 25,
    canvas.y + 3,
    11,
    true,
    COLORS.tealDark,
  );
  canvas.text(
    `Consultation Invoice ${invoice.invoiceNumber} (continued)`,
    PAGE_WIDTH - MARGIN_X,
    canvas.y + 4,
    8.5,
    false,
    COLORS.slate500,
    'right',
  );
  canvas.y += 28;
  canvas.line(
    MARGIN_X,
    canvas.y,
    PAGE_WIDTH - MARGIN_X,
    canvas.y,
    COLORS.slate200,
    0.8,
  );
  canvas.y += 14;
};

const ensureSpace = (
  canvas: PdfCanvas,
  invoice: InvoiceData,
  height: number,
): void => {
  if (!canvas.hasRoom(height)) {
    canvas.addPage();
    drawContinuationHeader(canvas, invoice);
  }
};

const drawFirstPageHeader = (
  canvas: PdfCanvas,
  invoice: InvoiceData,
): void => {
  canvas.y = 34;
  canvas.rect(MARGIN_X, canvas.y, 34, 34, COLORS.teal);
  canvas.text(
    'M+',
    MARGIN_X + 17,
    canvas.y + 8,
    15,
    true,
    COLORS.white,
    'center',
  );
  canvas.text(
    'MediFlow',
    MARGIN_X + 44,
    canvas.y + 2,
    21,
    true,
    COLORS.tealDark,
  );
  canvas.text(
    'Consultation Invoice',
    MARGIN_X + 44,
    canvas.y + 26,
    8.5,
    false,
    COLORS.slate500,
  );

  const rightX = PAGE_WIDTH - MARGIN_X;
  canvas.text(
    'PAYMENT RECEIPT',
    rightX,
    canvas.y + 1,
    8.5,
    true,
    COLORS.tealDark,
    'right',
  );
  canvas.text(
    `Invoice No: ${invoice.invoiceNumber}`,
    rightX,
    canvas.y + 14,
    9,
    true,
    COLORS.slate900,
    'right',
  );
  canvas.text(
    `Invoice date: ${formatDisplayDate(invoice.invoiceDate)}`,
    rightX,
    canvas.y + 27,
    8,
    false,
    COLORS.slate500,
    'right',
  );

  canvas.y += 48;
  canvas.line(
    MARGIN_X,
    canvas.y,
    PAGE_WIDTH - MARGIN_X,
    canvas.y,
    COLORS.slate200,
    0.8,
  );
  canvas.y += 12;
};

const drawPaymentBanner = (canvas: PdfCanvas, invoice: InvoiceData): void => {
  const height = 54;
  const top = canvas.y;

  canvas.rect(
    MARGIN_X,
    top,
    CONTENT_WIDTH,
    height,
    COLORS.emeraldSoft,
    COLORS.emerald,
    0.6,
  );
  canvas.rect(MARGIN_X, top, 4, height, COLORS.emerald);

  const badgeWidth = 48;
  const badgeX = PAGE_WIDTH - MARGIN_X - 14 - badgeWidth;
  canvas.rect(badgeX, top + 10, badgeWidth, 17, COLORS.emerald);
  canvas.text(
    'PAID',
    badgeX + badgeWidth / 2,
    top + 14.5,
    8.5,
    true,
    COLORS.white,
    'center',
  );

  canvas.text(
    'Payment confirmed',
    MARGIN_X + 16,
    top + 9,
    11.5,
    true,
    COLORS.emeraldDark,
  );
  canvas.text(
    `We received ${formatMoney(invoice.totalPaid, invoice.currency)} via ${invoice.paymentMethod} on ${formatDateTime(invoice.paidAt)}.`,
    MARGIN_X + 16,
    top + 24,
    8.7,
    false,
    COLORS.slate700,
  );
  canvas.text(
    `Appointment ${invoice.appointmentId} is ${invoice.appointmentStatus}. Keep this invoice as your payment receipt.`,
    MARGIN_X + 16,
    top + 37,
    8.2,
    false,
    COLORS.slate600,
  );

  canvas.y = top + height + 14;
};

interface PartyLine {
  text: string;
  fontSize: number;
  bold: boolean;
  color: Rgb;
  gapBefore?: number;
}

const layoutPartyColumn = (
  lines: PartyLine[],
  maxWidth: number,
): { lines: Array<PartyLine & { y: number }>; height: number } => {
  const laidOut: Array<PartyLine & { y: number }> = [];
  let y = 0;

  for (const line of lines) {
    if (line.gapBefore) {
      y += line.gapBefore;
    }
    const wrapped = wrapText(line.text, maxWidth, line.fontSize, line.bold);
    for (const text of wrapped) {
      laidOut.push({ ...line, text, y });
      y += line.fontSize + 3.2;
    }
    y += 2.4;
  }

  return { lines: laidOut, height: y };
};

const drawPartiesCard = (canvas: PdfCanvas, invoice: InvoiceData): void => {
  const doctor = invoice.doctor;
  const padding = 12;
  const gap = 18;
  const columnWidth = (CONTENT_WIDTH - padding * 2 - gap) / 2;
  const leftX = MARGIN_X + padding;
  const rightX = leftX + columnWidth + gap;

  const doctorSubtitle = [doctor?.specialization, doctor?.qualification]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(' · ');
  const doctorRegistration = invoice.doctorId || doctor?.doctorId || 'N/A';

  const leftColumn = layoutPartyColumn(
    [
      {
        text: 'BILLED TO',
        fontSize: 7,
        bold: true,
        color: COLORS.slate500,
      },
      {
        text: invoice.patient.name || 'MediFlow patient',
        fontSize: 9.8,
        bold: true,
        color: COLORS.slate900,
        gapBefore: 2,
      },
      {
        text: invoice.patient.email || 'Email not provided',
        fontSize: 8.2,
        bold: false,
        color: COLORS.slate600,
      },
      ...(invoice.patient.phone
        ? [
            {
              text: invoice.patient.phone,
              fontSize: 8.2,
              bold: false,
              color: COLORS.slate600,
            },
          ]
        : []),
      {
        text: `Patient ID: ${invoice.patient.id}`,
        fontSize: 7.6,
        bold: false,
        color: COLORS.slate500,
        gapBefore: 1,
      },
    ],
    columnWidth,
  );

  const rightColumn = layoutPartyColumn(
    [
      {
        text: 'CONSULTATION PROVIDED BY',
        fontSize: 7,
        bold: true,
        color: COLORS.slate500,
      },
      {
        text: doctor?.name || 'Specialist details unavailable',
        fontSize: 9.8,
        bold: true,
        color: COLORS.slate900,
        gapBefore: 2,
      },
      ...(doctorSubtitle
        ? [
            {
              text: doctorSubtitle,
              fontSize: 8.2,
              bold: false,
              color: COLORS.slate600,
            },
          ]
        : []),
      ...(doctor?.hospital
        ? [
            {
              text: doctor.hospital,
              fontSize: 8.2,
              bold: false,
              color: COLORS.slate600,
            },
          ]
        : []),
      {
        text: `Doctor registration no.: ${doctorRegistration}`,
        fontSize: 8.4,
        bold: true,
        color: COLORS.tealDark,
        gapBefore: 1,
      },
    ],
    columnWidth,
  );

  const cardHeight =
    Math.max(leftColumn.height, rightColumn.height) + padding * 2;
  ensureSpace(canvas, invoice, cardHeight + 14);
  const top = canvas.y;

  canvas.rect(
    MARGIN_X,
    top,
    CONTENT_WIDTH,
    cardHeight,
    COLORS.slate50,
    COLORS.slate200,
    0.5,
  );
  canvas.line(
    MARGIN_X + CONTENT_WIDTH / 2,
    top + 8,
    MARGIN_X + CONTENT_WIDTH / 2,
    top + cardHeight - 8,
    COLORS.slate200,
    0.5,
  );

  for (const line of leftColumn.lines) {
    canvas.text(
      line.text,
      leftX,
      top + padding + line.y,
      line.fontSize,
      line.bold,
      line.color,
    );
  }
  for (const line of rightColumn.lines) {
    canvas.text(
      line.text,
      rightX,
      top + padding + line.y,
      line.fontSize,
      line.bold,
      line.color,
    );
  }

  canvas.y = top + cardHeight + 16;
};

const drawKeyValueSection = (
  canvas: PdfCanvas,
  invoice: InvoiceData,
  title: string,
  items: Array<[string, string]>,
): void => {
  const columns = items.length <= 1 ? 1 : 2;
  const cellWidth = CONTENT_WIDTH / columns;
  const rows: Array<Array<[string, string]>> = [];

  for (let index = 0; index < items.length; index += columns) {
    rows.push(items.slice(index, index + columns));
  }

  const lineHeight = 11.2;
  const layouts = rows.map((row) => {
    const cells = row.map(([label, value]) => ({
      label,
      lines: wrapText(value || '-', cellWidth - 16, 8.7, true),
    }));
    const maxLines = Math.max(1, ...cells.map((cell) => cell.lines.length));
    return { cells, height: 19 + maxLines * lineHeight };
  });

  const cardHeight = layouts.reduce((sum, row) => sum + row.height, 0);
  ensureSpace(canvas, invoice, 15 + cardHeight + 14);
  drawSectionTitle(canvas, title);

  const top = canvas.y;
  canvas.rect(
    MARGIN_X,
    top,
    CONTENT_WIDTH,
    cardHeight,
    COLORS.white,
    COLORS.slate200,
    0.5,
  );

  let y = top;
  layouts.forEach((row, rowIndex) => {
    row.cells.forEach((cell, columnIndex) => {
      const x = MARGIN_X + columnIndex * cellWidth + 8;
      canvas.text(
        cell.label.toUpperCase(),
        x,
        y + 6,
        6.8,
        true,
        COLORS.slate500,
      );
      let valueY = y + 16;
      for (const line of cell.lines) {
        canvas.text(line, x, valueY, 8.7, true, COLORS.slate900);
        valueY += lineHeight;
      }

      if (columnIndex < row.cells.length - 1) {
        const dividerX = MARGIN_X + (columnIndex + 1) * cellWidth;
        canvas.line(
          dividerX,
          y + 5,
          dividerX,
          y + row.height - 5,
          COLORS.slate200,
          0.4,
        );
      }
    });

    y += row.height;
    if (rowIndex < layouts.length - 1) {
      canvas.line(
        MARGIN_X + 1,
        y,
        PAGE_WIDTH - MARGIN_X - 1,
        y,
        COLORS.slate200,
        0.4,
      );
    }
  });

  canvas.y = top + cardHeight + 14;
};

interface FeeRow {
  description: string;
  amount: string;
  bold?: boolean;
  background?: Rgb;
}

const drawFeeRow = (
  canvas: PdfCanvas,
  invoice: InvoiceData,
  row: FeeRow,
): void => {
  const descriptionWidth = CONTENT_WIDTH - 150;
  const lines = wrapText(row.description, descriptionWidth, 8.7, false);
  const rowHeight = Math.max(24, lines.length * 11.2 + 10);

  if (!canvas.hasRoom(rowHeight)) {
    canvas.addPage();
    drawContinuationHeader(canvas, invoice);
    drawSectionTitle(canvas, 'Fee breakdown (continued)');
  }

  const top = canvas.y;
  canvas.rect(
    MARGIN_X,
    top,
    CONTENT_WIDTH,
    rowHeight,
    row.background,
    COLORS.slate200,
    0.5,
  );

  let lineY = top + 7;
  for (const line of lines) {
    canvas.text(
      line,
      MARGIN_X + 8,
      lineY,
      8.7,
      row.bold === true,
      COLORS.slate900,
    );
    lineY += 11.2;
  }

  canvas.text(
    row.amount,
    PAGE_WIDTH - MARGIN_X - 8,
    top + 7,
    row.bold ? 9.7 : 8.7,
    row.bold === true,
    COLORS.slate900,
    'right',
  );

  canvas.y = top + rowHeight;
};

const drawFeeSection = (canvas: PdfCanvas, invoice: InvoiceData): void => {
  ensureSpace(canvas, invoice, 15 + 20 + 24 * 3);
  drawSectionTitle(canvas, 'Fee breakdown');

  const headerHeight = 20;
  canvas.rect(
    MARGIN_X,
    canvas.y,
    CONTENT_WIDTH,
    headerHeight,
    COLORS.tealDark,
  );
  canvas.text(
    'DESCRIPTION',
    MARGIN_X + 8,
    canvas.y + 6,
    7.5,
    true,
    COLORS.white,
  );
  canvas.text(
    'AMOUNT',
    PAGE_WIDTH - MARGIN_X - 8,
    canvas.y + 6,
    7.5,
    true,
    COLORS.white,
    'right',
  );
  canvas.y += headerHeight;

  const doctorName = invoice.doctor?.name?.trim() || 'Specialist';
  const specialization = invoice.doctor?.specialization?.trim();
  const feeLabel = specialization
    ? `Consultation fee - ${doctorName} (${specialization})`
    : `Consultation fee - ${doctorName}`;

  const rows: FeeRow[] = [
    {
      description: feeLabel,
      amount: formatMoney(invoice.consultationFee, invoice.currency),
    },
  ];

  const difference =
    Math.round((invoice.totalPaid - invoice.consultationFee) * 100) / 100;
  if (difference > 0.005) {
    rows.push({
      description: 'Additional charges / adjustment',
      amount: formatMoney(difference, invoice.currency),
    });
  } else if (difference < -0.005) {
    rows.push({
      description: 'Discount / adjustment',
      amount: `-${formatMoney(Math.abs(difference), invoice.currency)}`,
    });
  } else {
    rows.push({
      description: 'Additional charges',
      amount: formatMoney(0, invoice.currency),
    });
  }

  rows.push({
    description: 'Total paid',
    amount: formatMoney(invoice.totalPaid, invoice.currency),
    bold: true,
    background: COLORS.tealSoft,
  });

  rows.forEach((row) => {
    drawFeeRow(canvas, invoice, row);
  });

  canvas.y += 14;
};

const drawFooterNote = (canvas: PdfCanvas, invoice: InvoiceData): void => {
  const note =
    'This invoice confirms a successful payment processed securely via Stripe. Please keep it for your records. Thank you for choosing MediFlow.';
  const lines = wrapText(note, CONTENT_WIDTH, 8, false);
  const needed = 14 + lines.length * 11;
  ensureSpace(canvas, invoice, needed);

  canvas.line(
    MARGIN_X,
    canvas.y,
    PAGE_WIDTH - MARGIN_X,
    canvas.y,
    COLORS.slate200,
    0.6,
  );
  canvas.y += 8;

  for (const line of lines) {
    canvas.text(line, MARGIN_X, canvas.y, 8, false, COLORS.slate500);
    canvas.y += 11;
  }

  canvas.text(
    `Electronically generated for ${invoice.patient.name} on ${formatDateTime(invoice.invoiceDate)}.`,
    MARGIN_X,
    canvas.y + 2,
    7.4,
    false,
    COLORS.slate500,
  );
};

export const buildInvoicePdf = (invoice: InvoiceData): Buffer => {
  const canvas = new PdfCanvas(
    'MediFlow  |  Consultation Invoice  |  Electronically generated payment receipt.',
  );

  drawFirstPageHeader(canvas, invoice);
  drawPaymentBanner(canvas, invoice);
  drawPartiesCard(canvas, invoice);

  drawKeyValueSection(canvas, invoice, 'Appointment details', [
    ['Appointment ID', invoice.appointmentId],
    ['Date', formatDisplayDate(invoice.appointmentDate)],
    [
      'Time',
      `${formatTime(invoice.startTime)} - ${formatTime(invoice.endTime)}`,
    ],
    ['Mode', invoice.mode || 'Not available'],
    ['Appointment status', invoice.appointmentStatus || 'Not available'],
    ['Doctor registration no.', invoice.doctorId || 'N/A'],
  ]);

  drawFeeSection(canvas, invoice);

  const paymentItems: Array<[string, string]> = [
    ['Payment status', 'Paid - confirmed'],
    ['Payment method', invoice.paymentMethod],
    ['Paid on', formatDateTime(invoice.paidAt)],
    ['Amount paid', formatMoney(invoice.totalPaid, invoice.currency)],
    ['Payment reference', invoice.paymentId],
    ['Stripe session ID', invoice.stripeSessionId],
    ['Invoice number', invoice.invoiceNumber],
  ];
  if (invoice.stripePaymentIntentId) {
    paymentItems.push(['Payment intent ID', invoice.stripePaymentIntentId]);
  }

  drawKeyValueSection(canvas, invoice, 'Payment confirmation', paymentItems);
  drawFooterNote(canvas, invoice);

  return canvas.toBuffer();
};
