import fs from 'node:fs';
import path from 'node:path';
import { Keypair, Horizon } from '@stellar/stellar-sdk';

async function main() {
  const file = path.resolve('.env.local');
  if (fs.existsSync(file) && !process.argv.includes('--force')) { console.error(`${file} already exists. Use --force to replace it.`); process.exit(1); }
  const pair = Keypair.random(); const addr = pair.publicKey();
  console.log(`Funding ${addr} on Stellar Testnet...`);
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(addr)}`);
  if (!res.ok) throw new Error(`Friendbot failed: ${res.status} ${await res.text()}`);
  const server = new Horizon.Server('https://horizon-testnet.stellar.org'); const acct = await server.loadAccount(addr);
  // A fresh dev account can act as keeper for local testing. Production
  // deployments should replace KEEPER_SECRET with a dedicated key and keep
  // subscriber keys in the wallet only.
  const env = ['RPC_URL=https://soroban-testnet.stellar.org', 'NETWORK_PASSPHRASE=Test SDF Network ; September 2015', 'CONTRACT_ID=', `KEEPER_SECRET=${pair.secret()}`, `SIGNER_SECRET=${pair.secret()}`, 'JWT_KEY=replace-with-a-long-random-value', 'DB_FILE=renew.db', ''].join('\n');
  fs.writeFileSync(file, env, { encoding: 'utf8', flag: 'wx' });
  const xlm = acct.balances.find((item) => item.asset_type === 'native')?.balance || '0';
  console.log(`Funded ${addr}`); console.log(`XLM balance: ${xlm}`); console.log(`Saved credentials to ${file}`);
}
main().catch((error) => { console.error(error); process.exit(1); });
