import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Account, Keypair, nativeToScVal, scValToNative, Operation, rpc, Horizon, TransactionBuilder } from '@stellar/stellar-sdk';

test('database and API workflows use real persisted records and confirmed settlements', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'renew-'));
  process.env.NODE_ENV = 'test';
  process.env.ENV_FILE = join(dir, 'empty');
  process.env.DB_FILE = join(dir, 'test.db');
  // Use an actual encoded contract address rather than a fixture account address.
  const { StrKey } = await import('@stellar/stellar-sdk');
  process.env.CONTRACT_ID = StrKey.encodeContract(Buffer.alloc(32, 7));
  const wallet = Keypair.random();
  const outsider = Keypair.random();
  // Balance RPC calls below are mocked; provide a valid reader independently of local secrets.
  process.env.KEEPER_SECRET = Keypair.random().secret();
  const old = new DatabaseSync(process.env.DB_FILE);
  old.exec(`CREATE TABLE plan(id TEXT PRIMARY KEY,name TEXT,amount REAL,currency TEXT,interval TEXT,cycles INTEGER,status TEXT,chain_id INTEGER);
    CREATE TABLE sub(id TEXT PRIMARY KEY,plan TEXT,mail TEXT,state TEXT,next TEXT,used INTEGER,chain_id INTEGER,subscriber TEXT);
    CREATE TABLE act(id TEXT PRIMARY KEY,kind TEXT,title TEXT,detail TEXT,amount TEXT,time TEXT,hash TEXT);
    INSERT INTO plan VALUES('plan-pro','Pro workspace',12,'USDC','Monthly',12,'Active',2);
    INSERT INTO sub VALUES('sub-alex','plan-pro','alex@northstar.dev','Active','2027-01-16',2,2,NULL);
    INSERT INTO act VALUES('a1','charge','Charge completed','Sample','12 USDC','2 minutes ago','fake');`);
  old.close();

  const db = await import('../server/db');
  const { runtime } = await import('../server/config');
  const { chain } = await import('../server/chain');
  const { app } = await import('../server/index');
  await app.ready();
  t.after(() => app.close());
  let sequence = 1;
  let pending = false;
  let allowanceExpiry = 0;
  const states = new Map<string, {ok:true; hash:string; state:'confirmed'|'pending'|'failed'; ledger?:number}>();
  chain.prepare = async (source, name, args, contract = runtime().contract) => {
    if (name === 'approve') allowanceExpiry = Number(scValToNative(args[3]));
    return ({
    xdr: new TransactionBuilder(new Account(source,String(sequence++)), {fee:'100000',networkPassphrase:runtime().passphrase})
      .addOperation(Operation.invokeContractFunction({contract,function:name,args})).setTimeout(180).build().toXDR(),
    source, function:name,
  });
  };
  chain.submitSigned = async raw => {
    const tx = TransactionBuilder.fromXDR(raw,runtime().passphrase);
    assert.ok(tx.signatures.length, 'the client must supply a wallet signature');
    const hash = Buffer.from(tx.hash()).toString('hex');
    const result = {ok:true as const,hash,state:pending ? 'submitted' as const : 'confirmed' as const,ledger:pending ? undefined : 100};
    states.set(hash,{...result,state:pending ? 'pending' : 'confirmed'});
    return result;
  };
  chain.txStatus = async hash => states.get(hash) || {ok:true,hash,state:'pending'};
  const proto = rpc.Server.prototype as any;
  const originals = {health:proto.getHealth,latest:proto.getLatestLedger,events:proto.getEvents,account:proto.getAccount,simulate:proto.simulateTransaction,horizon:Horizon.Server.prototype.loadAccount};
  proto.getHealth = async () => ({status:'healthy'});
  proto.getLatestLedger = async () => ({sequence:500});
  proto.getEvents = async () => ({events:[],cursor:'',latestLedger:500});
  proto.getAccount = async (source:string) => new Account(source,'1');
  proto.simulateTransaction = async () => ({result:{retval:nativeToScVal(0,{type:'i128'})}});
  Horizon.Server.prototype.loadAccount = async () => ({balances:[{asset_type:'credit_alphanum4',asset_code:'USDC',balance:'99'},{asset_type:'native',balance:'10'}]}) as any;
  t.after(() => { Object.assign(proto,{getHealth:originals.health,getLatestLedger:originals.latest,getEvents:originals.events,getAccount:originals.account,simulateTransaction:originals.simulate}); Horizon.Server.prototype.loadAccount=originals.horizon; });
  const login = async (key:Keypair) => {
    const addr=key.publicKey();
    const challenge=(await app.inject({method:'POST',url:'/api/auth/challenge',payload:{addr}})).json();
    const payload={addr,message:challenge.message,signature:Buffer.from(key.signMessage(challenge.message)).toString('base64')};
    const response=await app.inject({method:'POST',url:'/api/auth',payload});
    assert.equal(response.statusCode,200);
    assert.equal((await app.inject({method:'POST',url:'/api/auth',payload})).statusCode,401,'login challenges cannot be replayed');
    return {authorization:`Bearer ${response.json().token}`};
  };
  const headers=await login(wallet);
  const other=await login(outsider);
  const request=async (method:any,url:string,payload?:unknown,auth=headers) => {
    const response=await app.inject({method,url,headers:auth,...(payload===undefined ? {} : {payload})});
    return {status:response.statusCode,body:response.json()};
  };
  const signed=(raw:string) => { const tx=TransactionBuilder.fromXDR(raw,runtime().passphrase); tx.sign(wallet); return tx.toXDR(); };
  let planId=''; let subId='';

  await t.test('fixtures retire without losing their backups; empty dashboard has zero totals', async () => {
    assert.deepEqual(db.plan.all(),[]); assert.deepEqual(db.sub.all(),[]); assert.deepEqual(db.act.all(),[]);
    assert.equal(db.metric.get().collected,0);
    const snapshot=(await request('GET','/api/overview')).body;
    assert.equal(snapshot.metrics.dueCharges,0);
    assert.equal(snapshot.metrics.activePlans,0);
    assert.deepEqual(snapshot.upcoming,[]);
    assert.deepEqual(snapshot.activity,[]);
    assert.equal((await app.inject({url:'/api/overview'})).statusCode,401);
    const saved=new DatabaseSync(process.env.DB_FILE!);
    assert.equal((saved.prepare('SELECT COUNT(*) AS n FROM fixture').get() as any).n,3); saved.close();
    assert.equal((await app.inject({url:'/api/plans'})).statusCode,401);
  });
  await t.test('workspace and runtime settings persist; zero SAC balance remains zero',async () => {
    assert.equal((await request('PATCH','/api/merchant',{name:'Actual business'})).body.name,'Actual business');
    assert.equal((await request('GET','/api/merchant')).body.tag,'AB');
    assert.equal((await request('PATCH','/api/settings',{rpc:'https://rpc.example.test'})).status,200);
    assert.equal(runtime().rpc,'https://rpc.example.test');
    assert.equal((await request('PATCH','/api/settings',{network:'PUBLIC'})).status,400);
    assert.equal((await request('GET','/api/wallet')).body.bal,0);
  });
  await t.test('plan prepare/sign/submit records server-prepared terms only after confirmation',async () => {
    const draft={name:'Actual plan',amount:5,interval:'Weekly',cycles:3};
    const prepared=await request('POST','/api/plans/prepare',draft);
    assert.equal(prepared.status,200); assert.ok(prepared.body.chainId>2);
    const signedXdr=signed(prepared.body.xdr); pending=true;
    const response=await request('POST','/api/plans',{...draft,name:'Forged name',amount:999,signedXdr});
    assert.equal(response.status,202); assert.equal(response.body.name,draft.name); assert.equal(response.body.amount,5);
    assert.equal(db.plan.all().length,0);
    planId=response.body.id;
    states.set(response.body.tx.hash,{ok:true,hash:response.body.tx.hash,state:'confirmed',ledger:100});
    await request('GET',`/api/tx/${response.body.tx.hash}`);
    await request('GET',`/api/tx/${response.body.tx.hash}`);
    assert.equal(db.plan.all().length,1);
    pending=false;
    assert.equal((await request('PATCH',`/api/plans/${planId}`,{interval:'Monthly'})).status,409);
    assert.equal((await request('PATCH',`/api/plans/${planId}`,{name:'Renamed plan'})).body.name,'Renamed plan');
    assert.equal((await app.inject({url:`/api/checkout/${planId}`})).json().plan.amount,5);
    assert.equal((await request('POST','/api/plans',{signedXdr:signed(prepared.body.xdr)},other)).status,409);
  });
  await t.test('checkout and allowance approval map the real subscriber and mandate',async () => {
    const prepared=await request('POST','/api/checkout/prepare',{planId,email:'buyer@example.test'});
    assert.equal(prepared.status,200);
    const response=await request('POST','/api/checkout/complete',{signedXdr:signed(prepared.body.xdr)});
    assert.equal(response.status,200); subId=response.body.id;
    assert.equal(db.sub.get(subId).subscriber,wallet.publicKey());
    assert.equal(db.sub.get(subId).state,'Pending');
    assert.equal((await request('POST',`/api/sub/${subId}/approve/prepare`,{},other)).status,403);
    const approval=await request('POST',`/api/sub/${subId}/approve/prepare`,{});
    assert.equal(approval.status,200);
    assert.ok(allowanceExpiry > 500 + 604800 * 3 / 5, 'allowance must survive the full billing window');
    assert.equal((await request('POST',`/api/sub/${subId}/mandate`,{signedXdr:signed(approval.body.xdr)})).status,200);
    assert.equal(db.sub.get(subId).state,'Active');
    const snapshot=(await request('GET','/api/overview')).body;
    assert.equal(snapshot.metrics.dueCharges,0,'future payments must not count as due');
    assert.equal(snapshot.metrics.scheduledCharges,1);
    assert.equal(snapshot.metrics.subs,1);
    assert.equal(snapshot.upcoming[0].id,subId);
    assert.ok(Math.abs(db.metric.get().mrr-5*52/12)<0.001);
  });
  await t.test('pending charge is not revenue; confirmation settles exactly once and advances billing',async () => {
    const hash='a'.repeat(64); const next=db.sub.get(subId).next;
    chain.charge=async () => ({ok:true,hash,state:'submitted'});
    assert.equal((await request('POST',`/api/sub/${subId}/charge`,{})).status,200);
    assert.equal(db.sub.get(subId).used,0); assert.equal(db.metric.get().collected,0);
    states.set(hash,{ok:true,hash,state:'confirmed',ledger:101});
    await request('GET',`/api/tx/${hash}`); await request('GET',`/api/tx/${hash}`);
    assert.equal(db.sub.get(subId).used,1); assert.ok(Date.parse(db.sub.get(subId).next)>Date.parse(next));
    assert.equal(db.metric.get().collected,5); assert.equal(db.metric.get().confirmedCharges,1);
    assert.ok((await request('GET','/api/receipts')).body.some((r:any)=>r.hash===hash));
    assert.ok((await request('GET','/api/activity')).body.some((r:any)=>r.hash===hash));
  });
  await t.test('overview distinguishes future, due and exhausted mandates using exact billing times',async () => {
    const before=db.sub.get(subId);
    const saved=new DatabaseSync(process.env.DB_FILE!);
    try {
      saved.prepare('UPDATE sub SET next=? WHERE id=?').run(new Date(Date.now()+3600000).toISOString(),subId);
      let snapshot=(await request('GET','/api/overview')).body;
      assert.equal(snapshot.metrics.dueCharges,0);
      assert.equal(snapshot.metrics.scheduledCharges,1);
      saved.prepare('UPDATE sub SET next=? WHERE id=?').run(new Date(Date.now()-60000).toISOString(),subId);
      snapshot=(await request('GET','/api/overview')).body;
      assert.equal(snapshot.metrics.dueCharges,1);
      assert.equal(snapshot.metrics.scheduledCharges,0);
      saved.prepare('UPDATE sub SET used=? WHERE id=?').run(db.plan.get(planId).cycles,subId);
      snapshot=(await request('GET','/api/overview')).body;
      assert.equal(snapshot.metrics.dueCharges,0);
      assert.equal(snapshot.metrics.subs,0);
      assert.equal(snapshot.metrics.mrr,0);
      assert.deepEqual(snapshot.upcoming,[]);
    } finally {
      saved.prepare('UPDATE sub SET next=?,used=? WHERE id=?').run(before.next,before.used,subId);
      saved.close();
    }
  });
  await t.test('failed deployment never adds a plan; allowance revocation requires subscriber signing', async () => {
    const count=db.plan.all().length;
    const prepared=await request('POST','/api/plans/prepare',{name:'Rejected plan',amount:1,interval:'Monthly',cycles:1});
    pending=true;
    const response=await request('POST','/api/plans',{signedXdr:signed(prepared.body.xdr)});
    states.set(response.body.tx.hash,{ok:true,hash:response.body.tx.hash,state:'failed',ledger:102});
    await request('GET',`/api/tx/${response.body.tx.hash}`);
    assert.equal(db.plan.all().length,count);
    pending=false;
    assert.equal((await request('POST',`/api/sub/${subId}/revoke-allowance/prepare`,{},other)).status,403);
    const revoke=await request('POST',`/api/sub/${subId}/revoke-allowance/prepare`,{});
    assert.equal(revoke.status,200);
    assert.equal((await request('POST',`/api/sub/${subId}/revoke-allowance`,{signedXdr:signed(revoke.body.xdr)})).status,200);
    assert.ok(db.receipt.all().some(row=>row.kind==='revoke'));
  });
  await t.test('cancellation requires the subscriber; notifications and archive persist',async () => {
    assert.equal((await request('POST',`/api/sub/${subId}/cancel/prepare`,{},other)).status,403);
    const prepared=await request('POST',`/api/sub/${subId}/cancel/prepare`,{});
    assert.equal((await request('POST',`/api/sub/${subId}/cancel`,{signedXdr:signed(prepared.body.xdr)})).status,200);
    assert.equal(db.sub.get(subId).state,'Cancelled');
    assert.equal((await request('POST',`/api/sub/${subId}/charge`,{})).status,409);
    assert.ok((await request('GET','/api/notifications')).body.unread>0);
    await request('POST','/api/notifications/read',{});
    assert.equal((await request('GET','/api/notifications')).body.unread,0);
    assert.equal((await request('DELETE',`/api/plans/${planId}`)).body.archived,true);
    assert.equal((await request('POST','/api/checkout/prepare',{planId,email:'other@example.test'})).status,409);
  });
  await t.test('legacy saved plans can be deployed without duplicating their database identity',async () => {
    const saved=new DatabaseSync(process.env.DB_FILE!);
    saved.prepare('INSERT INTO plan(id,name,amount,currency,interval,cycles,status) VALUES (?,?,?,?,?,?,?)').run('draft','Saved draft',2,'USDC','Monthly',2,'Active');
    saved.close();
    const snapshot=(await request('GET','/api/overview')).body;
    assert.equal(snapshot.metrics.draftPlans,1);
    assert.equal(snapshot.metrics.activePlans,0,'an undeployed draft is not an active plan');
    assert.equal((await request('POST','/api/checkout/prepare',{planId:'draft',email:'buyer@example.test'})).status,409);
    const prepared=await request('POST','/api/plans/prepare',{id:'draft',name:'Saved draft',amount:2,interval:'Monthly',cycles:2});
    assert.equal(prepared.status,200);
    assert.equal((await request('POST','/api/plans',{signedXdr:signed(prepared.body.xdr)})).body.id,'draft');
    assert.equal(db.plan.all().filter(row=>row.id==='draft').length,1);
    assert.ok(db.plan.get('draft').chain_id);
    assert.equal((await request('POST','/api/plans/prepare',{id:'draft',name:'Saved draft',amount:2,interval:'Monthly',cycles:2})).status,409);
  });
  await t.test('smart-account session reads parse SDK ledger data rather than returning an empty placeholder',async () => {
    const original=proto.getContractData;
    process.env.ACCOUNT_ID=process.env.CONTRACT_ID;
    proto.getContractData=async () => ({val:{type:'contractData',value:{val:nativeToScVal({expires:BigInt(Math.floor(Date.now()/1000)+3600),cap:BigInt(120000000),spent:BigInt(20000000)})}}});
    try {
      const response=await request('GET',`/api/account/session?delegate=${outsider.publicKey()}`);
      assert.equal(response.body.exists,true);
      assert.equal(response.body.session.cap,12);
      assert.equal(response.body.session.remaining,10);
    } finally { proto.getContractData=original; delete process.env.ACCOUNT_ID; }
  });
  await t.test('overview readiness reflects a measured RPC failure',async () => {
    assert.equal((await request('GET','/api/status')).body.rpc,true);
    proto.getHealth=async () => { throw new Error('offline'); };
    assert.equal((await request('GET','/api/status')).body.rpc,false);
    proto.getHealth=async () => ({status:'healthy'});
  });
  await t.test('indexer pages events, preserves multiple events per transaction and resumes its cursor', async () => {
    const { indexEvents }=await import('../server/indexer');
    await indexEvents();
    let calls=0;
    const sameHash='b'.repeat(64);
    const event=(id:number)=>({id:`indexed-${id}`,txHash:sameHash,ledger:200,ledgerClosedAt:new Date().toISOString(),topic:[nativeToScVal('plan',{type:'symbol'}),nativeToScVal(id,{type:'u32'})],value:nativeToScVal(10000000,{type:'i128'})});
    proto.getEvents=async (query:any) => {
      calls++;
      if (!query.cursor) return {events:Array.from({length:100},(_,i)=>event(i)),cursor:'first'};
      if (query.cursor==='first') return {events:[event(100)],cursor:'last'};
      assert.equal(query.cursor,'last');
      return {events:[],cursor:'last'};
    };
    await indexEvents();
    assert.equal(calls,2);
    assert.equal(db.receipt.all().filter(row=>row.hash===sameHash).length,101);
    await indexEvents();
    assert.equal(calls,3);
    assert.equal(db.receipt.all().filter(row=>row.hash===sameHash).length,101);
    assert.equal(db.metric.get().collected,5);
  });
});
