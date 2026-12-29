-- Chat Interno da Loja — Supabase EXISTENTE (sem projeto novo).
-- Seguro para rodar em projeto que já tem romaneio/CRM/clientes:
-- cria SOMENTE objetos com prefixo chat_ (tabelas, função, policies, índice)
-- e o bucket privado chat-anexos. Não apaga nem altera tabelas existentes.
-- Rodar de novo é seguro (idempotente).
-- Cadastro na hora: cada pessoa da equipe (4 vendedores, caixa, ADM e
-- suporte) cria a conta na tela do chat com nome + senha + setor
-- (e-mail interno nome@chat.loja.local). O perfil nasce
-- PENDENTE (ativo=false) e sem acesso a mensagens/anexos; o responsável
-- confere quem é e ativa (ver fim deste arquivo). Para isso, no Supabase:
-- Authentication > Providers > Email: signup LIGADO e Confirm email
-- DESLIGADO (o e-mail interno não recebe mensagem). Ver README.

create extension if not exists pgcrypto;

create table if not exists public.chat_perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  papel text not null default 'vendedor' check (papel in ('vendedor','caixa','adm','suporte','responsavel')),
  ativo boolean not null default false,
  criado_em timestamptz not null default now()
);

-- Se a tabela já existia com default true, corrige: perfil novo nasce pendente.
alter table public.chat_perfis alter column ativo set default false;
alter table public.chat_perfis alter column papel set default 'vendedor';
-- Setores novos em tabela já criada (idempotente): troca o check antigo
-- (vendedor/responsavel) pelo novo. Não apaga perfil nenhum.
alter table public.chat_perfis drop constraint if exists chat_perfis_papel_check;
alter table public.chat_perfis add constraint chat_perfis_papel_check
  check (papel in ('vendedor','caixa','adm','suporte','responsavel'));

create table if not exists public.chat_salas (
  id text primary key,
  nome text not null,
  descricao text,
  ordem int not null default 0
);

create table if not exists public.chat_mensagens (
  id uuid primary key default gen_random_uuid(),
  -- Sala: sala_id preenchido e destinatario_id nulo.
  -- Privado 1 a 1: sala_id nulo e destinatario_id = a outra pessoa.
  sala_id text references public.chat_salas(id),
  destinatario_id uuid references public.chat_perfis(id),
  autor_id uuid not null references public.chat_perfis(id),
  texto text check (texto is null or char_length(btrim(texto)) between 1 and 2000),
  anexo_path text,
  anexo_nome text,
  anexo_tipo text,
  anexo_tamanho bigint check (anexo_tamanho is null or anexo_tamanho between 1 and 10485760),
  criado_em timestamptz not null default now(),
  constraint chat_mensagens_conteudo_check
    check (coalesce(btrim(texto), '') <> '' or anexo_path is not null),
  constraint chat_mensagens_destino_check
    check ((sala_id is not null) <> (destinatario_id is not null)),
  constraint chat_mensagens_privado_outro_check
    check (destinatario_id is null or destinatario_id <> autor_id)
);

-- Se uma versão anterior do chat já criou chat_mensagens sem anexo, completa.
alter table public.chat_mensagens add column if not exists anexo_path text;
alter table public.chat_mensagens add column if not exists anexo_nome text;
alter table public.chat_mensagens add column if not exists anexo_tipo text;
alter table public.chat_mensagens add column if not exists anexo_tamanho bigint;
alter table public.chat_mensagens alter column texto drop not null;
-- Privado 1 a 1 em tabela já criada (idempotente, não apaga mensagem nenhuma):
alter table public.chat_mensagens add column if not exists destinatario_id uuid
  references public.chat_perfis(id);
alter table public.chat_mensagens alter column sala_id drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chat_mensagens_conteudo_check') then
    alter table public.chat_mensagens add constraint chat_mensagens_conteudo_check
      check (coalesce(btrim(texto), '') <> '' or anexo_path is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chat_mensagens_destino_check') then
    alter table public.chat_mensagens add constraint chat_mensagens_destino_check
      check ((sala_id is not null) <> (destinatario_id is not null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chat_mensagens_privado_outro_check') then
    alter table public.chat_mensagens add constraint chat_mensagens_privado_outro_check
      check (destinatario_id is null or destinatario_id <> autor_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chat_mensagens_anexo_tamanho_check') then
    alter table public.chat_mensagens add constraint chat_mensagens_anexo_tamanho_check
      check (anexo_tamanho is null or anexo_tamanho between 1 and 10485760);
  end if;
end $$;
create index if not exists chat_mensagens_sala_data_idx
  on public.chat_mensagens (sala_id, criado_em desc);
create index if not exists chat_mensagens_privado_data_idx
  on public.chat_mensagens (destinatario_id, autor_id, criado_em desc);

create table if not exists public.chat_leituras (
  usuario_id uuid not null references public.chat_perfis(id) on delete cascade,
  sala_id text not null references public.chat_salas(id),
  ultima_leitura_em timestamptz not null default now(),
  primary key (usuario_id, sala_id)
);

-- Não lidas do privado: última leitura de cada um por conversa 1 a 1.
create table if not exists public.chat_leituras_privadas (
  usuario_id uuid not null references public.chat_perfis(id) on delete cascade,
  outro_id uuid not null references public.chat_perfis(id) on delete cascade,
  ultima_leitura_em timestamptz not null default now(),
  primary key (usuario_id, outro_id),
  check (usuario_id <> outro_id)
);

insert into public.chat_salas (id, nome, descricao, ordem) values
  ('geral',   'Geral',    'Avisos rápidos de toda a loja', 1),
  ('balcao',  'Balcão',   'Atendimento e pedidos do balcão', 2),
  ('entregas','Entregas', 'Romaneio, motorista e rota', 3),
  ('avisos',  'Avisos',   'Comunicados importantes', 4)
on conflict (id) do update set nome = excluded.nome,
  descricao = excluded.descricao, ordem = excluded.ordem;

-- Quem é da equipe: usuário autenticado COM perfil ativo no chat.
-- security definer evita recursão de RLS ao consultar chat_perfis.
create or replace function public.chat_eh_equipe()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.chat_perfis
    where id = auth.uid() and ativo
  );
$$;
revoke all on function public.chat_eh_equipe() from public, anon;
grant execute on function public.chat_eh_equipe() to authenticated;

-- Perfil ativo? (para só mandar privado para quem já foi liberado)
create or replace function public.chat_perfil_ativo(p_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.chat_perfis where id = p_id and ativo);
$$;
revoke all on function public.chat_perfil_ativo(uuid) from public, anon;
grant execute on function public.chat_perfil_ativo(uuid) to authenticated;

-- Pode ler este anexo? Dono da pasta, ou mensagem de sala com esse anexo,
-- ou mensagem privada com esse anexo em que eu sou autor/destinatário.
-- Sem isso, qualquer equipe com o caminho leria foto/áudio privado alheio.
create or replace function public.chat_pode_ler_anexo(p_path text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.chat_eh_equipe() and (
    (storage.foldername(p_path))[1] = auth.uid()::text
    or exists (
      select 1 from public.chat_mensagens m
      where m.anexo_path = p_path
        and (m.sala_id is not null
             or m.autor_id = auth.uid()
             or m.destinatario_id = auth.uid())
    )
  );
$$;
revoke all on function public.chat_pode_ler_anexo(text) from public, anon;
grant execute on function public.chat_pode_ler_anexo(text) to authenticated;

alter table public.chat_perfis    enable row level security;
alter table public.chat_salas     enable row level security;
alter table public.chat_mensagens enable row level security;
alter table public.chat_leituras  enable row level security;
alter table public.chat_leituras_privadas enable row level security;

-- Sem policies para anon. Só remove/recria policies com prefixo chat_,
-- nunca policies de outros sistemas que dividem o projeto.
drop policy if exists "chat_equipe_le_perfis"      on public.chat_perfis;
drop policy if exists "chat_proprio_le_perfil"     on public.chat_perfis;
drop policy if exists "chat_proprio_cria_perfil_pendente" on public.chat_perfis;
drop policy if exists "chat_equipe_le_salas"       on public.chat_salas;
drop policy if exists "chat_equipe_le_mensagens"   on public.chat_mensagens;
drop policy if exists "chat_equipe_envia_mensagem" on public.chat_mensagens;
drop policy if exists "chat_dono_le_leituras"      on public.chat_leituras;
drop policy if exists "chat_dono_grava_leituras"   on public.chat_leituras;
drop policy if exists "chat_dono_atualiza_leituras" on public.chat_leituras;
drop policy if exists "chat_dono_le_leituras_privadas" on public.chat_leituras_privadas;
drop policy if exists "chat_dono_grava_leituras_privadas" on public.chat_leituras_privadas;
drop policy if exists "chat_dono_atualiza_leituras_privadas" on public.chat_leituras_privadas;

create policy "chat_equipe_le_perfis" on public.chat_perfis
  for select to authenticated using (public.chat_eh_equipe());

-- Pendente enxerga SÓ o próprio perfil (para a tela "aguardando liberação").
create policy "chat_proprio_le_perfil" on public.chat_perfis
  for select to authenticated using (id = auth.uid());

-- Cadastro na hora: cria SÓ o próprio perfil, sempre pendente, no setor
-- escolhido (vendedor/caixa/adm/suporte). 'responsavel' NÃO entra aqui:
-- ninguém se declara responsável; só o responsável promove depois.
-- Não há policy de update para o usuário: ninguém se ativa nem se promove
-- sozinho. Quem ativa é o responsável no SQL Editor/Table Editor.
create policy "chat_proprio_cria_perfil_pendente" on public.chat_perfis
  for insert to authenticated
  with check (
    id = auth.uid()
    and ativo = false
    and papel in ('vendedor','caixa','adm','suporte')
    and char_length(btrim(nome)) between 2 and 60
  );

create policy "chat_equipe_le_salas" on public.chat_salas
  for select to authenticated using (public.chat_eh_equipe());

-- Sala: toda a equipe ativa lê. Privado: SÓ autor e destinatário.
-- (Realtime respeita esta policy: privada não é entregue a terceiro.)
create policy "chat_equipe_le_mensagens" on public.chat_mensagens
  for select to authenticated using (
    public.chat_eh_equipe()
    and (sala_id is not null
         or autor_id = auth.uid()
         or destinatario_id = auth.uid())
  );

-- Só envia como si mesmo. Privado só para outra pessoa com perfil ativo;
-- sala e privado nunca juntos (constraint de destino também trava).
create policy "chat_equipe_envia_mensagem" on public.chat_mensagens
  for insert to authenticated
  with check (
    public.chat_eh_equipe()
    and autor_id = auth.uid()
    and ((sala_id is not null and destinatario_id is null)
         or (sala_id is null and destinatario_id is not null
             and destinatario_id <> auth.uid()
             and public.chat_perfil_ativo(destinatario_id)))
  );

create policy "chat_dono_le_leituras" on public.chat_leituras
  for select to authenticated using (usuario_id = auth.uid() and public.chat_eh_equipe());

create policy "chat_dono_grava_leituras" on public.chat_leituras
  for insert to authenticated
  with check (usuario_id = auth.uid() and public.chat_eh_equipe());

create policy "chat_dono_atualiza_leituras" on public.chat_leituras
  for update to authenticated
  using (usuario_id = auth.uid() and public.chat_eh_equipe())
  with check (usuario_id = auth.uid() and public.chat_eh_equipe());

create policy "chat_dono_le_leituras_privadas" on public.chat_leituras_privadas
  for select to authenticated using (usuario_id = auth.uid() and public.chat_eh_equipe());

create policy "chat_dono_grava_leituras_privadas" on public.chat_leituras_privadas
  for insert to authenticated
  with check (usuario_id = auth.uid() and public.chat_eh_equipe());

create policy "chat_dono_atualiza_leituras_privadas" on public.chat_leituras_privadas
  for update to authenticated
  using (usuario_id = auth.uid() and public.chat_eh_equipe())
  with check (usuario_id = auth.uid() and public.chat_eh_equipe());

-- ============================================================
-- ANEXOS: bucket PRIVADO chat-anexos (foto/PDF/arquivo/áudio até 10 MB).
-- Áudio gravado no navegador: Chrome/Android manda audio/webm, iPhone/Safari
-- audio/mp4; também aceita audio/ogg e audio/mpeg (mp3) anexado pelo clipe.
-- Rodar este schema de novo atualiza allowed_mime_types do bucket (idempotente).
-- Nada público: só autenticado com perfil ativo envia e lê, e a leitura
-- no site é por link assinado temporário (5 minutos).
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-anexos', 'chat-anexos', false, 10485760,
  array[
    'application/pdf',
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'text/plain', 'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "chat_equipe_le_anexos"   on storage.objects;
drop policy if exists "chat_equipe_envia_anexo" on storage.objects;
drop policy if exists "chat_dono_apaga_anexo"   on storage.objects;

create policy "chat_equipe_le_anexos" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-anexos' and public.chat_pode_ler_anexo(name));

-- Enviar: só equipe ativa, e só dentro da própria pasta (auth.uid()/arquivo).
create policy "chat_equipe_envia_anexo" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-anexos'
    and public.chat_eh_equipe()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Apagar: só o dono do arquivo. Sem policy de update.
create policy "chat_dono_apaga_anexo" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'chat-anexos'
    and public.chat_eh_equipe()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Realtime das mensagens (idempotente: só adiciona se ainda não estiver).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'chat_mensagens'
  ) then
    alter publication supabase_realtime add table public.chat_mensagens;
  end if;
end $$;

-- Conferência rápida (opcional): deve listar só objetos chat_ criados.
-- select tablename from pg_tables where schemaname='public' and tablename like 'chat_%';

-- ============================================================
-- LIBERAÇÃO (responsável): cada pessoa cria a conta na tela do chat
-- (nome + senha + setor: vendedor/caixa/adm/suporte) e fica pendente.
-- Confira pessoalmente quem é e o setor, e ative um por um:
--
--   update public.chat_perfis set ativo = true
--   where nome = 'Carlos' and ativo = false;   -- repita trocando o nome
--
-- Se a pessoa escolheu o setor errado, corrija ao liberar, ex.:
--   update public.chat_perfis set ativo = true, papel = 'caixa'
--   where nome = 'Maria' and ativo = false;
--
-- Ou pelo Table Editor: chat_perfis > linha da pessoa > confira papel
-- (vendedor/caixa/adm/suporte) > ativo = true.
-- Ver quem está esperando (com o setor escolhido):
--   select nome, papel, criado_em from public.chat_perfis where ativo = false;
--
-- PRIMEIRO responsável: crie sua conta na tela e rode uma vez:
--   update public.chat_perfis
--   set ativo = true, papel = 'responsavel' where nome = 'Ewerton';
--
-- Para desligar alguém: update public.chat_perfis set ativo = false where nome = '...';
-- Cadastro estranho/desconhecido: NÃO ative; apague o usuário em
-- Authentication > Users (o perfil some junto, on delete cascade).
-- ============================================================
