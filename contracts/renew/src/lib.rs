#![no_std]

use soroban_sdk::{contract, contractimpl, contracttype, symbol_short, Address, Env};
use soroban_sdk::token::Client as Token;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Plan {
    pub merchant: Address,
    pub token: Address,
    pub amount: i128,
    pub interval: u64,
    pub max_cycles: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Mandate {
    pub subscriber: Address,
    pub merchant: Address,
    pub token: Address,
    pub amount: i128,
    pub interval: u64,
    pub next: u64,
    pub cycles: u32,
    pub max_cycles: u32,
    pub active: bool,
}

#[contracttype]
pub enum Key {
    Plan(u32),
    Mandate(u32),
}

#[contract]
pub struct Renew;

#[contractimpl]
impl Renew {
    pub fn plan(env: Env, id: u32, merchant: Address, token: Address, amount: i128, interval: u64, max_cycles: u32) {
        merchant.require_auth();
        if amount <= 0 || interval == 0 { panic!("invalid plan"); }
        if env.storage().persistent().has(&Key::Plan(id)) { panic!("plan exists"); }
        env.storage().persistent().set(&Key::Plan(id), &Plan { merchant, token, amount, interval, max_cycles });
        env.events().publish((symbol_short!("plan"), id), amount);
    }

    pub fn sub(env: Env, id: u32, plan_id: u32, subscriber: Address) {
        subscriber.require_auth();
        let plan: Plan = env.storage().persistent().get(&Key::Plan(plan_id)).unwrap_or_else(|| panic!("plan missing"));
        if env.storage().persistent().has(&Key::Mandate(id)) { panic!("mandate exists"); }
        let next = env.ledger().timestamp().saturating_add(plan.interval);
        env.storage().persistent().set(&Key::Mandate(id), &Mandate { subscriber, merchant: plan.merchant, token: plan.token, amount: plan.amount, interval: plan.interval, next, cycles: 0, max_cycles: plan.max_cycles, active: true });
        env.events().publish((symbol_short!("sub"), id), plan.amount);
    }

    pub fn charge(env: Env, id: u32) {
        let mut mandate: Mandate = env.storage().persistent().get(&Key::Mandate(id)).unwrap_or_else(|| panic!("mandate missing"));
        if !mandate.active { panic!("mandate inactive"); }
        if env.ledger().timestamp() < mandate.next { panic!("early charge"); }
        if mandate.max_cycles > 0 && mandate.cycles >= mandate.max_cycles { panic!("cycle cap"); }
        Token::new(&env, &mandate.token).transfer_from(&env.current_contract_address(), &mandate.subscriber, &mandate.merchant, &mandate.amount);
        mandate.cycles = mandate.cycles.saturating_add(1);
        mandate.next = mandate.next.saturating_add(mandate.interval);
        env.storage().persistent().set(&Key::Mandate(id), &mandate);
        env.events().publish((symbol_short!("charge"), id), mandate.amount);
    }

    pub fn cancel(env: Env, id: u32) {
        let mut mandate: Mandate = env.storage().persistent().get(&Key::Mandate(id)).unwrap_or_else(|| panic!("mandate missing"));
        mandate.subscriber.require_auth();
        mandate.active = false;
        env.storage().persistent().set(&Key::Mandate(id), &mandate);
        env.events().publish((symbol_short!("cancel"), id), true);
    }

    pub fn get_plan(env: Env, id: u32) -> Option<Plan> { env.storage().persistent().get(&Key::Plan(id)) }
    pub fn get_mandate(env: Env, id: u32) -> Option<Mandate> { env.storage().persistent().get(&Key::Mandate(id)) }
}
