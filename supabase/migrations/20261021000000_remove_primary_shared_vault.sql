-- Remove Primary Shared Vault feature
drop trigger if exists validate_primary_shared_vault on public.vaults;
drop function if exists public.validate_primary_shared_vault();
drop trigger if exists clear_primary_shared_vault_on_unshare on public.vault_shares;
drop function if exists public.clear_primary_shared_vault_on_unshare();
alter table public.vaults drop column if exists primary_shared_vault_id cascade;
