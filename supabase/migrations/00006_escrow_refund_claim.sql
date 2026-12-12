-- ----------------------------------------------------------------------------
-- 00005 — refund claim state on escrow_transactions
--
-- The dispute refund path must claim its escrow row BEFORE it calls Razorpay:
-- the refund endpoint has no idempotency key, so two concurrent attempts on
-- the same payment would refund the client twice. A status-guarded update
-- (locked -> refunding) makes the claim atomic — only one caller can win, and
-- the loser gets zero rows back and stops before the API call.
--
-- A claim left behind by a crash stays 'refunding'. Retries then fail closed:
-- no second refund is ever attempted. Support checks the Razorpay dashboard
-- and, when no refund exists, resets the row to 'locked' to allow a retry.
-- ----------------------------------------------------------------------------

alter type public.escrow_status add value if not exists 'refunding';

comment on type public.escrow_status is
  'locked = money held, refunding = refund claimed (in flight), refunded = returned to client, released = paid to freelancer.';
