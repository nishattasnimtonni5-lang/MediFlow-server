import type {
  IPrescriptionMedicine,
  PrescriptionResponse,
} from './prescription.interface.js';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 44;
const MARGIN_TOP = 40;
const MARGIN_BOTTOM = 58;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

type Rgb = [number, number, number];
type TextAlign = 'left' | 'center' | 'right';

const COLORS = {
  teal: [13, 148, 136] as Rgb,
  tealDark: [15, 118, 110] as Rgb,
  tealSoft: [240, 253, 250] as Rgb,
  slate900: [15, 23, 42] as Rgb,
  slate700: [51, 65, 85] as Rgb,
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

  constructor() {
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
          'MediFlow  |  Digital Prescription  |  Electronically generated for the named patient only.',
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

const formatTime = (value?: string | null): string => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value?.trim() ?? '');
  if (!match) {
    return value?.trim() ?? '';
  }

  const hour = Number(match[1]);
  const minute = match[2];
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${minute} ${period}`;
};

const getPatientName = (prescription: PrescriptionResponse): string =>
  prescription.patientDetails?.name?.trim() || 'Patient';

const drawContinuationHeader = (
  canvas: PdfCanvas,
  prescription: PrescriptionResponse,
): void => {
  canvas.y = 32;
  canvas.rect(MARGIN_X, canvas.y, 18, 18, COLORS.teal);
  canvas.text('Rx', MARGIN_X + 9, canvas.y + 4, 9, true, COLORS.white, 'center');
  canvas.text(
    'MediFlow',
    MARGIN_X + 25,
    canvas.y + 3,
    11,
    true,
    COLORS.tealDark,
  );
  canvas.text(
    `Prescription for ${getPatientName(prescription)}`,
    PAGE_WIDTH - MARGIN_X,
    canvas.y + 4,
    8.5,
    false,
    COLORS.slate500,
    'right',
  );
  canvas.y += 28;
  canvas.line(MARGIN_X, canvas.y, PAGE_WIDTH - MARGIN_X, canvas.y, COLORS.slate200, 0.8);
  canvas.y += 14;
};

const drawFirstPageHeader = (
  canvas: PdfCanvas,
  prescription: PrescriptionResponse,
): void => {
  canvas.y = 34;
  canvas.rect(MARGIN_X, canvas.y, 34, 34, COLORS.teal);
  canvas.text(
    'Rx',
    MARGIN_X + 17,
    canvas.y + 8,
    16,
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
    'Digital Prescription',
    MARGIN_X + 44,
    canvas.y + 26,
    8.5,
    false,
    COLORS.slate500,
  );
  canvas.text(
    'PRESCRIPTION',
    PAGE_WIDTH - MARGIN_X,
    canvas.y + 5,
    9,
    true,
    COLORS.tealDark,
    'right',
  );
  canvas.text(
    'Electronic medical record',
    PAGE_WIDTH - MARGIN_X,
    canvas.y + 20,
    8,
    false,
    COLORS.slate500,
    'right',
  );
  canvas.text(
    formatDisplayDate(prescription.createdAt),
    PAGE_WIDTH - MARGIN_X,
    canvas.y + 33,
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

  const doctor = prescription.doctorDetails;
  const rightX = PAGE_WIDTH - MARGIN_X;

  canvas.text(
    doctor?.name?.trim() || 'Doctor information unavailable',
    MARGIN_X,
    canvas.y,
    13,
    true,
    COLORS.slate900,
  );
  canvas.text(
    `Doctor ID: ${doctor?.doctorId || prescription.doctorId || 'N/A'}`,
    rightX,
    canvas.y + 1,
    8.5,
    false,
    COLORS.slate700,
    'right',
  );
  canvas.y += 17;

  const leftLines: string[] = [];
  if (doctor?.specialization?.trim()) {
    leftLines.push(doctor.specialization.trim());
  }
  const credentials = [doctor?.qualification, doctor?.hospital]
    .map((item) => item?.trim())
    .filter(Boolean)
    .join(' · ');
  if (credentials) {
    leftLines.push(credentials);
  }

  if (doctor?.email?.trim()) {
    canvas.text(
      doctor.email.trim(),
      rightX,
      canvas.y,
      8.5,
      false,
      COLORS.slate500,
      'right',
    );
  }

  for (const line of leftLines) {
    const wrapped = wrapText(line, CONTENT_WIDTH - 150, 8.5, false);
    for (const part of wrapped) {
      canvas.text(part, MARGIN_X, canvas.y, 8.5, false, COLORS.slate500);
      canvas.y += 12.5;
    }
  }

  canvas.y = Math.max(canvas.y + 4, 136);
};

const drawPatientSummary = (
  canvas: PdfCanvas,
  prescription: PrescriptionResponse,
): void => {
  const patient = prescription.patientDetails;
  const appointment = prescription.appointmentDetails;
  const appointmentText = appointment
    ? `${formatDisplayDate(appointment.date)} · ${formatTime(appointment.startTime)} - ${formatTime(appointment.endTime)}`
    : 'Not available';

  const leftRows: Array<[string, string]> = [
    ['Patient', patient?.name?.trim() || 'Patient name unavailable'],
    ['Patient ID', patient?._id || prescription.patient],
    ['Consultation mode', appointment?.mode || 'Not available'],
  ];
  const rightRows: Array<[string, string]> = [
    ['Appointment', appointmentText],
    ['Prescription date', formatDisplayDate(prescription.createdAt)],
    [
      'Follow-up date',
      prescription.followUpDate
        ? formatDisplayDate(prescription.followUpDate)
        : 'Not scheduled',
    ],
  ];

  const padding = 12;
  const columnGap = 16;
  const columnWidth = (CONTENT_WIDTH - padding * 2 - columnGap) / 2;
  const leftX = MARGIN_X + padding;
  const rightX = leftX + columnWidth + columnGap;

  const layoutRows = (rows: Array<[string, string]>) =>
    rows.map(([label, value]) => {
      const lines = wrapText(value, columnWidth, 9, true);
      return {
        label,
        lines,
        height: 9 + lines.length * 11.5 + 5,
      };
    });

  const leftLayout = layoutRows(leftRows);
  const rightLayout = layoutRows(rightRows);
  const leftHeight = leftLayout.reduce((sum, row) => sum + row.height, 0);
  const rightHeight = rightLayout.reduce((sum, row) => sum + row.height, 0);
  const cardHeight = Math.max(leftHeight, rightHeight) + padding * 2;
  const cardTop = canvas.y;

  canvas.rect(
    MARGIN_X,
    cardTop,
    CONTENT_WIDTH,
    cardHeight,
    COLORS.tealSoft,
    COLORS.slate200,
    0.5,
  );

  const drawColumn = (
    rows: typeof leftLayout,
    x: number,
    startY: number,
  ): void => {
    let y = startY;
    for (const row of rows) {
      canvas.text(
        row.label.toUpperCase(),
        x,
        y,
        7,
        true,
        COLORS.slate500,
      );
      y += 9;
      for (const line of row.lines) {
        canvas.text(line || ' ', x, y, 9, true, COLORS.slate900);
        y += 11.5;
      }
      y += 5;
    }
  };

  drawColumn(leftLayout, leftX, cardTop + padding);
  drawColumn(rightLayout, rightX, cardTop + padding);
  canvas.y = cardTop + cardHeight + 16;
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

const drawTextSection = (
  canvas: PdfCanvas,
  prescription: PrescriptionResponse,
  title: string,
  text: string,
  fallback: string,
): void => {
  const content = text.trim() || fallback;
  const fontSize = 9.5;
  const lineHeight = 13;
  const lines = wrapText(content, CONTENT_WIDTH - 12, fontSize, false);

  if (!canvas.hasRoom(lineHeight + 16)) {
    canvas.addPage();
    drawContinuationHeader(canvas, prescription);
  }

  drawSectionTitle(canvas, title);

  for (const line of lines) {
    if (!canvas.hasRoom(lineHeight)) {
      canvas.addPage();
      drawContinuationHeader(canvas, prescription);
      drawSectionTitle(canvas, `${title} (continued)`);
    }
    canvas.text(line || ' ', MARGIN_X + 10, canvas.y, fontSize, false, COLORS.slate700);
    canvas.y += lineHeight;
  }

  canvas.y += 10;
};

const drawMedicinesSection = (
  canvas: PdfCanvas,
  prescription: PrescriptionResponse,
): void => {
  const fixedColumns = [
    { key: 'index' as const, label: '#', width: 24 },
    { key: 'name' as const, label: 'Medicine', width: 116 },
    { key: 'dosage' as const, label: 'Dosage', width: 70 },
    { key: 'frequency' as const, label: 'Frequency', width: 86 },
    { key: 'duration' as const, label: 'Duration', width: 64 },
  ];
  const usedWidth = fixedColumns.reduce((sum, column) => sum + column.width, 0);
  const columns = [
    ...fixedColumns,
    {
      key: 'instructions' as const,
      label: 'Instructions',
      width: CONTENT_WIDTH - usedWidth,
    },
  ];

  const drawTableHeader = (): void => {
    const headerHeight = 22;
    canvas.rect(MARGIN_X, canvas.y, CONTENT_WIDTH, headerHeight, COLORS.tealDark);
    let x = MARGIN_X;
    for (const column of columns) {
      canvas.text(
        column.label.toUpperCase(),
        x + 6,
        canvas.y + 7,
        7.5,
        true,
        COLORS.white,
      );
      x += column.width;
    }
    canvas.y += headerHeight;
  };

  const drawRow = (medicine: IPrescriptionMedicine, index: number): void => {
    const cellPaddingX = 6;
    const cellPaddingY = 7;
    const lineHeight = 11;
    const cellValues: Record<
      'index' | 'name' | 'dosage' | 'frequency' | 'duration' | 'instructions',
      string
    > = {
      index: String(index + 1),
      name: medicine.name,
      dosage: medicine.dosage,
      frequency: medicine.frequency,
      duration: medicine.duration,
      instructions: medicine.instructions,
    };

    const layouts = columns.map((column) => {
      const isIndex = column.key === 'index';
      const bold = column.key === 'name';
      const fontSize = isIndex ? 8.5 : 8.5;
      const lines = wrapText(
        cellValues[column.key]?.trim() || '-',
        column.width - cellPaddingX * 2,
        fontSize,
        bold,
      );
      return { ...column, lines, bold, fontSize };
    });

    const maxLines = Math.max(
      1,
      ...layouts.map((layout) => layout.lines.length),
    );
    const rowHeight = Math.max(26, maxLines * lineHeight + cellPaddingY * 2);

    if (!canvas.hasRoom(rowHeight)) {
      canvas.addPage();
      drawContinuationHeader(canvas, prescription);
      drawSectionTitle(canvas, 'Medicines (continued)');
      drawTableHeader();
    }

    const rowTop = canvas.y;
    canvas.rect(
      MARGIN_X,
      rowTop,
      CONTENT_WIDTH,
      rowHeight,
      index % 2 === 0 ? COLORS.white : COLORS.slate50,
      COLORS.slate200,
      0.5,
    );

    let x = MARGIN_X;
    for (const layout of layouts) {
      let lineY = rowTop + cellPaddingY;
      for (const line of layout.lines) {
        if (layout.key === 'index') {
          canvas.text(
            line,
            x + layout.width / 2,
            lineY,
            layout.fontSize,
            layout.bold,
            COLORS.slate900,
            'center',
          );
        } else {
          canvas.text(
            line,
            x + cellPaddingX,
            lineY,
            layout.fontSize,
            layout.bold,
            COLORS.slate900,
          );
        }
        lineY += lineHeight;
      }
      x += layout.width;
    }

    let dividerX = MARGIN_X;
    for (const column of columns) {
      dividerX += column.width;
      if (dividerX < MARGIN_X + CONTENT_WIDTH - 0.5) {
        canvas.line(
          dividerX,
          rowTop,
          dividerX,
          rowTop + rowHeight,
          COLORS.slate200,
          0.4,
        );
      }
    }

    canvas.y = rowTop + rowHeight;
  };

  if (!canvas.hasRoom(80)) {
    canvas.addPage();
    drawContinuationHeader(canvas, prescription);
  }

  drawSectionTitle(canvas, 'Medicines');
  drawTableHeader();

  const medicines: IPrescriptionMedicine[] =
    prescription.medicines.length > 0
      ? prescription.medicines
      : [
          {
            name: 'No medicines recorded',
            dosage: '-',
            frequency: '-',
            duration: '-',
            instructions: '-',
          },
        ];

  medicines.forEach((medicine, index) => {
    drawRow(medicine, index);
  });

  canvas.y += 12;
};

const drawSignature = (
  canvas: PdfCanvas,
  prescription: PrescriptionResponse,
): void => {
  const blockHeight = 72;
  if (!canvas.hasRoom(blockHeight)) {
    canvas.addPage();
    drawContinuationHeader(canvas, prescription);
  }

  const signatureLineTop = canvas.y + 28;
  canvas.line(
    MARGIN_X + 4,
    signatureLineTop,
    MARGIN_X + 184,
    signatureLineTop,
    COLORS.slate500,
    0.7,
  );
  canvas.text(
    "Doctor's signature",
    MARGIN_X + 4,
    signatureLineTop + 6,
    7.5,
    false,
    COLORS.slate500,
  );
  canvas.text(
    prescription.doctorDetails?.name?.trim() ||
      prescription.doctorId ||
      'Prescribing doctor',
    MARGIN_X + 4,
    signatureLineTop + 20,
    9,
    true,
    COLORS.slate700,
  );
  canvas.text(
    'Electronically issued via MediFlow',
    PAGE_WIDTH - MARGIN_X,
    signatureLineTop + 20,
    7.5,
    false,
    COLORS.slate500,
    'right',
  );
};

export const buildPrescriptionPdf = (
  prescription: PrescriptionResponse,
): Buffer => {
  const canvas = new PdfCanvas();

  drawFirstPageHeader(canvas, prescription);
  drawPatientSummary(canvas, prescription);
  drawTextSection(
    canvas,
    prescription,
    'Diagnosis',
    prescription.diagnosis,
    'No diagnosis recorded',
  );
  drawMedicinesSection(canvas, prescription);
  drawTextSection(
    canvas,
    prescription,
    'Advice',
    prescription.advice,
    'No additional advice recorded',
  );
  drawSignature(canvas, prescription);

  return canvas.toBuffer();
};
