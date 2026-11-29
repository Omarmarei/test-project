/**
 * `pnpm web:r2-config --origin https://<the phone page's host> --out <dir>` (RELAY step 65b):
 * writes the R2 buckets' lifecycle and CORS files (r2-bucket.ts) into `<dir>` and prints the
 * wrangler commands that apply them. It changes no bucket itself: applying them is step 34's,
 * with Omar's word (docs/runbooks/web.md "Deploying").
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { planR2Config } from './r2-bucket';

try {
  const plan = planR2Config(process.argv.slice(2));
  for (const file of plan.files) {
    mkdirSync(path.dirname(file.path), { recursive: true });
    writeFileSync(file.path, file.text);
    console.log(`wrote ${file.path}`);
  }
  console.log('\nApply them (step 34, with Omar’s word), then check what each bucket holds:');
  for (const command of plan.commands) console.log(`  ${command}`);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
