import dotenv from 'dotenv';
import { Address, Keypair, Networks, Operation, rpc, TransactionBuilder, nativeToScVal } from '@stellar/stellar-sdk';
dotenv.config({ path: '.env.local' });
async function main() {
  const kp = Keypair.fromSecret(process.env.SIGNER_SECRET!); const cid = process.env.CONTRACT_ID!; const token = process.env.TOKEN_ID || 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA'; const s = new rpc.Server(process.env.RPC_URL || 'https://soroban-testnet.stellar.org'); const net = process.env.NETWORK_PASSPHRASE || Networks.TESTNET; const acct = await s.getAccount(kp.publicKey()); const led = (await s.getLatestLedger()).sequence + 1000;
  const tx = new TransactionBuilder(acct, { fee: '1000000', networkPassphrase: net }).addOperation(Operation.invokeContractFunction({ contract: token, function: 'approve', args: [Address.fromString(kp.publicKey()).toScVal(), Address.fromString(cid).toScVal(), nativeToScVal(3000000, { type: 'i128' }), nativeToScVal(led, { type: 'u32' })] })).setTimeout(180).build();
  const sim = await s.simulateTransaction(tx); console.log('simulation', JSON.stringify(sim, null, 2)); if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error); const ready = rpc.assembleTransaction(tx, sim).build(); ready.sign(kp); const out = await s.sendTransaction(ready); console.log('submit', JSON.stringify(out, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
