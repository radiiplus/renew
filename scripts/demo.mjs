import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import dotenv from 'dotenv';
import { Address, Asset, Horizon, Keypair, Networks, Operation, rpc, TransactionBuilder, nativeToScVal, scValToNative } from '@stellar/stellar-sdk';

dotenv.config({ path: '.env.local', quiet: true });
const passphrase = process.env.NETWORK_PASSPHRASE || Networks.TESTNET;
assert.equal(passphrase, Networks.TESTNET, 'This demo only supports Stellar Testnet');
const contract = process.env.CONTRACT_ID;
assert.ok(contract, 'Set CONTRACT_ID');
const donor = Keypair.fromSecret(process.env.SIGNER_SECRET || process.env.KEEPER_SECRET || '');
const resume = process.argv[2];
assert.ok(!resume || /^\d{10}$/.test(resume), 'Optional resume argument must be a saved numeric demo ID');
const recovery = resume ? JSON.parse(readFileSync(`output/${resume}.json`, 'utf8')) : null;
const subscriber = recovery ? Keypair.fromSecret(recovery.subscriber) : Keypair.random();
const merchant = recovery ? Keypair.fromSecret(recovery.merchant) : Keypair.random();
const issuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const asset = new Asset('USDC', issuer);
const token = asset.contractId(Networks.TESTNET);
assert.ok(!process.env.TOKEN_ID || process.env.TOKEN_ID === token, 'Configured token must match the Testnet USDC SAC');
// Deliberately use canonical Testnet endpoints, never a mainnet/custom RPC.
const server = new rpc.Server('https://soroban-testnet.stellar.org', { timeout: 20000 });
const horizon = new Horizon.Server('https://horizon-testnet.stellar.org');
const id = resume ? Number(resume) : randomInt(1_000_000_000, 2_000_000_000);
const amount = 1_000_000n; // 0.1 Testnet USDC per period.
const interval = 90;
const cycles = 2;
const file = `deployments/demo-${id}.json`;
// Private recovery data stays in the ignored output directory, never in evidence.
mkdirSync('output', { recursive: true });
writeFileSync(`output/${id}.json`, JSON.stringify({ merchant: merchant.secret(), subscriber: subscriber.secret() }), { mode: 0o600 });
const proof = resume ? JSON.parse(readFileSync(file, 'utf8')) : { status: 'running', mode: 'live-testnet-contract', started: new Date().toISOString(), network: 'TESTNET', contract, token, issuer, subscriber: subscriber.publicKey(), merchant: merchant.publicKey(), keeper: merchant.publicKey(), plan: id, mandate: id, amount: '0.1', interval, cycles, steps: [] };
const json = value => JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? item.toString() : item, 2);
const save = () => { mkdirSync('deployments', { recursive: true }); writeFileSync(file, json(proof) + '\n'); };
const record = (name, data) => { proof.steps.push({ name, time: new Date().toISOString(), ...data }); save(); console.log(`${name}: ${data.hash || data.status || 'passed'}`); };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function retry(read) {
  for (let attempt = 0; ; attempt++) {
    try { return await read(); }
    catch (error) { if (attempt === 3) throw error; await sleep(2000); }
  }
}
const addr = value => Address.fromString(value).toScVal();
const u32 = value => nativeToScVal(value, { type: 'u32' });

async function simulate(name, args, target = contract, signer = subscriber) {
  const source = await retry(() => server.getAccount(signer.publicKey()));
  const tx = new TransactionBuilder(source, { fee: '1000000', networkPassphrase: passphrase })
    .addOperation(Operation.invokeContractFunction({ contract: target, function: name, args }))
    .setTimeout(180).build();
  return { tx, result: await retry(() => server.simulateTransaction(tx)) };
}

async function read(name, args, target = contract) {
  const { result } = await simulate(name, args, target, donor);
  if (rpc.Api.isSimulationError(result)) throw new Error(`${name}: ${result.error}`);
  assert.ok(result.result?.retval, `Missing ${name} result`);
  return scValToNative(result.result.retval);
}

async function send(name, args, signer, target = contract) {
  const { tx, result } = await simulate(name, args, target, signer);
  if (rpc.Api.isSimulationError(result)) throw new Error(`${name}: ${result.error}`);
  const ready = rpc.assembleTransaction(tx, result).build();
  ready.sign(signer);
  const sent = await server.sendTransaction(ready);
  assert.notEqual(sent.status, 'ERROR', `${name} submission failed`);
  for (let attempt = 0; attempt < 60; attempt++) {
    const found = await server.getTransaction(sent.hash);
    if (found.status === 'SUCCESS') return { hash: sent.hash, ledger: found.ledger, status: 'confirmed' };
    if (found.status === 'FAILED') throw new Error(`${name} failed: ${sent.hash}`);
    await sleep(2000);
  }
  throw new Error(`${name} confirmation timed out: ${sent.hash}`);
}

async function reject(name, pattern) {
  const state = await read('get_mandate', [u32(id)]);
  if (name === 'early') {
    assert.equal(state.active, true);
    assert.ok(Number(state.next) > Math.floor(Date.now() / 1000), 'Billing period already due');
    assert.ok(Number(state.cycles) < Number(state.max_cycles), 'Cycle cap already reached');
    assert.ok(BigInt(await read('allowance', [addr(subscriber.publicKey()), addr(contract)], token)) >= amount, 'Allowance insufficient');
    assert.ok(BigInt(await read('balance', [addr(subscriber.publicKey())], token)) >= amount, 'Balance insufficient');
  } else assert.equal(state.active, false);
  const { result } = await simulate('charge', [u32(id)], contract, merchant);
  assert.ok(rpc.Api.isSimulationError(result), `${name} unexpectedly succeeded`);
  const diagnostics = rpc.inspectDiagnosticEvents(result);
  if (name === 'early') assert.ok(Number(state.next) > Math.floor(Date.now() / 1000), 'Billing period elapsed during rejection check');
  // Release WASM may report only a generic panic. Preserve that response and
  // the checked state rather than inventing a human-readable contract error.
  record(name, { status: 'rejected-in-simulation', guard: name === 'early' ? 'active-funded-allowed-mandate-not-due' : 'inactive-mandate', state, explicitReason: pattern.test(`${result.error}\n${json(diagnostics)}`), error: result.error, diagnostics });
}

async function main() {
  if (resume) {
    assert.equal(proof.contract, contract);
    assert.equal(proof.subscriber, subscriber.publicKey());
    assert.equal(proof.merchant, merchant.publicKey());
    assert.ok(proof.steps.some(step => step.name === 'transfer'), 'Resume only supports a confirmed and balance-verified charge');
    return finish(proof.steps.find(step => step.name === 'allowance').expiry);
  }
  save();
  const account = await retry(() => horizon.loadAccount(donor.publicKey()));
  const balance = account.balances.find(item => item.asset_type !== 'native' && item.asset_code === 'USDC' && item.asset_issuer === issuer);
  assert.ok(Number(balance?.balance || 0) >= 0.2, 'Funding account needs at least 0.2 Testnet USDC');
  assert.equal(await read('get_plan', [u32(id)]), null, 'Generated plan ID is occupied');
  assert.equal(await read('get_mandate', [u32(id)]), null, 'Generated mandate ID is occupied');

  // Isolate demo mandates/allowances from existing wallet subscriptions.
  for (const [name, pair] of [['merchant', merchant], ['subscriber', subscriber]]) {
    const source = await retry(async () => {
      try { return await horizon.loadAccount(pair.publicKey()); }
      catch {
        const funded = await fetch(`https://friendbot.stellar.org/?addr=${pair.publicKey()}`, { signal: AbortSignal.timeout(30000) });
        assert.ok(funded.ok, `Friendbot failed (${funded.status})`);
        return horizon.loadAccount(pair.publicKey());
      }
    });
    const trust = new TransactionBuilder(source, { fee: '100000', networkPassphrase: passphrase })
      .addOperation(Operation.changeTrust({ asset })).setTimeout(120).build();
    trust.sign(pair);
    const trusted = await horizon.submitTransaction(trust);
    record(name, { hash: trusted.hash, ledger: trusted.ledger, status: 'trustline-confirmed' });
    for (let attempt = 0; attempt < 20; attempt++) {
      try { await server.getAccount(pair.publicKey()); break; }
      catch { if (attempt === 19) throw new Error(`${name} unavailable on RPC`); await sleep(2000); }
    }
  }
  const funding = new TransactionBuilder(await horizon.loadAccount(donor.publicKey()), { fee: '100000', networkPassphrase: passphrase })
    .addOperation(Operation.payment({ destination: subscriber.publicKey(), asset, amount: '0.2' })).setTimeout(120).build();
  funding.sign(donor);
  const funded = await horizon.submitTransaction(funding);
  record('funding', { hash: funded.hash, ledger: funded.ledger, status: 'confirmed' });

  record('plan', await send('plan', [u32(id), addr(merchant.publicKey()), addr(token), nativeToScVal(amount, { type: 'i128' }), nativeToScVal(interval, { type: 'u64' }), u32(cycles)], merchant));
  record('mandate', await send('sub', [u32(id), u32(id), addr(subscriber.publicKey())], subscriber));
  const expiry = (await server.getLatestLedger()).sequence + 1000;
  record('approval', await send('approve', [addr(subscriber.publicKey()), addr(contract), nativeToScVal(amount * BigInt(cycles), { type: 'i128' }), u32(expiry)], subscriber, token));
  const allowed = await read('allowance', [addr(subscriber.publicKey()), addr(contract)], token);
  assert.equal(BigInt(allowed), amount * BigInt(cycles));
  record('allowance', { raw: String(allowed), expiry, status: 'verified' });

  const before = { subscriber: BigInt(await read('balance', [addr(subscriber.publicKey())], token)), merchant: BigInt(await read('balance', [addr(merchant.publicKey())], token)) };
  const mandate = await read('get_mandate', [u32(id)]);
  const due = Number(mandate.next) * 1000 + 6000;
  while (Date.now() < due) {
    console.log(`Waiting for billing interval: ${Math.ceil((due - Date.now()) / 1000)} seconds`);
    await sleep(Math.min(10000, due - Date.now()));
  }
  record('charge', await send('charge', [u32(id)], merchant));
  const after = { subscriber: BigInt(await read('balance', [addr(subscriber.publicKey())], token)), merchant: BigInt(await read('balance', [addr(merchant.publicKey())], token)) };
  assert.equal(before.subscriber - after.subscriber, amount);
  assert.equal(after.merchant - before.merchant, amount);
  record('transfer', { before, after, raw: String(amount), status: 'verified-direct-transfer' });
  await finish(expiry);
}

async function finish(expiry) {
  if (!proof.steps.some(step => step.name === 'early')) await reject('early', /early charge/);
  if (!proof.steps.some(step => step.name === 'cancel')) record('cancel', await send('cancel', [u32(id)], subscriber));
  const cancelled = await read('get_mandate', [u32(id)]);
  assert.equal(cancelled.active, false);
  assert.equal(Number(cancelled.cycles), 1);
  record('state', { mandate: cancelled, status: 'verified-cancelled' });
  await reject('cancelled', /mandate inactive/);
  // Remove the demo allowance after cancellation; preserve proof of cleanup.
  record('revoke', await send('approve', [addr(subscriber.publicKey()), addr(contract), nativeToScVal(0, { type: 'i128' }), u32(expiry)], subscriber, token));
  assert.equal(BigInt(await read('allowance', [addr(subscriber.publicKey()), addr(contract)], token)), 0n);
  proof.status = 'passed';
  delete proof.error;
  proof.finished = new Date().toISOString();
  save();
  console.log(`Live demonstration passed. Public evidence: ${file}`);
}

main().catch(error => { proof.status = 'failed'; proof.error = error.message; save(); console.error(error.message); process.exitCode = 1; });
