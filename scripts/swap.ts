import dotenv from 'dotenv';
import { Asset, Horizon, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
dotenv.config({ path: '.env.local' });

async function main() {
  const secret = process.env.SIGNER_SECRET; if (!secret) throw new Error('SIGNER_SECRET is missing');
  const kp = Keypair.fromSecret(secret); const server = new Horizon.Server('https://horizon-testnet.stellar.org'); const net = process.env.NETWORK_PASSPHRASE || Networks.TESTNET;
  const usdc = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'); const account = await server.loadAccount(kp.publicKey());
  if (!account.balances.some((b) => b.asset_type === 'credit_alphanum4' && b.asset_code === 'USDC')) {
    const trust = new TransactionBuilder(account, { fee: '100000', networkPassphrase: net }).addOperation(Operation.changeTrust({ asset: usdc })).setTimeout(60).build(); trust.sign(kp); await server.submitTransaction(trust); console.log('USDC trustline created');
  }
  const fresh = await server.loadAccount(kp.publicKey()); const tx = new TransactionBuilder(fresh, { fee: '100000', networkPassphrase: net }).addOperation(Operation.pathPaymentStrictSend({ sendAsset: Asset.native(), sendAmount: '20', destination: kp.publicKey(), destAsset: usdc, destMin: '1' })).setTimeout(60).build(); tx.sign(kp); const out = await server.submitTransaction(tx); console.log(`Swap confirmed: ${out.hash}`);
  const done = await server.loadAccount(kp.publicKey()); const bal = done.balances.find((b) => b.asset_type === 'credit_alphanum4' && b.asset_code === 'USDC'); console.log(`USDC balance: ${bal?.balance || '0'}`);
}
main().catch((e) => { console.error(e.response?.data || e.message); process.exit(1); });
