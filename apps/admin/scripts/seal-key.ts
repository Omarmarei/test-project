/**
 * `pnpm admin:seal-key --out <file>` (RELAY step 94d1; docs/runbooks/admin.md): makes the admin
 * seal's key pair on Omar's PC. The secret half is written once to `<file>` (outside every git
 * repository, never overwritten) and never printed; the public half, its id and the config entry
 * are printed for `config/admin-seal.json`.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { newSealKey, sealKeyOutProblem } from '../src/server/seal-key';

const { values } = parseArgs({ options: { out: { type: 'string' } } });
const problem = sealKeyOutProblem(values.out, existsSync);
if (problem !== null || values.out === undefined) {
  console.error(`pnpm admin:seal-key: ${problem ?? 'name the secret file'}`);
  process.exit(2);
}

const made = newSealKey();
// `wx` refuses a file made since the check; 0o600 keeps it to Omar's account where the system honours it.
writeFileSync(values.out, made.secretFile, { flag: 'wx', mode: 0o600 });
console.log(`The secret key is in ${values.out} (not printed). Its value is what ADMIN_SEAL_KEYS takes.`);
console.log('');
console.log(`  id:         ${made.id}`);
console.log(`  public key: ${made.publicKey}`);
console.log('');
console.log("Add this entry to config/admin-seal.json's production list (and set the old current key's current to false):");
console.log('');
console.log(`  ${JSON.stringify(made.configEntry)}`);
console.log('');
console.log("Then set ADMIN_SEAL_KEYS on the panel's Vercel project to the file's list, with the older keys' entries kept beside it until their codes are re-sealed.");
