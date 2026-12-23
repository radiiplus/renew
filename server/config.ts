import { Networks } from '@stellar/stellar-sdk';
import { setting } from './db.js';
import { remoteEnabled } from './remote.js';

let saved: Record<string, string> = {};
// Load remote configuration once per instance, and refresh after settings writes.
export async function loadSettings() {
  saved = await setting.all();
}

export function runtime() {
  const values = remoteEnabled ? saved : setting.all();
  return {
    rpc: values.rpc || process.env.RPC_URL || 'https://soroban-testnet.stellar.org',
    token: values.token || process.env.TOKEN_ID || 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
    contract: process.env.CONTRACT_ID || values.contract || '',
    network: 'TESTNET',
    passphrase: Networks.TESTNET,
  };
}
