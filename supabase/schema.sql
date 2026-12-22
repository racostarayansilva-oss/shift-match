-- Shift Match: esquema do banco no Supabase (Postgres).
-- Rodar inteiro no SQL Editor do projeto. Pode rodar de novo sem perder dados.
--
-- Só o servidor do Shift Match (FastAPI) acessa estas tabelas, conectando direto
-- no Postgres. O RLS fica ligado e sem nenhuma política: assim a API pública do
-- Supabase (chave anon/publishable) não lê nem grava nada.

create table if not exists users (
  id               text primary key,
  email            text not null unique,
  password_hash    text not null,
  full_name        text not null default '',
  profile_type     text not null check (profile_type in ('company', 'freelancer')),
  cpf              text not null default '',
  category         text not null default '',
  experience_years text not null default '',
  city             text not null default '',
  state            text not null default '',
  phone            text not null default '',
  bio              text not null default '',
  avatar_base64    text,
  company_name     text not null default '',
  cac_verified     boolean not null default false,
  cac_status       text,
  cac_review_note  text,
  created_at       timestamptz not null default now()
);

create table if not exists gigs (
  id            text primary key,
  company_id    text not null references users(id) on delete cascade,
  company_name  text,
  company_logo  text,
  title         text not null,
  description   text not null default '',
  location      text not null default '',
  address       text,
  gig_date      text not null,
  hours         text not null default '',
  pay           double precision not null,
  tags          text[] not null default '{}',
  cover_base64  text,
  cover_url     text,
  requirements  text[] not null default '{}',
  benefits      text[] not null default '{}',
  dress_code    text,
  contact_name  text,
  status        text not null default 'open',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz
);
create index if not exists gigs_company_idx on gigs (company_id, created_at desc);
create index if not exists gigs_status_idx on gigs (status, created_at desc);

create table if not exists applications (
  id                text primary key,
  gig_id            text not null references gigs(id) on delete cascade,
  gig_title         text,
  gig_date          text,
  gig_pay           double precision,
  company_name      text,
  freelancer_id     text not null references users(id) on delete cascade,
  freelancer_name   text,
  freelancer_avatar text,
  message           text,
  status            text not null default 'applied',
  payment_status    text,
  created_at        timestamptz not null default now(),
  unique (gig_id, freelancer_id)
);
create index if not exists applications_freelancer_idx on applications (freelancer_id, created_at desc);

create table if not exists messages (
  id             text primary key,
  application_id text not null references applications(id) on delete cascade,
  gig_id         text,
  sender_id      text not null,
  sender_name    text,
  sender_type    text,
  receiver_id    text not null,
  content        text not null,
  created_at     timestamptz not null default now(),
  read_at        timestamptz
);
create index if not exists messages_app_idx on messages (application_id, created_at);
create index if not exists messages_unread_idx on messages (receiver_id) where read_at is null;

-- Avaliações e pagamentos ficam como histórico mesmo se a vaga for apagada: sem chave estrangeira.
create table if not exists reviews (
  id             text primary key,
  application_id text not null,
  gig_id         text,
  reviewer_id    text not null,
  reviewer_name  text,
  reviewer_type  text,
  reviewee_id    text not null,
  rating         integer not null check (rating between 1 and 5),
  comment        text not null default '',
  created_at     timestamptz not null default now(),
  unique (application_id, reviewer_id)
);
create index if not exists reviews_reviewee_idx on reviews (reviewee_id, created_at desc);

create table if not exists payments (
  id              text primary key,
  provider        text not null default 'infinitepay',
  application_id  text not null,
  gig_id          text,
  gig_title       text,
  company_id      text not null,
  freelancer_id   text,
  freelancer_name text,
  amount          double precision not null,
  currency        text not null default 'BRL',
  invoice_url     text,             -- link de pagamento da InfinitePay
  valid_until     timestamptz,      -- o link vence sozinho (a API não cancela links)
  transaction_nsu text,
  invoice_slug    text,
  capture_method  text,             -- pix | credit_card
  paid_amount     double precision, -- pode passar do valor quando o pagador parcela com juros
  receipt_url     text,
  status          text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz
);
create index if not exists payments_app_idx on payments (application_id, created_at desc);
create index if not exists payments_gig_idx on payments (gig_id);

-- Envio de certidão de antecedentes (CAC). O PDF fica no Storage (bucket cac-files)
-- só enquanto espera a revisão manual; file_path aponta para ele.
create table if not exists cac_attempts (
  id          text primary key,
  user_id     text not null references users(id) on delete cascade,
  user_name   text,
  user_cpf    text,
  user_email  text,
  approved    boolean not null default false,
  status      text not null,
  decided_by  text,
  reason      text,
  review_note text,
  ai_result   jsonb,
  file_path   text,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create index if not exists cac_attempts_status_idx on cac_attempts (status, created_at);
create index if not exists cac_attempts_user_idx on cac_attempts (user_id, status);

-- Troca do Asaas pela InfinitePay (17/12/2026), para bancos criados com a versão anterior.
alter table users    drop column if exists cpf_cnpj;
alter table users    drop column if exists asaas_customers;
drop index if exists payments_charge_idx;
alter table payments drop column if exists asaas_charge_id;
alter table payments drop column if exists asaas_env;
alter table payments drop column if exists asaas_status;
alter table payments drop column if exists due_date;
alter table payments alter column provider set default 'infinitepay';
alter table payments add column if not exists valid_until     timestamptz;
alter table payments add column if not exists transaction_nsu text;
alter table payments add column if not exists invoice_slug    text;
alter table payments add column if not exists capture_method  text;
alter table payments add column if not exists paid_amount     double precision;
alter table payments add column if not exists receipt_url     text;

-- Sessões: subir token_version (troca de senha) desconecta todos os aparelhos.
alter table users add column if not exists token_version integer not null default 0;

-- Confirmação do e-mail: contas que já existiam ficam confirmadas (default true);
-- o cadastro grava false e manda um código de 6 dígitos (só o hash fica aqui).
alter table users add column if not exists email_verified boolean not null default true;

-- Um CPF, uma conta de freelancer (a CAC comprova o CPF). Falha se ainda houver CPF repetido:
-- remova as contas duplicadas antes. O servidor também tenta criar este índice ao iniciar.
create unique index if not exists users_freelancer_cpf_uniq on users (cpf)
  where profile_type = 'freelancer' and cpf <> '';

create table if not exists email_verifications (
  id          text primary key,
  user_id     text not null references users(id) on delete cascade,
  code_hash   text not null,
  attempts    integer not null default 0,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists email_verifications_user_idx on email_verifications (user_id, created_at desc);

-- "Esqueci minha senha": código de 6 dígitos enviado por e-mail (só o hash fica aqui).
create table if not exists password_resets (
  id          text primary key,
  user_id     text not null references users(id) on delete cascade,
  code_hash   text not null,
  attempts    integer not null default 0,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists password_resets_user_idx on password_resets (user_id, created_at desc);

-- Aparelhos que recebem notificações (Expo Push). Um aparelho pertence a quem entrou por último nele.
create table if not exists push_tokens (
  token       text primary key,
  user_id     text not null references users(id) on delete cascade,
  platform    text,
  updated_at  timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on push_tokens (user_id);

alter table users        enable row level security;
alter table gigs         enable row level security;
alter table applications enable row level security;
alter table messages     enable row level security;
alter table reviews      enable row level security;
alter table payments     enable row level security;
alter table cac_attempts enable row level security;
alter table password_resets enable row level security;
alter table email_verifications enable row level security;
alter table push_tokens  enable row level security;
