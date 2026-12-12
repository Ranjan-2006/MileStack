-- ----------------------------------------------------------------------------
-- 00007 — extra captured payments for an already-funded milestone
--
-- A client can open Checkout twice (or pay after a webhook already funded the
-- milestone). Razorpay captures both payments, but only one is escrow for the
-- milestone. The funding path (lib/escrow.ts) now detects the extra capture
-- and records it here, then refunds it to the payer automatically.
--
--   pending      — recorded, refund not finished yet
--   refunded     — money returned to the payer (razorpay_refund_id kept)
--   needs_review — automatic refund failed; an admin must reconcile it in
--                  the Razorpay dashboard
--
-- Writes are service-role only. Project members may read the rows so the
-- extra payment is never invisible to the two parties.
-- ----------------------------------------------------------------------------

create table public.duplicate_payments (
  id                  uuid primary key default gen_random_uuid(),
  milestone_id        uuid not null references public.milestones (id) on delete cascade,
  razorpay_order_id   text not null,
  -- One row per payment: a webhook replay or a parallel verify call can
  -- never start a second refund for the same capture.
  razorpay_payment_id text not null unique,
  amount_paise        bigint not null check (amount_paise > 0),
  status              text not null default 'pending'
                      check (status in ('pending', 'refunded', 'needs_review')),
  razorpay_refund_id  text,
  note                text,
  created_at          timestamptz not null default now()
);

create index duplicate_payments_milestone_idx
  on public.duplicate_payments (milestone_id);

alter table public.duplicate_payments enable row level security;

create policy "duplicate_payments_select_member"
  on public.duplicate_payments for select
  to authenticated
  using (
    exists (
      select 1 from public.milestones m
      where m.id = duplicate_payments.milestone_id
        and public.is_project_member(m.project_id)
    )
  );

comment on table public.duplicate_payments is
  'Second captured payments for a milestone that was already funded — refunded automatically, or flagged needs_review for an admin.';
