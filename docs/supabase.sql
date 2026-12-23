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
create table if not exists notifications (
  id text primary key, title text not null, detail text not null,
  read boolean not null default false, created timestamptz not null default now()
);
create table if not exists merchants (
  id text primary key, name text not null, role text not null, tag text not null
);
create table if not exists settings (
  key text primary key, value text not null
);
create table if not exists event_tombstones (
  hash text primary key, created timestamptz not null default now()
);
create table if not exists settlements (
  hash text primary key, kind text not null, data jsonb not null,
  done boolean not null default false
);
create table if not exists preparations (
  hash text primary key, owner text not null, kind text not null,
  data jsonb not null, expires bigint not null
);
create table if not exists sequences (
  kind text primary key, value integer not null default 0
);
create table if not exists fixtures (
  kind text not null, id text not null, data jsonb not null,
  primary key (kind, id)
);
