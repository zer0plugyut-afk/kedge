//! Kedge Phoenix guard.
//!
//! A deposit-only margin guard for Phoenix perps. Each user gets two PDAs:
//!
//! * `guard` (`["guard", user]`) stores the user's settings: keeper key,
//!   per-top-up cap, daily cap and today's spend.
//! * `authority` (`["authority", user]`) is the Phoenix trader wallet. It owns
//!   the Phoenix trader account, the guard vault (its USDC token account) and
//!   its Phoenix collateral token account. Only this program can sign for it.
//!
//! What each party can do:
//!
//! * The user funds the vault with a plain SPL transfer, trades from their own
//!   wallet (set as the Phoenix position authority at `init`), changes limits,
//!   rotates or revokes the keeper, and is the only signer that can withdraw.
//!   Withdrawals pay out to a token account owned by the user, nowhere else.
//! * The keeper can call exactly one instruction, `keeper_deposit`, which moves
//!   USDC from this user's vault into this user's Phoenix account (Ember wrap,
//!   then Phoenix deposit) within the caps. It cannot withdraw, trade, change
//!   limits or move funds anywhere else. The program has no trade instruction.

use phoenix_rise::ix;
use phoenix_rise::ix::constants::{EMBER_PROGRAM_ID, PHOENIX_PROGRAM_ID, SPL_TOKEN_PROGRAM_ID};
use pinocchio::account_info::AccountInfo;
use pinocchio::instruction::{AccountMeta, Instruction, Signer};
use pinocchio::program_error::ProgramError;
use pinocchio::pubkey::{Pubkey, find_program_address};
use pinocchio::sysvars::Sysvar;
use pinocchio::sysvars::clock::Clock;
use pinocchio::sysvars::rent::Rent;
use pinocchio::{ProgramResult, entrypoint, msg, seeds};

pinocchio_pubkey::declare_id!("4fmjC7LmZcrQBj9ki8FSy3SoHJNrEAP3e9Jk1HBzcGYL");

entrypoint!(process_instruction);

pub const GUARD_SEED: &[u8] = b"guard";
pub const AUTHORITY_SEED: &[u8] = b"authority";
pub const SECONDS_PER_DAY: i64 = 86_400;
/// Max Phoenix positions requested when the trader account is registered.
pub const MAX_POSITIONS: u64 = 128;
/// Account metas per CPI. Fixed Phoenix accounts plus the dynamic trader
/// index and active trader buffer arenas.
const MAX_CPI_ACCOUNTS: usize = 20;

/// Instruction tags (first byte of instruction data).
pub mod tag {
    pub const INIT: u8 = 0;
    pub const KEEPER_DEPOSIT: u8 = 1;
    pub const USER_WITHDRAW: u8 = 2;
    pub const SET_LIMITS: u8 = 3;
    pub const SET_KEEPER: u8 = 4;
    pub const CLOSE: u8 = 5;
}

/// Custom errors, returned as `ProgramError::Custom(code)`.
pub mod error {
    pub const NOT_KEEPER: u32 = 6000;
    pub const KEEPER_REVOKED: u32 = 6001;
    pub const OVER_TOPUP_CAP: u32 = 6002;
    pub const OVER_DAILY_CAP: u32 = 6003;
    pub const NOT_USER: u32 = 6004;
    pub const BAD_GUARD: u32 = 6005;
    pub const BAD_AUTHORITY: u32 = 6006;
    pub const BAD_TRADER_ACCOUNT: u32 = 6007;
    pub const BAD_DESTINATION: u32 = 6008;
    pub const BAD_LIMITS: u32 = 6009;
    pub const ZERO_AMOUNT: u32 = 6010;
    pub const VAULT_NOT_EMPTY: u32 = 6011;
    pub const BAD_VAULT: u32 = 6012;
}

fn err(code: u32) -> ProgramError {
    ProgramError::Custom(code)
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

/// Fixed-layout guard state (little endian).
///
/// | offset | size | field             |
/// |--------|------|-------------------|
/// | 0      | 8    | discriminator     |
/// | 8      | 32   | user              |
/// | 40     | 32   | keeper            |
/// | 72     | 32   | phoenix trader    |
/// | 104    | 8    | max_topup         |
/// | 112    | 8    | daily_cap         |
/// | 120    | 8    | day (unix / 86400)|
/// | 128    | 8    | spent_today       |
/// | 136    | 8    | total_topped_up   |
/// | 144    | 1    | keeper_enabled    |
/// | 145    | 1    | guard bump        |
/// | 146    | 1    | authority bump    |
/// | 147    | 5    | padding           |
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct GuardState {
    pub user: Pubkey,
    pub keeper: Pubkey,
    pub trader_account: Pubkey,
    pub max_topup: u64,
    pub daily_cap: u64,
    pub day: i64,
    pub spent_today: u64,
    pub total_topped_up: u64,
    pub keeper_enabled: bool,
    pub guard_bump: u8,
    pub authority_bump: u8,
}

impl GuardState {
    pub const DISCRIMINATOR: [u8; 8] = *b"KDGPHXG1";
    pub const LEN: usize = 152;

    pub fn unpack(data: &[u8]) -> Result<Self, ProgramError> {
        if data.len() != Self::LEN || data[0..8] != Self::DISCRIMINATOR {
            return Err(err(error::BAD_GUARD));
        }
        let key = |o: usize| -> Pubkey { data[o..o + 32].try_into().unwrap() };
        let u = |o: usize| -> u64 { u64::from_le_bytes(data[o..o + 8].try_into().unwrap()) };
        Ok(Self {
            user: key(8),
            keeper: key(40),
            trader_account: key(72),
            max_topup: u(104),
            daily_cap: u(112),
            day: u(120) as i64,
            spent_today: u(128),
            total_topped_up: u(136),
            keeper_enabled: data[144] == 1,
            guard_bump: data[145],
            authority_bump: data[146],
        })
    }

    pub fn pack(&self, data: &mut [u8]) {
        data[0..8].copy_from_slice(&Self::DISCRIMINATOR);
        data[8..40].copy_from_slice(&self.user);
        data[40..72].copy_from_slice(&self.keeper);
        data[72..104].copy_from_slice(&self.trader_account);
        data[104..112].copy_from_slice(&self.max_topup.to_le_bytes());
        data[112..120].copy_from_slice(&self.daily_cap.to_le_bytes());
        data[120..128].copy_from_slice(&(self.day as u64).to_le_bytes());
        data[128..136].copy_from_slice(&self.spent_today.to_le_bytes());
        data[136..144].copy_from_slice(&self.total_topped_up.to_le_bytes());
        data[144] = self.keeper_enabled as u8;
        data[145] = self.guard_bump;
        data[146] = self.authority_bump;
        data[147..152].fill(0);
    }

    /// Pure cap check used by `keeper_deposit`. Rolls the daily window and
    /// returns the updated state, or the error the deposit must fail with.
    pub fn apply_topup(mut self, amount: u64, now_unix: i64) -> Result<Self, u32> {
        if !self.keeper_enabled {
            return Err(error::KEEPER_REVOKED);
        }
        if amount == 0 {
            return Err(error::ZERO_AMOUNT);
        }
        if amount > self.max_topup {
            return Err(error::OVER_TOPUP_CAP);
        }
        let today = now_unix.div_euclid(SECONDS_PER_DAY);
        if today != self.day {
            self.day = today;
            self.spent_today = 0;
        }
        let spent = self
            .spent_today
            .checked_add(amount)
            .ok_or(error::OVER_DAILY_CAP)?;
        if spent > self.daily_cap {
            return Err(error::OVER_DAILY_CAP);
        }
        self.spent_today = spent;
        self.total_topped_up = self.total_topped_up.saturating_add(amount);
        Ok(self)
    }
}

fn validate_limits(max_topup: u64, daily_cap: u64) -> ProgramResult {
    if max_topup == 0 || daily_cap == 0 || max_topup > daily_cap {
        msg!("kedge-guard: need 0 < max_topup <= daily_cap");
        return Err(err(error::BAD_LIMITS));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Entrypoint
// ---------------------------------------------------------------------------

pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    data: &[u8],
) -> ProgramResult {
    if program_id != &ID {
        return Err(ProgramError::IncorrectProgramId);
    }
    let (&t, rest) = data
        .split_first()
        .ok_or(ProgramError::InvalidInstructionData)?;
    match t {
        tag::INIT => init(accounts, rest),
        tag::KEEPER_DEPOSIT => keeper_deposit(accounts, rest),
        tag::USER_WITHDRAW => user_withdraw(accounts, rest),
        tag::SET_LIMITS => set_limits(accounts, rest),
        tag::SET_KEEPER => set_keeper(accounts, rest),
        tag::CLOSE => close(accounts),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

fn read_u64(data: &[u8], offset: usize) -> Result<u64, ProgramError> {
    data.get(offset..offset + 8)
        .map(|b| u64::from_le_bytes(b.try_into().unwrap()))
        .ok_or(ProgramError::InvalidInstructionData)
}

fn read_key(data: &[u8], offset: usize) -> Result<Pubkey, ProgramError> {
    data.get(offset..offset + 32)
        .map(|b| b.try_into().unwrap())
        .ok_or(ProgramError::InvalidInstructionData)
}

fn check_program(account: &AccountInfo, expected: &[u8; 32], label: &str) -> ProgramResult {
    if account.key() != expected {
        msg!(label);
        return Err(ProgramError::IncorrectProgramId);
    }
    Ok(())
}

fn phoenix_id() -> [u8; 32] {
    PHOENIX_PROGRAM_ID.to_bytes()
}

/// SPL token account: owner field at bytes 32..64, mint at 0..32, amount at 64..72.
fn token_owner_mint_amount(account: &AccountInfo) -> Result<(Pubkey, Pubkey, u64), ProgramError> {
    if !account.is_owned_by(&SPL_TOKEN_PROGRAM_ID.to_bytes()) {
        return Err(err(error::BAD_VAULT));
    }
    let data = account.try_borrow_data()?;
    if data.len() < 72 {
        return Err(err(error::BAD_VAULT));
    }
    Ok((
        data[32..64].try_into().unwrap(),
        data[0..32].try_into().unwrap(),
        u64::from_le_bytes(data[64..72].try_into().unwrap()),
    ))
}

/// Load and fully validate the guard account for `user`.
fn load_guard(guard: &AccountInfo) -> Result<GuardState, ProgramError> {
    if !guard.is_owned_by(&ID) {
        return Err(err(error::BAD_GUARD));
    }
    let state = GuardState::unpack(&guard.try_borrow_data()?)?;
    let expected = pinocchio::pubkey::create_program_address(
        &[GUARD_SEED, &state.user, &[state.guard_bump]],
        &ID,
    )?;
    if &expected != guard.key() {
        return Err(err(error::BAD_GUARD));
    }
    Ok(state)
}

fn check_authority(state: &GuardState, authority: &AccountInfo) -> ProgramResult {
    let expected = pinocchio::pubkey::create_program_address(
        &[AUTHORITY_SEED, &state.user, &[state.authority_bump]],
        &ID,
    )?;
    if &expected != authority.key() {
        return Err(err(error::BAD_AUTHORITY));
    }
    Ok(())
}

fn require_user(state: &GuardState, user: &AccountInfo) -> ProgramResult {
    if !user.is_signer() {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if user.key() != &state.user {
        msg!("kedge-guard: only the user can do this");
        return Err(err(error::NOT_USER));
    }
    Ok(())
}

/// Split the trailing dynamic accounts into (global_trader_index, active_trader_buffer).
fn tail(
    accounts: &[AccountInfo],
    fixed: usize,
    gti: usize,
    atb: usize,
) -> Result<(&[AccountInfo], &[AccountInfo]), ProgramError> {
    if accounts.len() != fixed + gti + atb || gti == 0 || atb == 0 {
        return Err(ProgramError::NotEnoughAccountKeys);
    }
    Ok((&accounts[fixed..fixed + gti], &accounts[fixed + gti..]))
}

// ---------------------------------------------------------------------------
// init
// ---------------------------------------------------------------------------

/// Data: keeper [32] | max_topup u64 | daily_cap u64
///
/// Accounts:
/// 0. user (signer, writable, pays rent)
/// 1. guard PDA (writable)
/// 2. authority PDA
/// 3. Phoenix trader account for the authority (writable)
/// 4. system program
/// 5. Phoenix program
/// 6. Phoenix log authority
/// 7. Phoenix global config
///
/// Creates the guard, registers a Phoenix trader account owned by the
/// authority PDA (skipped if it already exists, e.g. after `close`), and makes
/// the user's own wallet the Phoenix position authority so they trade as usual.
fn init(accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let [
        user,
        guard,
        authority,
        trader_account,
        system_program,
        phoenix_program,
        log_authority,
        global_config,
    ] = accounts
    else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !user.is_signer() {
        return Err(ProgramError::MissingRequiredSignature);
    }
    check_program(
        phoenix_program,
        &phoenix_id(),
        "kedge-guard: wrong Phoenix program",
    )?;
    let keeper = read_key(data, 0)?;
    let max_topup = read_u64(data, 32)?;
    let daily_cap = read_u64(data, 40)?;
    validate_limits(max_topup, daily_cap)?;

    let (guard_key, guard_bump) = find_program_address(&[GUARD_SEED, user.key()], &ID);
    if &guard_key != guard.key() {
        return Err(err(error::BAD_GUARD));
    }
    let (authority_key, authority_bump) = find_program_address(&[AUTHORITY_SEED, user.key()], &ID);
    if &authority_key != authority.key() {
        return Err(err(error::BAD_AUTHORITY));
    }
    // Phoenix trader PDA: ["trader", wallet, [pda_index, subaccount_index]].
    let (expected_trader, _) =
        find_program_address(&[b"trader", authority.key(), &[0u8, 0u8]], &phoenix_id());
    if &expected_trader != trader_account.key() {
        return Err(err(error::BAD_TRADER_ACCOUNT));
    }

    let guard_bump_b = [guard_bump];
    let guard_seeds = seeds!(GUARD_SEED, user.key(), &guard_bump_b);
    pinocchio_system::instructions::CreateAccount {
        from: user,
        to: guard,
        lamports: Rent::get()?.minimum_balance(GuardState::LEN),
        space: GuardState::LEN as u64,
        owner: &ID,
    }
    .invoke_signed(&[Signer::from(&guard_seeds)])?;

    let authority_bump_b = [authority_bump];
    let authority_seeds = seeds!(AUTHORITY_SEED, user.key(), &authority_bump_b);

    if trader_account.data_is_empty() {
        msg!("kedge-guard: register Phoenix trader owned by the guard authority");
        let register = ix::cpi::phoenix::RegisterTrader {
            phoenix_program,
            log_authority,
            global_config,
            payer: user,
            trader: authority,
            trader_account,
            system_program,
        };
        let mut scratch = ix::cpi::CpiScratch::<
            { ix::cpi::phoenix::RegisterTrader::ACCOUNT_COUNT },
            { ix::cpi::phoenix::RegisterTrader::DATA_LEN },
        >::new(phoenix_program);
        register.invoke_signed(
            ix::cpi::phoenix::RegisterTraderArgs::new(MAX_POSITIONS, 0, 0),
            &[Signer::from(&authority_seeds)],
            &mut scratch,
        )?;
    }

    // DelegateTrader: the authority PDA (trader wallet) makes the user's own
    // wallet the position authority, so the user keeps trading as normal.
    msg!("kedge-guard: delegate Phoenix position authority to the user");
    let disc = ix::PhoenixInstruction::DelegateTrader.discriminant();
    let metas = [
        AccountMeta::readonly(phoenix_program.key()),
        AccountMeta::readonly(log_authority.key()),
        AccountMeta::readonly(global_config.key()),
        AccountMeta::readonly_signer(authority.key()),
        AccountMeta::writable(trader_account.key()),
        AccountMeta::readonly(user.key()),
    ];
    let instruction = Instruction {
        program_id: phoenix_program.key(),
        data: &disc,
        accounts: &metas,
    };
    pinocchio::cpi::invoke_signed(
        &instruction,
        &[
            phoenix_program,
            log_authority,
            global_config,
            authority,
            trader_account,
            user,
        ],
        &[Signer::from(&authority_seeds)],
    )?;

    let state = GuardState {
        user: *user.key(),
        keeper,
        trader_account: *trader_account.key(),
        max_topup,
        daily_cap,
        day: Clock::get()?.unix_timestamp.div_euclid(SECONDS_PER_DAY),
        spent_today: 0,
        total_topped_up: 0,
        keeper_enabled: true,
        guard_bump,
        authority_bump,
    };
    state.pack(&mut guard.try_borrow_mut_data()?);
    msg!("kedge-guard: guard ready");
    Ok(())
}

// ---------------------------------------------------------------------------
// keeper_deposit
// ---------------------------------------------------------------------------

/// Data: amount u64 | gti_count u8 | atb_count u8
///
/// Accounts:
/// 0. keeper (signer)
/// 1. guard (writable)
/// 2. authority PDA
/// 3. Ember program
/// 4. Ember state
/// 5. USDC mint
/// 6. Phoenix canonical (collateral) mint (writable)
/// 7. guard vault: authority's USDC token account (writable)
/// 8. authority's Phoenix collateral token account (writable)
/// 9. Ember vault (writable)
/// 10. SPL token program
/// 11. Phoenix program
/// 12. Phoenix log authority
/// 13. Phoenix global config (writable)
/// 14. Phoenix trader account (writable)
/// 15. Phoenix global vault (writable)
/// 16. onward: global trader index arenas, then active trader buffer arenas
fn keeper_deposit(accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    const FIXED: usize = 16;
    let amount = read_u64(data, 0)?;
    let gti = *data.get(8).ok_or(ProgramError::InvalidInstructionData)? as usize;
    let atb = *data.get(9).ok_or(ProgramError::InvalidInstructionData)? as usize;
    if accounts.len() < FIXED {
        return Err(ProgramError::NotEnoughAccountKeys);
    }
    let (global_trader_index, active_trader_buffer) = tail(accounts, FIXED, gti, atb)?;
    let keeper = &accounts[0];
    let guard = &accounts[1];
    let authority = &accounts[2];
    let ember_program = &accounts[3];
    let trader_account = &accounts[14];

    let state = load_guard(guard)?;
    if !keeper.is_signer() {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if keeper.key() != &state.keeper {
        msg!("kedge-guard: signer is not this guard's keeper");
        return Err(err(error::NOT_KEEPER));
    }
    check_authority(&state, authority)?;
    if trader_account.key() != &state.trader_account {
        return Err(err(error::BAD_TRADER_ACCOUNT));
    }
    check_program(
        ember_program,
        &EMBER_PROGRAM_ID.to_bytes(),
        "kedge-guard: wrong Ember program",
    )?;
    check_program(
        &accounts[10],
        &SPL_TOKEN_PROGRAM_ID.to_bytes(),
        "kedge-guard: wrong token program",
    )?;
    check_program(
        &accounts[11],
        &phoenix_id(),
        "kedge-guard: wrong Phoenix program",
    )?;
    // The vault must belong to this user's authority (Ember enforces the
    // transfer authority too; this gives a clear error first).
    let (vault_owner, _, _) = token_owner_mint_amount(&accounts[7])?;
    if &vault_owner != authority.key() {
        return Err(err(error::BAD_VAULT));
    }

    let now = Clock::get()?.unix_timestamp;
    let next = state.apply_topup(amount, now).map_err(|code| {
        msg!(match code {
            error::OVER_TOPUP_CAP => "kedge-guard: amount is over the per-top-up cap",
            error::OVER_DAILY_CAP => "kedge-guard: amount is over the daily cap",
            error::KEEPER_REVOKED => "kedge-guard: keeper is revoked",
            _ => "kedge-guard: zero amount",
        });
        err(code)
    })?;
    // Persist before CPI so the state cannot be reused if anything re-enters.
    next.pack(&mut guard.try_borrow_mut_data()?);

    let bump = [state.authority_bump];
    let authority_seeds = seeds!(AUTHORITY_SEED, &state.user, &bump);
    let signer = [Signer::from(&authority_seeds)];

    msg!("kedge-guard: Ember wrap");
    ember_deposit(accounts, amount, &signer)?;
    msg!("kedge-guard: Phoenix deposit");
    let deposit = ix::cpi::phoenix::PhoenixDeposit {
        phoenix_program: &accounts[11],
        log_authority: &accounts[12],
        global_config: &accounts[13],
        trader: authority,
        trader_token_account: &accounts[8],
        trader_account,
        global_vault: &accounts[15],
        token_program: &accounts[10],
        global_trader_index,
        active_trader_buffer,
        permission_account: None,
    };
    let mut scratch = ix::cpi::CpiScratch::<
        { MAX_CPI_ACCOUNTS },
        { ix::cpi::phoenix::PhoenixDeposit::DATA_LEN },
    >::new(&accounts[11]);
    deposit.invoke_signed(
        ix::cpi::phoenix::PhoenixDepositArgs { amount },
        &signer,
        &mut scratch,
    )?;
    msg!("kedge-guard: topped up");
    Ok(())
}

#[inline(never)]
fn ember_deposit(accounts: &[AccountInfo], amount: u64, signer: &[Signer]) -> ProgramResult {
    let cpi = ix::cpi::ember::EmberDeposit {
        ember_program: &accounts[3],
        trader: &accounts[2],
        ember_state: &accounts[4],
        usdc_mint: &accounts[5],
        canonical_mint: &accounts[6],
        trader_usdc_account: &accounts[7],
        trader_phoenix_account: &accounts[8],
        ember_vault: &accounts[9],
        token_program: &accounts[10],
    };
    let mut scratch = ix::cpi::CpiScratch::<
        { ix::cpi::ember::EmberDeposit::ACCOUNT_COUNT },
        { ix::cpi::ember::EmberDeposit::DATA_LEN },
    >::new(&accounts[3]);
    cpi.invoke_signed(
        ix::cpi::ember::EmberDepositArgs { amount },
        signer,
        &mut scratch,
    )
}

// ---------------------------------------------------------------------------
// user_withdraw
// ---------------------------------------------------------------------------

/// Data: phoenix_amount u64 | ember_amount u64 | vault_amount u64 | gti u8 | atb u8
///
/// Each amount may be 0 to skip that leg:
/// 1. Phoenix withdraw (`phoenix_amount`) into the authority's collateral account,
/// 2. Ember unwrap (`ember_amount`) back to USDC in the guard vault,
/// 3. SPL transfer (`vault_amount`) from the guard vault to the user's own USDC account.
///
/// Accounts:
/// 0. user (signer)
/// 1. guard
/// 2. authority PDA
/// 3. Phoenix program
/// 4. Phoenix log authority
/// 5. Phoenix global config (writable)
/// 6. Phoenix trader account (writable)
/// 7. Phoenix perp asset map (writable)
/// 8. Phoenix global vault (writable)
/// 9. authority's Phoenix collateral token account (writable)
/// 10. SPL token program
/// 11. Phoenix withdraw queue (writable)
/// 12. Ember program
/// 13. Ember state
/// 14. USDC mint
/// 15. canonical mint (writable)
/// 16. guard vault (writable)
/// 17. Ember vault (writable)
/// 18. destination: a USDC token account owned by the user (writable)
/// 19. onward: global trader index arenas, then active trader buffer arenas
fn user_withdraw(accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    const FIXED: usize = 19;
    let phoenix_amount = read_u64(data, 0)?;
    let ember_amount = read_u64(data, 8)?;
    let vault_amount = read_u64(data, 16)?;
    let gti = *data.get(24).ok_or(ProgramError::InvalidInstructionData)? as usize;
    let atb = *data.get(25).ok_or(ProgramError::InvalidInstructionData)? as usize;
    if accounts.len() < FIXED {
        return Err(ProgramError::NotEnoughAccountKeys);
    }
    let (global_trader_index, active_trader_buffer) = tail(accounts, FIXED, gti, atb)?;
    let user = &accounts[0];
    let authority = &accounts[2];
    let state = load_guard(&accounts[1])?;
    require_user(&state, user)?;
    check_authority(&state, authority)?;
    if accounts[6].key() != &state.trader_account {
        return Err(err(error::BAD_TRADER_ACCOUNT));
    }
    check_program(
        &accounts[3],
        &phoenix_id(),
        "kedge-guard: wrong Phoenix program",
    )?;
    check_program(
        &accounts[10],
        &SPL_TOKEN_PROGRAM_ID.to_bytes(),
        "kedge-guard: wrong token program",
    )?;
    check_program(
        &accounts[12],
        &EMBER_PROGRAM_ID.to_bytes(),
        "kedge-guard: wrong Ember program",
    )?;
    if phoenix_amount == 0 && ember_amount == 0 && vault_amount == 0 {
        return Err(err(error::ZERO_AMOUNT));
    }

    let bump = [state.authority_bump];
    let authority_seeds = seeds!(AUTHORITY_SEED, &state.user, &bump);
    let signer = [Signer::from(&authority_seeds)];

    if phoenix_amount > 0 {
        msg!("kedge-guard: Phoenix withdraw (user signed)");
        let cpi = ix::cpi::phoenix::PhoenixWithdraw {
            phoenix_program: &accounts[3],
            log_authority: &accounts[4],
            global_config: &accounts[5],
            trader: authority,
            trader_account: &accounts[6],
            perp_asset_map: &accounts[7],
            global_vault: &accounts[8],
            trader_token_account: &accounts[9],
            token_program: &accounts[10],
            global_trader_index,
            active_trader_buffer,
            withdraw_queue: &accounts[11],
        };
        let mut scratch = ix::cpi::CpiScratch::<
            { MAX_CPI_ACCOUNTS },
            { ix::cpi::phoenix::PhoenixWithdraw::DATA_LEN },
        >::new(&accounts[3]);
        cpi.invoke_signed(
            ix::cpi::phoenix::PhoenixWithdrawArgs {
                amount: phoenix_amount,
            },
            &signer,
            &mut scratch,
        )?;
    }
    if ember_amount > 0 {
        msg!("kedge-guard: Ember unwrap");
        ember_withdraw(accounts, ember_amount, &signer)?;
    }
    if vault_amount > 0 {
        let destination = &accounts[18];
        let (dest_owner, dest_mint, _) = token_owner_mint_amount(destination)?;
        if &dest_owner != user.key() || &dest_mint != accounts[14].key() {
            msg!("kedge-guard: withdrawals only go to the user's own USDC account");
            return Err(err(error::BAD_DESTINATION));
        }
        let (vault_owner, _, _) = token_owner_mint_amount(&accounts[16])?;
        if &vault_owner != authority.key() {
            return Err(err(error::BAD_VAULT));
        }
        msg!("kedge-guard: vault to user");
        pinocchio_token::instructions::Transfer {
            from: &accounts[16],
            to: destination,
            authority,
            amount: vault_amount,
        }
        .invoke_signed(&signer)?;
    }
    Ok(())
}

#[inline(never)]
fn ember_withdraw(accounts: &[AccountInfo], amount: u64, signer: &[Signer]) -> ProgramResult {
    let cpi = ix::cpi::ember::EmberWithdraw {
        ember_program: &accounts[12],
        trader: &accounts[2],
        ember_state: &accounts[13],
        usdc_mint: &accounts[14],
        canonical_mint: &accounts[15],
        trader_usdc_account: &accounts[16],
        trader_phoenix_account: &accounts[9],
        ember_vault: &accounts[17],
        token_program: &accounts[10],
    };
    let mut scratch = ix::cpi::CpiScratch::<
        { ix::cpi::ember::EmberWithdraw::ACCOUNT_COUNT },
        { ix::cpi::ember::EmberWithdraw::MAX_DATA_LEN },
    >::new(&accounts[12]);
    cpi.invoke_signed(
        ix::cpi::ember::EmberWithdrawArgs {
            amount: Some(amount),
        },
        signer,
        &mut scratch,
    )
}

// ---------------------------------------------------------------------------
// settings
// ---------------------------------------------------------------------------

/// Data: max_topup u64 | daily_cap u64. Accounts: user (signer), guard (writable).
fn set_limits(accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let [user, guard] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let mut state = load_guard(guard)?;
    require_user(&state, user)?;
    let max_topup = read_u64(data, 0)?;
    let daily_cap = read_u64(data, 8)?;
    validate_limits(max_topup, daily_cap)?;
    state.max_topup = max_topup;
    state.daily_cap = daily_cap;
    state.pack(&mut guard.try_borrow_mut_data()?);
    Ok(())
}

/// Data: keeper [32] | enabled u8. Accounts: user (signer), guard (writable).
/// `enabled = 0` revokes the keeper; the user can re-enable or rotate it.
fn set_keeper(accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let [user, guard] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let mut state = load_guard(guard)?;
    require_user(&state, user)?;
    state.keeper = read_key(data, 0)?;
    state.keeper_enabled = *data.get(32).ok_or(ProgramError::InvalidInstructionData)? == 1;
    state.pack(&mut guard.try_borrow_mut_data()?);
    msg!(if state.keeper_enabled {
        "kedge-guard: keeper set"
    } else {
        "kedge-guard: keeper revoked"
    });
    Ok(())
}

/// Accounts: user (signer, writable), guard (writable), guard vault.
/// Closes the guard state and refunds its rent once the vault is empty. The
/// Phoenix trader account stays registered to the authority PDA, so `init`
/// can re-open the same guard later.
fn close(accounts: &[AccountInfo]) -> ProgramResult {
    let [user, guard, vault] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let state = load_guard(guard)?;
    require_user(&state, user)?;
    let (authority_key, _) = find_program_address(&[AUTHORITY_SEED, &state.user], &ID);
    let (vault_owner, _, vault_amount) = token_owner_mint_amount(vault)?;
    if vault_owner != authority_key {
        return Err(err(error::BAD_VAULT));
    }
    if vault_amount != 0 {
        msg!("kedge-guard: withdraw the vault before closing");
        return Err(err(error::VAULT_NOT_EMPTY));
    }
    {
        let mut data = guard.try_borrow_mut_data()?;
        data.fill(0);
    }
    let lamports = guard.lamports();
    *user.try_borrow_mut_lamports()? += lamports;
    *guard.try_borrow_mut_lamports()? = 0;
    guard.resize(0)?;
    // SAFETY: lamports drained and data cleared above.
    unsafe { guard.assign(&pinocchio_system::ID) };
    Ok(())
}

#[cfg(test)]
mod unit {
    use super::*;

    fn state() -> GuardState {
        GuardState {
            user: [1; 32],
            keeper: [2; 32],
            trader_account: [3; 32],
            max_topup: 100,
            daily_cap: 250,
            day: 10,
            spent_today: 0,
            total_topped_up: 0,
            keeper_enabled: true,
            guard_bump: 254,
            authority_bump: 253,
        }
    }

    #[test]
    fn pack_roundtrip() {
        let mut buf = [0u8; GuardState::LEN];
        state().pack(&mut buf);
        assert_eq!(GuardState::unpack(&buf).unwrap(), state());
    }

    #[test]
    fn caps() {
        let day = 10 * SECONDS_PER_DAY;
        let s = state().apply_topup(100, day).unwrap();
        let s = s.apply_topup(100, day + 5).unwrap();
        assert_eq!(s.apply_topup(51, day + 6), Err(error::OVER_DAILY_CAP));
        assert_eq!(s.apply_topup(101, day), Err(error::OVER_TOPUP_CAP));
        assert_eq!(s.apply_topup(0, day), Err(error::ZERO_AMOUNT));
        // Next UTC day resets the window.
        let s = s.apply_topup(100, day + SECONDS_PER_DAY).unwrap();
        assert_eq!(s.spent_today, 100);
        assert_eq!(s.total_topped_up, 300);
        let mut off = s;
        off.keeper_enabled = false;
        assert_eq!(off.apply_topup(1, day), Err(error::KEEPER_REVOKED));
    }
}
