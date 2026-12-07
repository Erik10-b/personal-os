-- Personal OS · Duplikatschutz für POST /api/capture (Hermes / Telegram)
-- Jeder Capture-Request mit idempotency_key reserviert zuerst den Schlüssel hier.
-- Ein zweiter Request mit demselben Schlüssel bekommt den bestehenden Datensatz zurück
-- statt einen zweiten anzulegen. record_id ist NULL, solange der erste Request noch speichert.
--
-- Nur der Service-Role-Client (Route /api/capture) greift darauf zu. RLS ist aktiv,
-- es gibt bewusst KEINE Policy: angemeldete Nutzer und anon sehen nichts.

create table capture_keys (
  key         text primary key check (char_length(key) between 1 and 200),
  user_id     uuid not null references auth.users(id) on delete cascade,
  type        text not null check (type in ('todo', 'event', 'note')),
  record_id   uuid,
  created_at  timestamptz not null default now()
);

create index idx_capture_keys_created on capture_keys(created_at);

alter table capture_keys enable row level security;
