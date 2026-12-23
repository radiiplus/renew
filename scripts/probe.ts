import dotenv from 'dotenv';
import { Keypair, Networks, Operation, rpc, TransactionBuilder, xdr } from '@stellar/stellar-sdk';
dotenv.config({ path: '.env.local' });

async function main() {
  const id = process.env.CONTRACT_ID; const secret = process.env.SIGNER_SECRET;
  if (!id || !secret) throw new Error('CONTRACT_ID and SIGNER_SECRET are required');
  const kp = Keypair.fromSecret(secret); const server = new rpc.Server(process.env.RPC_URL || 'https://soroban-testnet.stellar.org'); const pid = Number(process.env.PLAN_ID || 1);
  const acct = await server.getAccount(kp.publicKey()); const net = process.env.NETWORK_PASSPHRASE || Networks.TESTNET;
  const read = new TransactionBuilder(acct, { fee: '100000', networkPassphrase: net }).addOperation(Operation.invokeContractFunction({ contract: id, function: 'get_plan', args: [xdr.ScVal.scvU32(pid)] })).setTimeout(60).build();
  const sim = await server.simulateTransaction(read); if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error); console.log('get_plan(1):', sim.result?.retval?.toXDR('base64') || 'none');
  const mand = new TransactionBuilder(acct, { fee: '100000', networkPassphrase: net }).addOperation(Operation.invokeContractFunction({ contract: id, function: 'get_mandate', args: [xdr.ScVal.scvU32(pid)] })).setTimeout(60).build(); const ms = await server.simulateTransaction(mand); if (rpc.Api.isSimulationError(ms)) throw new Error(ms.error); console.log('get_mandate:', ms.result?.retval?.toXDR('base64') || 'none');
  const bad = new TransactionBuilder(acct, { fee: '100000', networkPassphrase: net }).addOperation(Operation.invokeContractFunction({ contract: id, function: 'charge', args: [xdr.ScVal.scvU32(pid)] })).setTimeout(60).build();
  const fail = await server.simulateTransaction(bad); if (rpc.Api.isSimulationError(fail)) console.log('charge(1) rejected as expected:', fail.error); else console.log('charge(1) simulation unexpectedly succeeded');
}
main().catch((e) => { console.error(e); process.exit(1); });
