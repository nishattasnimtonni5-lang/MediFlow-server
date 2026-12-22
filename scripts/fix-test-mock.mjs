import { readFileSync, writeFileSync } from 'node:fs';
const path = 'C:/Projects/b-14-a-10-server/src/modules/meet/meet.security.test.ts';
let src = readFileSync(path, 'utf8');

// Fix: use defaultExport instead of namedExports.default
src = src.replace(
  "await mock.module('../../config/env.js', {\n  namedExports: {\n    default: {",
  "await mock.module('../../config/env.js', {\n  defaultExport: {"
);
// Remove the extra closing brace that wrapped namedExports
src = src.replace(
  "    },\n  },\n});\n\n// Set the encryption key",
  "  },\n});\n\n// Set the encryption key"
);

writeFileSync(path, src, 'utf8');
console.log('done');
