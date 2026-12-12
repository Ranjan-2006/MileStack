-- ----------------------------------------------------------------------------
-- 00008 — refund lease for duplicate_payments
--
-- A crash between "row recorded" and "refund finished" used to leave a row at
-- 'pending' forever, and the next retry read 'pending' as done. The column
-- below stamps when the current refund attempt started, so a retry can tell a
-- live attempt (leave it alone) from an abandoned one (claim it and retry).
-- ----------------------------------------------------------------------------

alter table public.duplicate_payments
  add column if not exists refund_claimed_at timestamptz not null default now();

comment on column public.duplicate_payments.refund_claimed_at is
  'When the current refund attempt started. A pending row older than the stale window (5 min) may be reclaimed and retried.';
