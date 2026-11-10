-- Feature: Shared vault member account visibility
-- Setting: Allow members to view each other's account lists (default OFF)
-- Development environment only

-- 1. Add setting column to vaults table
alter table public.vaults
  add column if not exists allow_member_account_visibility boolean not null default false;

-- 2. Validation trigger to ensure only Shared vaults can have this setting enabled
create or replace function public.validate_shared_vault_account_visibility()
returns trigger
language plpgsql
as $$
begin
  if new.allow_member_account_visibility and new.vault_type <> 'Shared' then
    raise exception 'Only Shared vaults can enable member account visibility.';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_shared_vault_account_visibility on public.vaults;
create trigger validate_shared_vault_account_visibility
before insert or update of allow_member_account_visibility, vault_type on public.vaults
for each row
execute function public.validate_shared_vault_account_visibility();

-- 3. Security definer helper to retrieve member accounts safely
-- Rules enforced:
--  - Caller must be an authenticated member of the shared vault
--  - Vault must have allow_member_account_visibility = true
--  - Does NOT expose personal balances, account transactions, or personal vault data
create or replace function public.get_shared_vault_member_accounts(p_shared_vault_id integer)
returns table (
  id integer,
  name text,
  type text,
  owner_vault_id integer,
  owner_display_name text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_vault_id integer;
  v_is_member boolean;
  v_allowed boolean;
begin
  -- Resolve caller's individual vault id from auth
  select v.id into v_caller_vault_id
  from public.vaults v
  where v.user_id = auth.uid()
    and v.vault_type = 'Individual'
  limit 1;

  if v_caller_vault_id is null then
    raise exception 'Unauthorized caller.';
  end if;

  -- Verify membership in shared vault
  select exists (
    select 1
    from public.vault_shares vs
    where vs.shared_vault_id = p_shared_vault_id
      and vs.individual_vault_id = v_caller_vault_id
  ) into v_is_member;

  if not v_is_member then
    raise exception 'Caller is not a member of this shared vault.';
  end if;

  -- Verify vault setting is enabled
  select sv.allow_member_account_visibility into v_allowed
  from public.vaults sv
  where sv.id = p_shared_vault_id
    and sv.vault_type = 'Shared';

  if not coalesce(v_allowed, false) then
    -- Return empty set when setting is OFF
    return;
  end if;

  -- Return accounts belonging to shared vault members (excluding balance!)
  return query
  select
    a.id,
    a.name::text,
    a.type::text,
    member_vault.id as owner_vault_id,
    coalesce(p.display_name, member_vault.name)::text as owner_display_name
  from public.vault_shares vs
  join public.vaults member_vault on member_vault.id = vs.individual_vault_id
  left join public.profiles p on p.id = member_vault.user_id
  join public.accounts a on a.vault_id = member_vault.id
  where vs.shared_vault_id = p_shared_vault_id
  order by owner_display_name asc, a.name asc;
end;
$$;
