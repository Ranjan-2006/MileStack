-- Atomically fund a milestone and make repeated / concurrent callbacks safe.
create or replace function public.mark_milestone_funded(
  p_milestone_id uuid,
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_amount_paise bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_milestone public.milestones%rowtype;
  v_transaction public.escrow_transactions%rowtype;
  v_expected_paise bigint;
begin
  select *
    into v_milestone
    from public.milestones
   where id = p_milestone_id
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Milestone not found.');
  end if;

  v_expected_paise := round(v_milestone.amount * 100)::bigint;
  if v_expected_paise <> p_amount_paise then
    return jsonb_build_object(
      'ok', false,
      'error', 'Paid amount does not match the milestone amount.'
    );
  end if;

  select *
    into v_transaction
    from public.escrow_transactions
   where razorpay_order_id = p_razorpay_order_id;

  if found then
    if v_transaction.milestone_id <> p_milestone_id
       or v_transaction.razorpay_payment_id is distinct from p_razorpay_payment_id then
      return jsonb_build_object(
        'ok', false,
        'error', 'This Razorpay order is already associated with a different payment.'
      );
    end if;

    if v_milestone.status = 'pending_deposit' then
      update public.milestones
         set status = 'funded_in_escrow'
       where id = p_milestone_id;

      update public.projects
         set status = 'active'
       where id = v_milestone.project_id
         and status = 'draft';

      return jsonb_build_object('ok', true, 'status', 'funded_in_escrow');
    end if;

    return jsonb_build_object(
      'ok', true,
      'status', v_milestone.status
    );
  end if;

  if v_milestone.status <> 'pending_deposit' then
    return jsonb_build_object(
      'ok', false,
      'duplicatePayment', true,
      'error', 'This milestone was already funded by another payment. Reconcile the additional captured payment in Razorpay.'
    );
  end if;

  insert into public.escrow_transactions (
    milestone_id,
    razorpay_order_id,
    razorpay_payment_id,
    amount,
    status
  ) values (
    p_milestone_id,
    p_razorpay_order_id,
    p_razorpay_payment_id,
    v_milestone.amount,
    'locked'
  );

  update public.milestones
     set status = 'funded_in_escrow'
   where id = p_milestone_id;

  update public.projects
     set status = 'active'
   where id = v_milestone.project_id
     and status = 'draft';

  return jsonb_build_object('ok', true, 'status', 'funded_in_escrow');
end;
$$;

revoke all on function public.mark_milestone_funded(uuid, text, text, bigint)
  from public, anon, authenticated;
grant execute on function public.mark_milestone_funded(uuid, text, text, bigint)
  to service_role;
