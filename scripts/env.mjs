import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import dotenv from 'dotenv';

// Send server credentials over stdin; never put them in arguments or logs.
const file = '.env.local';
let text = readFileSync(file, 'utf8');
const env = dotenv.parse(text);
for (const key of ['JWT_KEY', 'CRON_SECRET']) {
  if ((env[key] || '').length >= 32) continue;
  env[key] = randomBytes(32).toString('hex');
  const line = `${key}=${env[key]}`;
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  text = pattern.test(text) ? text.replace(pattern, line) : `${text.trimEnd()}\n${line}\n`;
}
writeFileSync(file, text);
env.USE_SUPABASE = 'true';
env.SERVERLESS = 'true';
const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'JWT_KEY', 'CRON_SECRET', 'CONTRACT_ID', 'KEEPER_SECRET'];
for (const key of required) if (!env[key]) throw new Error(`Missing ${key}`);
const cli = process.env.VERCEL_CLI || join(process.env.APPDATA || '', 'npm', 'node_modules', 'vercel', 'dist', 'index.js');
if (!existsSync(cli)) throw new Error('Set VERCEL_CLI to the installed Vercel CLI entry point.');
const keys = [...required, 'RPC_URL', 'NETWORK_PASSPHRASE', 'TOKEN_ID', 'ACCOUNT_ID', 'HORIZON_URL', 'USDC_ISSUER', 'USE_SUPABASE', 'SERVERLESS'];
for (const key of keys) {
  if (!env[key]) continue;
  const result = spawnSync(process.execPath, [cli, 'env', 'add', key, 'production', '--force', '--sensitive', '--yes'], { input: env[key], encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) throw new Error(`Vercel environment sync failed for ${key} (exit ${result.status}).`);
  console.log(`Configured ${key}`);
}
