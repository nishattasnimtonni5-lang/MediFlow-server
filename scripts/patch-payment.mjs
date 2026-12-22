import { readFileSync, writeFileSync } from 'node:fs';

const path =
  'C:/Projects/b-14-a-10-server/src/modules/payment/payment.service.ts';
let src = readFileSync(path, 'utf8');

// 1. Add isCalendarConfigured guard
src = src.replace(
  "if (lockedAppointment.status !== 'Cancelled') {",
  "if (lockedAppointment.status !== 'Cancelled' && isCalendarConfigured()) {",
);

// 2. Add meetLink to the select projection
src = src.replace(
  '.select({ mode: 1, date: 1, startTime: 1, endTime: 1, doctor: 1 })',
  '.select({ mode: 1, date: 1, startTime: 1, endTime: 1, doctor: 1, meetLink: 1 })',
);

// 3. Add meetLink to the lean type annotation
src = src.replace(
  '            doctor: { toString(): string };\n          }>()',
  '            doctor: { toString(): string };\n            meetLink?: string | null;\n          }>()',
);

writeFileSync(path, src, 'utf8');
console.log('patch applied');
