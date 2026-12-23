import { act, merchant, metric, plan, sub } from './db.js';
import { indexedActivity } from './indexer.js';

export async function overview() {
  const indexed = await indexedActivity(false);
  const plans: any[] = await plan.all();
  const subs: any[] = await sub.all();
  const byId = new Map(plans.map(item => [item.id, item]));
  const active = subs.filter(item => {
    const product = byId.get(item.plan);
    return item.state === 'Active' && Boolean(item.subscriber && item.chain_id && product?.chain_id)
      && (!product!.cycles || item.used < product!.cycles);
  });
  const now = Date.now();
  const due = active.filter(item => Date.parse(item.next) <= now);
  const scheduled = active.filter(item => Date.parse(item.next) > now);
  const local = (await act.all() as any[]).filter(item => !indexed.some(event => event.hash && event.hash === item.hash && event.kind === item.kind));
  const activity = [...local, ...indexed].sort((a,b) => (Date.parse(b.time)||0)-(Date.parse(a.time)||0));
  const mrr = active.reduce((sum,item) => {
    const product = byId.get(item.plan)!;
    return sum + product.amount * (product.interval === 'Weekly' ? 52/12 : product.interval === 'Yearly' ? 1/12 : 1);
  },0);
  return {
    updated: new Date(now).toISOString(), merchant: await merchant.get(), plans, subs, activity,
    metrics: { ...await metric.get(), mrr, subs: active.length,
      activePlans: plans.filter(item => item.status === 'Active' && item.chain_id).length,
      draftPlans: plans.filter(item => !item.chain_id).length,
      archivedPlans: plans.filter(item => item.status === 'Archived').length,
      dueCharges: due.length, scheduledCharges: scheduled.length,
      pendingSubs: subs.filter(item => item.state === 'Pending' && item.chain_id && item.subscriber).length,
    },
    upcoming: [...active].sort((a,b) => Date.parse(a.next)-Date.parse(b.next)).slice(0,5),
  };
}
