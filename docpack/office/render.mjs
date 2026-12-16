import fs from "node:fs";
import { createWorkerConverter } from "@matbee/libreoffice-converter/server";

// The parent accepts only a complete PDF on stdout. Do not log document content.
console.log = console.info = console.warn = console.debug = () => {};
try {
  const bytes = fs.readFileSync(0);
  const converter = await createWorkerConverter();
  const result = await converter.convert(bytes, {outputFormat:"pdf"});
  const out = Buffer.from(result.data);
  if (out.length > 96 * 1024 * 1024 || out.subarray(0,5).toString() !== "%PDF-") process.exit(2);
  process.stdout.write(out, () => process.exit(0));
} catch (e) {
  console.error(e.message?.slice(0,300));
  process.exit(1);
}

