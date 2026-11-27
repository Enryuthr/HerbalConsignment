drop policy if exists "read businesses" on public.businesses;
drop policy if exists "insert own business" on public.businesses;
drop policy if exists "update own business" on public.businesses;
drop policy if exists "delete own business" on public.businesses;
create policy "read businesses" on public.businesses for select to authenticated
using (owner_id = (select auth.uid()) or private.is_business_member(id));
create policy "insert own business" on public.businesses for insert to authenticated
with check (owner_id = (select auth.uid()));
create policy "update own business" on public.businesses for update to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "delete own business" on public.businesses for delete to authenticated
using (owner_id = (select auth.uid()));

drop policy if exists "read memberships" on public.business_members;
drop policy if exists "insert memberships" on public.business_members;
drop policy if exists "update memberships" on public.business_members;
drop policy if exists "delete memberships" on public.business_members;
create policy "read memberships" on public.business_members for select to authenticated
using (user_id = (select auth.uid()) or private.is_business_owner(business_id));
create policy "insert memberships" on public.business_members for insert to authenticated with check (
  private.is_business_owner(business_id)
  or (user_id = (select auth.uid()) and role = 'owner' and exists (
    select 1 from public.businesses business where business.id = business_members.business_id and business.owner_id = (select auth.uid())
  ))
  or (user_id = (select auth.uid()) and role = private.business_invite_role(business_id))
);
create policy "update memberships" on public.business_members for update to authenticated
using (private.is_business_owner(business_id)) with check (private.is_business_owner(business_id));
create policy "delete memberships" on public.business_members for delete to authenticated
using (private.is_business_owner(business_id) and user_id <> (select auth.uid()));

drop policy if exists "read invites" on public.business_invites;
drop policy if exists "owner insert invites" on public.business_invites;
drop policy if exists "owner update invites" on public.business_invites;
drop policy if exists "delete invites" on public.business_invites;
create policy "read invites" on public.business_invites for select to authenticated
using (private.is_business_owner(business_id) or lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', '')));
create policy "owner insert invites" on public.business_invites for insert to authenticated
with check (private.is_business_owner(business_id));
create policy "owner update invites" on public.business_invites for update to authenticated
using (private.is_business_owner(business_id)) with check (private.is_business_owner(business_id));
create policy "delete invites" on public.business_invites for delete to authenticated
using (private.is_business_owner(business_id) or lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', '')));

drop policy if exists "owner read audit logs" on public.audit_logs;
drop policy if exists "member insert audit logs" on public.audit_logs;
create policy "owner read audit logs" on public.audit_logs for select to authenticated
using (private.is_business_owner(business_id));

drop policy if exists "member read products" on public.products;
drop policy if exists "owner manage products" on public.products;
create policy "member read products" on public.products for select to authenticated
using (private.is_business_member(business_id));

drop policy if exists "member read pharmacies" on public.pharmacies;
drop policy if exists "owner manage pharmacies" on public.pharmacies;
create policy "member read pharmacies" on public.pharmacies for select to authenticated
using (private.is_business_member(business_id));

drop policy if exists "member read delivery batches" on public.delivery_batches;
drop policy if exists "member insert delivery batches" on public.delivery_batches;
drop policy if exists "owner manage delivery batches" on public.delivery_batches;
create policy "member read delivery batches" on public.delivery_batches for select to authenticated
using (private.is_business_member(business_id));

drop policy if exists "member read delivery items" on public.delivery_items;
drop policy if exists "member insert delivery items" on public.delivery_items;
drop policy if exists "owner manage delivery items" on public.delivery_items;
create policy "member read delivery items" on public.delivery_items for select to authenticated
using (private.is_business_member(business_id));

drop policy if exists "member read sales reports" on public.sales_reports;
drop policy if exists "member insert sales reports" on public.sales_reports;
drop policy if exists "owner update sales reports" on public.sales_reports;
drop policy if exists "owner delete sales reports" on public.sales_reports;
create policy "member read sales reports" on public.sales_reports for select to authenticated
using (private.is_business_member(business_id));

drop policy if exists "member read sales items" on public.sales_items;
drop policy if exists "member insert sales items" on public.sales_items;
drop policy if exists "owner update sales items" on public.sales_items;
drop policy if exists "owner delete sales items" on public.sales_items;
create policy "member read sales items" on public.sales_items for select to authenticated
using (private.is_business_member(business_id));

drop policy if exists "member read inventory returns" on public.inventory_returns;
drop policy if exists "member insert inventory returns" on public.inventory_returns;
drop policy if exists "owner delete inventory returns" on public.inventory_returns;
create policy "member read inventory returns" on public.inventory_returns for select to authenticated
using (private.is_business_member(business_id));

drop policy if exists "member read payments" on public.payments;
drop policy if exists "member insert payments" on public.payments;
drop policy if exists "owner manage payments" on public.payments;
create policy "member read payments" on public.payments for select to authenticated
using (private.is_business_member(business_id));

drop policy if exists "owner manage expenses" on public.expenses;
create policy "owner read expenses" on public.expenses for select to authenticated
using (private.is_business_owner(business_id));

revoke insert, update, delete on public.products from anon, authenticated;
revoke insert, update, delete on public.pharmacies from anon, authenticated;
revoke insert, update, delete on public.delivery_batches from anon, authenticated;
revoke insert, update, delete on public.delivery_items from anon, authenticated;
revoke insert, update, delete on public.sales_reports from anon, authenticated;
revoke insert, update, delete on public.sales_items from anon, authenticated;
revoke insert, update, delete on public.inventory_returns from anon, authenticated;
revoke insert, update, delete on public.payments from anon, authenticated;
revoke insert, update, delete on public.expenses from anon, authenticated;
revoke insert, update, delete on public.supplier_payments from anon, authenticated;
revoke insert on public.audit_logs from anon, authenticated;

drop function if exists public.business_invite_role(uuid);
drop function if exists public.is_business_owner(uuid);
drop function if exists public.is_business_member(uuid);
drop function if exists public.business_role(uuid);

alter default privileges for role postgres in schema public revoke execute on functions from public, anon;
