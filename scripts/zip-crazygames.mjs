// Packs dist-crazygames/ into signal-jewelry-crazygames.zip for the portal's upload form.
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';

const out = 'signal-jewelry-crazygames.zip';
if (existsSync(out)) rmSync(out);
execFileSync('zip', ['-r', '-q', `../${out}`, '.'], { cwd: 'dist-crazygames', stdio: 'inherit' });
console.log(`wrote ${out}`);
