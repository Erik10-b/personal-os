-- Retire the Padel mini-app without deleting historical tournament data.
-- Run this migration in Supabase as part of retiring the /padel route.
-- Leaving the old public_all policies in place would keep the tables writable
-- directly through Supabase even after removing the frontend.
drop policy if exists "public_all" on public.padel_players;
drop policy if exists "public_all" on public.padel_tournament;
drop policy if exists "public_all" on public.padel_rounds;
drop policy if exists "public_all" on public.padel_matches;

revoke all privileges on table
  public.padel_players,
  public.padel_tournament,
  public.padel_rounds,
  public.padel_matches
from anon, authenticated;
