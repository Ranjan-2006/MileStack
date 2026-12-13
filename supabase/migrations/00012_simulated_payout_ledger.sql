-- Record demo payouts separately from real Razorpay transfer IDs.
alter table public.escrow_transactions
  add column simulated_payout_id text,
  add column simulated_payout_at timestamptz;

create unique index escrow_transactions_simulated_payout_id_idx
  on public.escrow_transactions (simulated_payout_id)
  where simulated_payout_id is not null;

alter table public.escrow_transactions
  add constraint escrow_transactions_simulated_payout_pair_check
  check ((simulated_payout_id is null) = (simulated_payout_at is null));
