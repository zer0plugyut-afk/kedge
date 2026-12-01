//! LiteSVM integration tests for the Kedge Phoenix guard.
//!
//! These run the real Phoenix, Ember and Hawkeye programs (fetched from
//! mainnet by `phoenix-rise-litesvm-test` and cached locally) against
//! Phoenix's official Rise localnet fixture. Nothing is sent to any cluster.
//!
//! Run:
//!   cargo build-sbf
//!   PHOENIX_MAINNET_BPF_PROGRAMS=1 RISE_SDK_LOCALNET_REQUIRE_PROGRAMS=1 cargo test

use std::path::PathBuf;

use kedge_phoenix_guard::{AUTHORITY_SEED, GUARD_SEED, GuardState, SECONDS_PER_DAY, error, tag};
use phoenix_rise::accounts::owned::Trader;
use phoenix_rise::ix::constants::{
    ASSOCIATED_TOKEN_PROGRAM_ID, EMBER_PROGRAM_ID, PHOENIX_GLOBAL_CONFIGURATION,
    PHOENIX_LOG_AUTHORITY, PHOENIX_PROGRAM_ID, SPL_TOKEN_PROGRAM_ID, SYSTEM_PROGRAM_ID,
    get_associated_token_address,
};
use phoenix_rise_litesvm_test::{
    SdkLocalnetContext, SdkLocalnetProgram, decode_fixture_instruction,
    default_sdk_localnet_fixture, find_sdk_localnet_program_paths, mainnet_bpf_programs_enabled,
    parse_pubkey, parse_pubkeys, sdk_localnet_vm_required,
};
use solana_compute_budget_interface::ComputeBudgetInstruction;
use solana_instruction::error::InstructionError;
use solana_instruction::{AccountMeta, Instruction};
use solana_pubkey::Pubkey;
use solana_transaction_error::TransactionError;

const USDC: u64 = 1_000_000;
const MAX_TOPUP: u64 = 2 * USDC;
const DAILY_CAP: u64 = 3 * USDC;
const VAULT_FUNDING: u64 = 10 * USDC;

struct Env {
    ctx: SdkLocalnetContext,
    program: Pubkey,
    user: Pubkey,
    keeper: Pubkey,
    attacker: Pubkey,
    guard: Pubkey,
    authority: Pubkey,
    trader: Pubkey,
    vault: Pubkey,
    collateral_ata: Pubkey,
    user_usdc: Pubkey,
    attacker_usdc: Pubkey,
}

fn guard_so() -> Option<PathBuf> {
    if let Ok(p) = std::env::var("KEDGE_GUARD_SO") {
        return Some(PathBuf::from(p));
    }
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/deploy/kedge_phoenix_guard.so");
    p.exists().then_some(p)
}

fn setup() -> Option<Env> {
    let Some(paths) = find_sdk_localnet_program_paths() else {
        if sdk_localnet_vm_required() {
            panic!("missing Phoenix/Ember SBF artifacts; set PHOENIX_MAINNET_BPF_PROGRAMS=1");
        }
        eprintln!("skipping: Phoenix SBF artifacts missing (set PHOENIX_MAINNET_BPF_PROGRAMS=1)");
        return None;
    };
    if paths.hawkeye.is_none() && !mainnet_bpf_programs_enabled() {
        eprintln!("skipping: Hawkeye artifact missing");
        return None;
    }
    let Some(so) = guard_so() else {
        if sdk_localnet_vm_required() {
            panic!("missing guard SBF artifact; run cargo build-sbf");
        }
        eprintln!("skipping: run cargo build-sbf first");
        return None;
    };
    let fixture = default_sdk_localnet_fixture().expect("fixture");
    let program = Pubkey::new_from_array(kedge_phoenix_guard::ID);
    let mut ctx = SdkLocalnetContext::new_with_programs(
        fixture,
        paths,
        [SdkLocalnetProgram::new(program, so)],
    );
    ctx.execute_setup();
    ctx.svm.warp_to_slot(200);

    let user = ctx.add_signer("kedge-user", 10_000_000_000);
    let keeper = ctx.add_signer("kedge-keeper", 10_000_000_000);
    let attacker = ctx.add_signer("kedge-attacker", 10_000_000_000);
    let guard = Pubkey::find_program_address(&[GUARD_SEED, user.as_ref()], &program).0;
    let authority = Pubkey::find_program_address(&[AUTHORITY_SEED, user.as_ref()], &program).0;
    let trader = Pubkey::find_program_address(
        &[b"trader", authority.as_ref(), &[0, 0]],
        &PHOENIX_PROGRAM_ID,
    )
    .0;
    let usdc_mint = ctx.fake_usdc_mint();
    let collateral_mint = ctx.phoenix_collateral_mint();
    let vault = get_associated_token_address(&authority, &usdc_mint).unwrap();
    let collateral_ata = get_associated_token_address(&authority, &collateral_mint).unwrap();
    let user_usdc = get_associated_token_address(&user, &usdc_mint).unwrap();
    let attacker_usdc = get_associated_token_address(&attacker, &usdc_mint).unwrap();

    let mut env = Env {
        ctx,
        program,
        user,
        keeper,
        attacker,
        guard,
        authority,
        trader,
        vault,
        collateral_ata,
        user_usdc,
        attacker_usdc,
    };

    // 1. User opens the guard: PDA-owned Phoenix trader, user as position authority.
    let init = env.init_ix(keeper, MAX_TOPUP, DAILY_CAP);
    env.ok(vec![init], "kedge-user", "init");

    // 2. Token accounts: guard vault + collateral account (owned by the
    //    authority PDA), and the user's and attacker's own USDC accounts.
    let atas = vec![
        create_ata_ix(user, authority, usdc_mint),
        create_ata_ix(user, authority, collateral_mint),
        create_ata_ix(user, user, usdc_mint),
        create_ata_ix(user, attacker, usdc_mint),
    ];
    env.ok(atas, "kedge-user", "create-atas");

    // 3. Phoenix enables trading capabilities for the new trader account. On
    //    mainnet this is Phoenix's own onboarding step; in the fixture the
    //    exchange admin does it, exactly as it does for the fixture traders.
    let mut enable = fixture_ix(
        &env.ctx,
        "seedTaker0Collateral",
        "enableTaker0TraderCapabilities",
    );
    enable.accounts[5].pubkey = env.trader;
    env.ok(vec![enable], "payer", "enable-capabilities");

    // 4. User funds their guard vault (in reality a plain SPL transfer).
    env.ctx
        .mint_fake_usdc_to_token_account(env.vault, VAULT_FUNDING);
    Some(env)
}

fn fixture_ix(ctx: &SdkLocalnetContext, tx: &str, name: &str) -> Instruction {
    let t = ctx
        .fixture
        .setup_transactions
        .iter()
        .find(|t| t.name == tx)
        .expect("fixture tx");
    let i = t
        .instructions
        .iter()
        .find(|i| i.name == name)
        .expect("fixture ix");
    decode_fixture_instruction(i).unwrap()
}

fn create_ata_ix(payer: Pubkey, owner: Pubkey, mint: Pubkey) -> Instruction {
    Instruction {
        program_id: ASSOCIATED_TOKEN_PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(payer, true),
            AccountMeta::new(get_associated_token_address(&owner, &mint).unwrap(), false),
            AccountMeta::new_readonly(owner, false),
            AccountMeta::new_readonly(mint, false),
            AccountMeta::new_readonly(SYSTEM_PROGRAM_ID, false),
            AccountMeta::new_readonly(SPL_TOKEN_PROGRAM_ID, false),
        ],
        data: vec![1],
    }
}

fn custom(code: u32) -> Result<(), TransactionError> {
    Err(TransactionError::InstructionError(
        1,
        InstructionError::Custom(code),
    ))
}

impl Env {
    fn addr(&self, s: &str) -> Pubkey {
        parse_pubkey(s).unwrap()
    }

    fn dynamic(&self) -> Vec<AccountMeta> {
        let a = &self.ctx.fixture.addresses;
        parse_pubkeys(&a.global_trader_index)
            .into_iter()
            .chain(parse_pubkeys(&a.active_trader_buffer))
            .map(|k| AccountMeta::new(k, false))
            .collect()
    }

    fn counts(&self) -> [u8; 2] {
        let a = &self.ctx.fixture.addresses;
        [
            a.global_trader_index.len() as u8,
            a.active_trader_buffer.len() as u8,
        ]
    }

    fn init_ix(&self, keeper: Pubkey, max_topup: u64, daily_cap: u64) -> Instruction {
        let mut data = vec![tag::INIT];
        data.extend_from_slice(keeper.as_ref());
        data.extend_from_slice(&max_topup.to_le_bytes());
        data.extend_from_slice(&daily_cap.to_le_bytes());
        Instruction {
            program_id: self.program,
            accounts: vec![
                AccountMeta::new(self.user, true),
                AccountMeta::new(self.guard, false),
                AccountMeta::new_readonly(self.authority, false),
                AccountMeta::new(self.trader, false),
                AccountMeta::new_readonly(SYSTEM_PROGRAM_ID, false),
                AccountMeta::new_readonly(*PHOENIX_PROGRAM_ID, false),
                AccountMeta::new_readonly(*PHOENIX_LOG_AUTHORITY, false),
                AccountMeta::new_readonly(*PHOENIX_GLOBAL_CONFIGURATION, false),
            ],
            data,
        }
    }

    fn deposit_ix(&self, signer: Pubkey, amount: u64) -> Instruction {
        let a = &self.ctx.fixture.addresses;
        let mut data = vec![tag::KEEPER_DEPOSIT];
        data.extend_from_slice(&amount.to_le_bytes());
        data.extend_from_slice(&self.counts());
        let mut accounts = vec![
            AccountMeta::new_readonly(signer, true),
            AccountMeta::new(self.guard, false),
            AccountMeta::new_readonly(self.authority, false),
            AccountMeta::new_readonly(EMBER_PROGRAM_ID, false),
            AccountMeta::new_readonly(self.addr(&a.ember_state), false),
            AccountMeta::new_readonly(self.ctx.fake_usdc_mint(), false),
            AccountMeta::new(self.ctx.phoenix_collateral_mint(), false),
            AccountMeta::new(self.vault, false),
            AccountMeta::new(self.collateral_ata, false),
            AccountMeta::new(self.addr(&a.ember_vault), false),
            AccountMeta::new_readonly(SPL_TOKEN_PROGRAM_ID, false),
            AccountMeta::new_readonly(*PHOENIX_PROGRAM_ID, false),
            AccountMeta::new_readonly(*PHOENIX_LOG_AUTHORITY, false),
            AccountMeta::new(*PHOENIX_GLOBAL_CONFIGURATION, false),
            AccountMeta::new(self.trader, false),
            AccountMeta::new(self.addr(&a.global_vault), false),
        ];
        accounts.extend(self.dynamic());
        Instruction {
            program_id: self.program,
            accounts,
            data,
        }
    }

    fn withdraw_ix(
        &self,
        signer: Pubkey,
        phoenix: u64,
        ember: u64,
        vault: u64,
        destination: Pubkey,
    ) -> Instruction {
        let a = &self.ctx.fixture.addresses;
        let mut data = vec![tag::USER_WITHDRAW];
        data.extend_from_slice(&phoenix.to_le_bytes());
        data.extend_from_slice(&ember.to_le_bytes());
        data.extend_from_slice(&vault.to_le_bytes());
        data.extend_from_slice(&self.counts());
        let mut accounts = vec![
            AccountMeta::new_readonly(signer, true),
            AccountMeta::new_readonly(self.guard, false),
            AccountMeta::new_readonly(self.authority, false),
            AccountMeta::new_readonly(*PHOENIX_PROGRAM_ID, false),
            AccountMeta::new_readonly(*PHOENIX_LOG_AUTHORITY, false),
            AccountMeta::new(*PHOENIX_GLOBAL_CONFIGURATION, false),
            AccountMeta::new(self.trader, false),
            AccountMeta::new(self.addr(&a.perp_asset_map), false),
            AccountMeta::new(self.addr(&a.global_vault), false),
            AccountMeta::new(self.collateral_ata, false),
            AccountMeta::new_readonly(SPL_TOKEN_PROGRAM_ID, false),
            AccountMeta::new(self.addr(&a.withdraw_queue), false),
            AccountMeta::new_readonly(EMBER_PROGRAM_ID, false),
            AccountMeta::new_readonly(self.addr(&a.ember_state), false),
            AccountMeta::new_readonly(self.ctx.fake_usdc_mint(), false),
            AccountMeta::new(self.ctx.phoenix_collateral_mint(), false),
            AccountMeta::new(self.vault, false),
            AccountMeta::new(self.addr(&a.ember_vault), false),
            AccountMeta::new(destination, false),
        ];
        accounts.extend(self.dynamic());
        Instruction {
            program_id: self.program,
            accounts,
            data,
        }
    }

    fn set_keeper_ix(&self, signer: Pubkey, keeper: Pubkey, enabled: bool) -> Instruction {
        let mut data = vec![tag::SET_KEEPER];
        data.extend_from_slice(keeper.as_ref());
        data.push(enabled as u8);
        Instruction {
            program_id: self.program,
            accounts: vec![
                AccountMeta::new_readonly(signer, true),
                AccountMeta::new(self.guard, false),
            ],
            data,
        }
    }

    fn set_limits_ix(&self, signer: Pubkey, max_topup: u64, daily_cap: u64) -> Instruction {
        let mut data = vec![tag::SET_LIMITS];
        data.extend_from_slice(&max_topup.to_le_bytes());
        data.extend_from_slice(&daily_cap.to_le_bytes());
        Instruction {
            program_id: self.program,
            accounts: vec![
                AccountMeta::new_readonly(signer, true),
                AccountMeta::new(self.guard, false),
            ],
            data,
        }
    }

    fn close_ix(&self, signer: Pubkey) -> Instruction {
        Instruction {
            program_id: self.program,
            accounts: vec![
                AccountMeta::new(signer, true),
                AccountMeta::new(self.guard, false),
                AccountMeta::new_readonly(self.vault, false),
            ],
            data: vec![tag::CLOSE],
        }
    }

    fn send(&mut self, ix: Instruction, payer: &str) -> Result<(), TransactionError> {
        let ixs = vec![
            ComputeBudgetInstruction::set_compute_unit_limit(1_400_000),
            ix,
        ];
        match self.ctx.try_send_instructions_with_metadata(ixs, payer) {
            Ok(meta) => {
                eprintln!(
                    "ok: {}",
                    meta.logs
                        .iter()
                        .filter(|l| l.contains("kedge-guard"))
                        .cloned()
                        .collect::<Vec<_>>()
                        .join(" | ")
                );
                Ok(())
            }
            Err(f) => {
                eprintln!("failed: {:?}\n  {}", f.err, f.meta.logs.join("\n  "));
                Err(f.err)
            }
        }
    }

    fn ok(&mut self, ixs: Vec<Instruction>, payer: &str, label: &str) {
        self.ctx.send_instructions_with_metadata(ixs, payer, label);
    }

    fn collateral(&self) -> i64 {
        Trader::try_from_account_bytes(&self.ctx.account_data(&self.trader))
            .expect("decode trader")
            .state
            .quote_lot_collateral
            .as_inner()
    }

    fn state(&self) -> GuardState {
        GuardState::unpack(&self.ctx.account_data(&self.guard)).unwrap()
    }

    fn set_unix_time(&mut self, unix: i64) {
        let mut clock = self.ctx.svm.get_sysvar::<solana_clock::Clock>();
        clock.unix_timestamp = unix;
        self.ctx.svm.set_sysvar(&clock);
    }
}

#[test]
fn init_hands_the_phoenix_account_to_the_guard_and_trading_to_the_user() {
    let Some(env) = setup() else { return };
    let trader = Trader::try_from_account_bytes(&env.ctx.account_data(&env.trader)).unwrap();
    assert_eq!(
        trader.authority, env.authority,
        "PDA is the Phoenix trader wallet"
    );
    assert_eq!(
        trader.position_authority, env.user,
        "user keeps trading from own wallet"
    );
    let s = env.state();
    assert_eq!(s.user, env.user.to_bytes());
    assert_eq!(s.keeper, env.keeper.to_bytes());
    assert_eq!(
        (s.max_topup, s.daily_cap, s.keeper_enabled),
        (MAX_TOPUP, DAILY_CAP, true)
    );
}

#[test]
fn keeper_tops_up_within_caps_and_caps_hold() {
    let Some(mut env) = setup() else { return };
    let day0 = 20_000 * SECONDS_PER_DAY + 3_600;
    env.set_unix_time(day0);

    let vault_before = env.ctx.token_amount(&env.vault);
    let collateral_before = env.collateral();
    env.send(env.deposit_ix(env.keeper, MAX_TOPUP), "kedge-keeper")
        .expect("top-up within caps");
    assert_eq!(
        env.ctx.token_amount(&env.vault),
        vault_before - MAX_TOPUP,
        "USDC left the vault"
    );
    assert!(
        env.collateral() > collateral_before,
        "Phoenix collateral went up"
    );
    assert_eq!(env.state().spent_today, MAX_TOPUP);

    // Over the per-top-up cap.
    assert_eq!(
        env.send(env.deposit_ix(env.keeper, MAX_TOPUP + 1), "kedge-keeper"),
        custom(error::OVER_TOPUP_CAP)
    );
    // 2 of 3 used today: 1.5 more would break the daily cap.
    assert_eq!(
        env.send(env.deposit_ix(env.keeper, 3 * USDC / 2), "kedge-keeper"),
        custom(error::OVER_DAILY_CAP)
    );
    // Exactly up to the daily cap is fine.
    env.send(env.deposit_ix(env.keeper, USDC), "kedge-keeper")
        .expect("fill to daily cap");
    assert_eq!(
        env.send(env.deposit_ix(env.keeper, 1), "kedge-keeper"),
        custom(error::OVER_DAILY_CAP)
    );
    // Next UTC day the window resets.
    env.set_unix_time(day0 + SECONDS_PER_DAY);
    env.ctx.svm.warp_to_slot(260);
    env.send(env.deposit_ix(env.keeper, MAX_TOPUP), "kedge-keeper")
        .expect("new day");
    assert_eq!(env.state().total_topped_up, 5 * USDC);
    assert_eq!(env.ctx.token_amount(&env.vault), VAULT_FUNDING - 5 * USDC);
}

#[test]
fn only_the_keeper_can_top_up_and_only_while_enabled() {
    let Some(mut env) = setup() else { return };
    assert_eq!(
        env.send(env.deposit_ix(env.attacker, USDC), "kedge-attacker"),
        custom(error::NOT_KEEPER)
    );
    env.send(env.set_keeper_ix(env.user, env.keeper, false), "kedge-user")
        .expect("user revokes");
    assert_eq!(
        env.send(env.deposit_ix(env.keeper, USDC), "kedge-keeper"),
        custom(error::KEEPER_REVOKED)
    );
    env.send(env.set_keeper_ix(env.user, env.keeper, true), "kedge-user")
        .expect("user re-enables");
    env.send(env.deposit_ix(env.keeper, USDC), "kedge-keeper")
        .expect("top-up after re-enable");
}

#[test]
fn keeper_cannot_withdraw_or_change_settings() {
    let Some(mut env) = setup() else { return };
    env.send(env.deposit_ix(env.keeper, MAX_TOPUP), "kedge-keeper")
        .expect("top-up");
    env.ctx.svm.warp_to_slot(351);
    let vault = env.ctx.token_amount(&env.vault);

    // Through the guard: every withdraw leg needs the user's signature.
    let keeper_usdc = env.attacker_usdc; // any keeper-controlled destination
    for (p, e, v) in [(MAX_TOPUP, 0, 0), (0, MAX_TOPUP, 0), (0, 0, vault)] {
        assert_eq!(
            env.send(
                env.withdraw_ix(env.keeper, p, e, v, keeper_usdc),
                "kedge-keeper"
            ),
            custom(error::NOT_USER)
        );
    }
    // Nor can it loosen limits, swap itself out, or close the guard.
    assert_eq!(
        env.send(
            env.set_limits_ix(env.keeper, 1_000 * USDC, 1_000 * USDC),
            "kedge-keeper"
        ),
        custom(error::NOT_USER)
    );
    assert_eq!(
        env.send(
            env.set_keeper_ix(env.keeper, env.attacker, true),
            "kedge-keeper"
        ),
        custom(error::NOT_USER)
    );
    assert_eq!(
        env.send(env.close_ix(env.keeper), "kedge-keeper"),
        custom(error::NOT_USER)
    );

    // Directly on Phoenix: the keeper is not the trader wallet, so Phoenix
    // itself refuses a withdraw from the guarded account.
    let a = &env.ctx.fixture.addresses;
    let mut accounts = vec![
        AccountMeta::new_readonly(*PHOENIX_PROGRAM_ID, false),
        AccountMeta::new_readonly(*PHOENIX_LOG_AUTHORITY, false),
        AccountMeta::new(*PHOENIX_GLOBAL_CONFIGURATION, false),
        AccountMeta::new_readonly(env.keeper, true),
        AccountMeta::new(env.trader, false),
        AccountMeta::new(env.addr(&a.perp_asset_map), false),
        AccountMeta::new(env.addr(&a.global_vault), false),
        AccountMeta::new(env.collateral_ata, false),
        AccountMeta::new_readonly(SPL_TOKEN_PROGRAM_ID, false),
    ];
    accounts.extend(env.dynamic());
    accounts.push(AccountMeta::new(env.addr(&a.withdraw_queue), false));
    let mut data = phoenix_rise::ix::PhoenixInstruction::WithdrawFunds
        .discriminant()
        .to_vec();
    data.extend_from_slice(&MAX_TOPUP.to_le_bytes());
    let direct = Instruction {
        program_id: *PHOENIX_PROGRAM_ID,
        accounts,
        data,
    };
    assert_eq!(
        env.send(direct, "kedge-keeper"),
        Err(TransactionError::InstructionError(
            1,
            InstructionError::IncorrectAuthority
        )),
        "Phoenix itself rejects the keeper as the trader wallet"
    );

    assert_eq!(env.ctx.token_amount(&env.vault), vault, "vault untouched");
    assert_eq!(
        env.ctx.token_amount(&env.attacker_usdc),
        0,
        "keeper got nothing"
    );
}

#[test]
fn only_the_user_can_withdraw_and_only_to_themselves() {
    let Some(mut env) = setup() else { return };
    env.send(env.deposit_ix(env.keeper, MAX_TOPUP), "kedge-keeper")
        .expect("top-up");
    env.ctx.svm.warp_to_slot(351);

    // The user's signature cannot be used to send funds to someone else.
    assert_eq!(
        env.send(
            env.withdraw_ix(env.user, 0, 0, USDC, env.attacker_usdc),
            "kedge-user"
        ),
        custom(error::BAD_DESTINATION)
    );

    // Full exit: Phoenix -> collateral account -> Ember unwrap -> vault -> user.
    let collateral_before = env.collateral();
    let total = VAULT_FUNDING;
    env.send(
        env.withdraw_ix(env.user, MAX_TOPUP, MAX_TOPUP, total, env.user_usdc),
        "kedge-user",
    )
    .expect("user withdraws everything");
    assert!(
        env.collateral() < collateral_before,
        "Phoenix collateral went down"
    );
    assert_eq!(
        env.ctx.token_amount(&env.user_usdc),
        total,
        "all USDC back with the user"
    );
    assert_eq!(env.ctx.token_amount(&env.vault), 0);

    // Empty vault: the user can close the guard and get the rent back.
    env.send(env.close_ix(env.user), "kedge-user")
        .expect("close");
    assert!(
        env.ctx
            .svm
            .get_account(&env.guard)
            .is_none_or(|a| a.lamports == 0)
    );
}

fn market_order(env: &Env, signer: Pubkey, base_lots: u64) -> Instruction {
    use phoenix_rise::ix::market_order::{
        MarketOrderDelegatedParams, MarketOrderParams, create_place_market_order_delegated_ix,
    };
    use phoenix_rise::ix::types::Side;
    let a = &env.ctx.fixture.addresses;
    let market = env.ctx.market("BTC");
    let order = MarketOrderParams::builder()
        .trader(signer)
        .trader_account(env.trader)
        .perp_asset_map(env.addr(&a.perp_asset_map))
        .orderbook(env.addr(&market.orderbook))
        .spline_collection(env.addr(&market.spline))
        .global_trader_index(parse_pubkeys(&a.global_trader_index))
        .active_trader_buffer(parse_pubkeys(&a.active_trader_buffer))
        .side(Side::Bid)
        .num_base_lots(base_lots)
        .symbol("BTC")
        .build()
        .unwrap();
    let params = MarketOrderDelegatedParams::builder()
        .market_order(order)
        .trader_wallet(signer)
        .permission_account(signer)
        .build()
        .unwrap();
    create_place_market_order_delegated_ix(params)
        .unwrap()
        .into()
}

#[test]
fn user_trades_from_own_wallet_keeper_cannot_trade() {
    let Some(mut env) = setup() else { return };
    let big = 5_000 * USDC;
    env.send(env.set_limits_ix(env.user, big, big), "kedge-user")
        .expect("user raises limits");
    env.ctx.mint_fake_usdc_to_token_account(env.vault, big);
    env.send(env.deposit_ix(env.keeper, big), "kedge-keeper")
        .expect("keeper funds margin");
    env.ctx.send_fixture_transaction("oracleSetPrices");
    env.ctx.send_fixture_transaction("splineUpdatePrices");
    env.ctx.send_fixture_transaction("orderbookPlaceLevels");

    // The keeper is neither the trader wallet nor the position authority.
    assert_eq!(
        env.send(market_order(&env, env.keeper, 1), "kedge-keeper"),
        Err(TransactionError::InstructionError(
            1,
            InstructionError::IncorrectAuthority
        )),
        "keeper cannot trade"
    );
    // The user, as Phoenix position authority, trades from their own wallet.
    env.send(market_order(&env, env.user, 1), "kedge-user")
        .expect("user trades as position authority");
    let trader = Trader::try_from_account_bytes(&env.ctx.account_data(&env.trader)).unwrap();
    assert!(
        !trader.positions.entries.is_empty(),
        "user now holds a position on the guarded account"
    );
}
