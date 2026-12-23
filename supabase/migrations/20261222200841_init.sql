create table if not exists plans (
  id text primary key, name text not null, amount numeric not null,
  currency text not null, interval text not null, cycles integer not null,
  subscribers integer not null default 0, status text not null, chain_id integer
);
create table if not exists subscriptions (
  id text primary key, plan text not null, mail text not null, state text not null,
  next timestamptz not null, used integer not null default 0, chain_id integer,
  subscriber text
);
create table if not exists activities (
  id text primary key, kind text not null, title text not null, detail text not null,
  amount text not null, time timestamptz not null, hash text not null
);
create table if not exists receipts (
  id text primary key, hash text not null, kind text not null, ledger integer not null,
  data jsonb not null, time timestamptz not null
);
