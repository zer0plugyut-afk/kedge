# kedge-phoenix-guard

A deposit-only margin guard for [Phoenix](https://docs.phoenix.trade) perps on Solana. Rust, [Pinocchio](https://github.com/anza-xyz/pinocchio), and Phoenix's [`phoenix-rise`](https://crates.io/crates/phoenix-rise) CPI helpers (`cpi` feature).

**Status: tested locally, not deployed.** Phoenix has no devnet or testnet, and a mainnet deployment needs an audit and real funds.

## Design

Each user has two PDAs:

| PDA | Seeds | Role |
| --- | --- | --- |
| guard | `["guard", user]` | Stores the user, keeper key, per-top-up cap, daily cap, and today's spend |
| authority | `["authority", user]` | The Phoenix trader wallet. It owns the Phoenix trader account (`["trader", authority, [0, 0]]` under Phoenix), the guard vault (its USDC token account) and its Phoenix collateral token account |

Only this program can sign for `authority`, and only inside the instructions below.

| Tag | Instruction | Signer | What it does |
| --- | --- | --- | --- |
| 0 | `init(keeper, max_topup, daily_cap)` | user | Creates the guard. Registers a Phoenix trader account for the authority PDA (`RegisterTrader` CPI), then makes the user's wallet the Phoenix position authority (`DelegateTrader` CPI) so the user trades from their own wallet |
| 1 | `keeper_deposit(amount)` | keeper | Checks the caps, then moves USDC from the vault through Ember (`EmberDeposit`) into Phoenix margin (`PhoenixDeposit`), signed by the authority PDA |
| 2 | `user_withdraw(phoenix, ember, vault)` | user | Phoenix withdraw, then Ember unwrap, then vault → **the user's own USDC account** (owner and mint checked). Any leg can be 0 |
| 3 | `set_limits(max_topup, daily_cap)` | user | Requires `0 < max_topup <= daily_cap` |
| 4 | `set_keeper(keeper, enabled)` | user | Rotate the keeper or revoke it (`enabled = 0`) |
| 5 | `close` | user | Closes the guard state once the vault is empty. The Phoenix account stays with the authority PDA, so `init` can reopen it |

The keeper has exactly one instruction. The program has no trade instruction. Caps reset at 00:00 UTC.

Phoenix's own onboarding still applies: a new trader account needs Phoenix to enable its capabilities, the same as for any wallet. In the tests, the fixture's exchange admin does this, as it does for the fixture's own traders.

## Tests

The tests use [`phoenix-rise-litesvm-test`](https://crates.io/crates/phoenix-rise-litesvm-test), Phoenix's official Rise localnet fixture. With `PHOENIX_MAINNET_BPF_PROGRAMS=1` it fetches the deployed Phoenix, Ember and Hawkeye programs from mainnet over public RPC (read-only) and caches them. Nothing is sent to any cluster.

```bash
cargo build-sbf                      # Solana platform tools (Agave CLI)
PHOENIX_MAINNET_BPF_PROGRAMS=1 RISE_SDK_LOCALNET_REQUIRE_PROGRAMS=1 cargo test
```

| Test | Proves |
| --- | --- |
| `init_hands_the_phoenix_account_to_the_guard_and_trading_to_the_user` | Phoenix records the authority PDA as the trader wallet and the user as the position authority |
| `keeper_tops_up_within_caps_and_caps_hold` | A keeper top-up moves USDC out of the vault and raises Phoenix collateral. Over the per-top-up cap fails (6002), over the daily cap fails (6003), filling exactly to the cap works, and the next UTC day resets the window |
| `only_the_keeper_can_top_up_and_only_while_enabled` | Any other signer fails (6000). After the user revokes, the keeper fails (6001). After re-enabling, it works again |
| `keeper_cannot_withdraw_or_change_settings` | Every withdraw leg signed by the keeper fails (6004), and so do `set_limits`, `set_keeper` and `close`. A direct Phoenix `withdraw_funds` by the keeper is refused by Phoenix (`IncorrectAuthority`). The vault is unchanged and the keeper receives nothing |
| `only_the_user_can_withdraw_and_only_to_themselves` | The user can't withdraw to someone else's account (6008). A full exit (Phoenix → Ember → vault → user) returns all the USDC, then `close` refunds the rent |
| `user_trades_from_own_wallet_keeper_cannot_trade` | The user places a Phoenix market order from their own wallet (position authority) on the guarded account. The same order from the keeper is refused by Phoenix (`IncorrectAuthority`) |

Unit tests cover the state layout and the cap arithmetic.

## Not covered

- No audit.
- No mainnet or devnet deployment. `declare_id!` is a fresh key, and its keypair is not in this repo.
- The keeper service doesn't call this program yet. On mainnet, the keeper's `decide()` output would drive `keeper_deposit`.
