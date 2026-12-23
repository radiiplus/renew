import fs from 'node:fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { Address, Keypair, Networks, Operation, rpc, TransactionBuilder } from '@stellar/stellar-sdk';
dotenv.config({ path: '.env.local' });

async function main() {
  const force = process.argv.includes('--force');
  const file = 'deployments/testnet.json';
  if (fs.existsSync(file) && !force) { const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as { contractId?: string }; if (saved.contractId) { console.log(`Contract already deployed: ${saved.contractId}`); console.log('Use --force only when you intentionally want another deployment.'); return; } }
  if (process.env.CONTRACT_ID && !force) { console.log(`CONTRACT_ID is already set: ${process.env.CONTRACT_ID}`); console.log('Skipping deployment. Use --force only when you intentionally want another deployment.'); return; }
  const secret = process.env.SIGNER_SECRET; if (!secret) throw new Error('SIGNER_SECRET is missing from .env.local');
  const rpcUrl = process.env.RPC_URL || 'https://soroban-testnet.stellar.org'; const net = process.env.NETWORK_PASSPHRASE || Networks.TESTNET;
  const kp = Keypair.fromSecret(secret); const server = new rpc.Server(rpcUrl);
  let account: Awaited<ReturnType<typeof server.getAccount>> | undefined;
  for (let i = 0; i < 12 && !account; i++) { try { account = await server.getAccount(kp.publicKey()); } catch (error) { if (i === 11) throw error; await new Promise((resolve) => setTimeout(resolve, 5000)); } }
  if (!account) throw new Error('Account is not visible on Soroban RPC');
  const wasm = fs.readFileSync('target-windows/wasm32v1-none/release/renew.wasm');
  const send = async (op: any) => { const tx = new TransactionBuilder(account, { fee: '1000000', networkPassphrase: net }).addOperation(op).setTimeout(180).build(); const sim = await server.simulateTransaction(tx); if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error); const ready = rpc.assembleTransaction(tx, sim).build(); ready.sign(kp); const out = await server.sendTransaction(ready); if (out.status === 'ERROR') throw new Error(out.errorResult || 'transaction failed'); for (let i = 0; i < 36; i++) { const done = await server.getTransaction(out.hash); if (done.status === 'SUCCESS') return out; if (done.status === 'FAILED') throw new Error(`transaction failed: ${JSON.stringify(done)}`); await new Promise((resolve) => setTimeout(resolve, 5000)); } throw new Error(`transaction confirmation timed out: ${out.hash}`); };
  const upload = await send(Operation.uploadContractWasm({ wasm })); console.log(`WASM upload submitted: ${upload.hash}`);
  const wasmHash = crypto.createHash('sha256').update(wasm).digest(); const deploy = await send(Operation.createCustomContract({ address: Address.fromString(kp.publicKey()), wasmHash }));
  const result = await server.getTransaction(deploy.hash); const contractId = result.returnValue ? Address.fromScVal(result.returnValue).toString() : '';
  if (!contractId) throw new Error('Deployment succeeded but no contract ID was returned');
  fs.mkdirSync('deployments', { recursive: true }); fs.writeFileSync(file, JSON.stringify({ network: 'testnet', rpcUrl, networkPassphrase: net, contractId, wasmHash: wasmHash.toString('hex'), wasmUploadTx: upload.hash, deployTx: deploy.hash, deployer: kp.publicKey(), deployedAt: new Date().toISOString() }, null, 2) + '\n');
  const envFile = '.env.local'; const env = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : ''; fs.writeFileSync(envFile, env.replace(/^CONTRACT_ID=.*$/m, `CONTRACT_ID=${contractId}`) || `CONTRACT_ID=${contractId}\n`);
  console.log(`Contract deployed: ${contractId}`); console.log(`Saved deployment backup to ${file}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
