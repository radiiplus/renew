#![no_std]

use soroban_sdk::{contract, contractimpl, contracttype, symbol_short, Address, Env};
use soroban_sdk::token::Client as Token;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Session { pub expires: u64, pub cap: i128, pub spent: i128 }

#[contracttype]
pub enum Key { Owner, Session(Address) }

#[contract]
pub struct Account;

#[contractimpl]
impl Account {
    pub fn init(env: Env, owner: Address) { if env.storage().instance().has(&Key::Owner) { panic!("initialized"); } owner.require_auth(); env.storage().instance().set(&Key::Owner, &owner); env.events().publish((symbol_short!("init"), owner), true); }
    pub fn owner(env: Env) -> Address { env.storage().instance().get(&Key::Owner).unwrap_or_else(|| panic!("uninitialized")) }
    pub fn delegate(env: Env, delegate: Address, expires: u64, cap: i128) { let owner = Self::owner(env.clone()); owner.require_auth(); if cap <= 0 || expires <= env.ledger().timestamp() { panic!("invalid session"); } env.storage().persistent().set(&Key::Session(delegate.clone()), &Session { expires, cap, spent: 0 }); env.events().publish((symbol_short!("delegate"), delegate), cap); }
    pub fn revoke(env: Env, delegate: Address) { let owner = Self::owner(env.clone()); owner.require_auth(); env.storage().persistent().remove(&Key::Session(delegate.clone())); env.events().publish((symbol_short!("revoke"), delegate), true); }
    pub fn execute(env: Env, caller: Address, token: Address, to: Address, amount: i128) { let owner = Self::owner(env.clone()); if caller == owner { caller.require_auth(); } else { let mut session: Session = env.storage().persistent().get(&Key::Session(caller.clone())).unwrap_or_else(|| panic!("no session")); caller.require_auth(); if env.ledger().timestamp() > session.expires || amount <= 0 || session.spent + amount > session.cap { panic!("session limit"); } session.spent += amount; env.storage().persistent().set(&Key::Session(caller), &session); } Token::new(&env, &token).transfer(&env.current_contract_address(), &to, &amount); env.events().publish((symbol_short!("execute"), to), amount); }
}
