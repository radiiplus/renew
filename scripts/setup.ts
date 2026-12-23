import dotenv from 'dotenv';
import { Address, Keypair, Networks, Operation, rpc, TransactionBuilder, nativeToScVal } from '@stellar/stellar-sdk';
dotenv.config({ path: '.env.local' });

async function main() {
  const cid = process.env.CONTRACT_ID; const secret = process.env.SIGNER_SECRET; if (!cid || !secret) throw new Error('CONTRACT_ID and SIGNER_SECRET are required');
  const kp = Keypair.fromSecret(secret); const server = new rpc.Server(process.env.RPC_URL || 'https://soroban-testnet.stellar.org'); const net = process.env.NETWORK_PASSPHRASE || Networks.TESTNET; let acct = await server.getAccount(kp.publicKey());
  const send = async (fn: string, args: any[], contract = cid) => { const tx = new TransactionBuilder(acct, { fee: '1000000', networkPassphrase: net }).addOperation(Operation.invokeContractFunction({ contract, function: fn, args })).setTimeout(180).build(); const sim = await server.simulateTransaction(tx); if (rpc.Api.isSimulationError(sim)) throw new Error(`${fn} simulation failed: ${sim.error}`); const ready = rpc.assembleTransaction(tx, sim).build(); ready.sign(kp); const sent = await server.sendTransaction(ready); if (sent.status === 'ERROR') throw new Error(`${fn} submit failed: ${sent.errorResult || 'unknown'}`); for (let i = 0; i < 36; i++) { const done = await server.getTransaction(sent.hash); if (done.status === 'SUCCESS') { acct = await server.getAccount(kp.publicKey()); return sent.hash; } if (done.status === 'FAILED') throw new Error(`${fn} failed`); await new Promise((r) => setTimeout(r, 5000)); } throw new Error(`${fn} timed out`); };
  const addr = Address.fromString(kp.publicKey()); const token = Address.fromString(process.env.TOKEN_ID || 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA');
  try { const plan = await send('plan', [nativeToScVal(2, { type: 'u32' }), addr.toScVal(), token.toScVal(), nativeToScVal(1000000, { type: 'i128' }), nativeToScVal(5, { type: 'u64' }), nativeToScVal(3, { type: 'u32' })]); console.log(`USDC plan 2 confirmed: ${plan}`); } catch { console.log('USDC plan 2 already exists; continuing'); }
  try { const sub = await send('sub', [nativeToScVal(2, { type: 'u32' }), nativeToScVal(2, { type: 'u32' }), addr.toScVal()]); console.log(`USDC mandate 2 confirmed: ${sub}`); } catch { console.log('USDC mandate 2 already exists; continuing'); }
  const ledger = (await server.getLatestLedger()).sequence + 1000;
  const approve = await send('approve', [addr.toScVal(), Address.fromString(process.env.CONTRACT_ID!).toScVal(), nativeToScVal(3000000, { type: 'i128' }), nativeToScVal(ledger, { type: 'u32' })], token.toString());
  console.log(`USDC allowance approved: ${approve}`); await new Promise((r) => setTimeout(r, 7000)); const charge = await send('charge', [nativeToScVal(2, { type: 'u32' })]); console.log(`USDC charge confirmed: ${charge}`); console.log(`Token: ${token.toString()}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
