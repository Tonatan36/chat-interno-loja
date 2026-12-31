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
-- Melhorias 28/12/2026 (rodar de novo, idempotente): aviso sonoro/notificação
-- (só no navegador), painel do responsável (liberar/desativar/corrigir setor
-- sem SQL), responder + reação 👍, fixar aviso no topo (responsável), foto de
-- perfil privada e editar/apagar a própria mensagem. Busca NÃO entra.
-- Fases 1-4 (28/12/2026, rodar de novo, idempotente): mensagem apagada
-- nunca fica fixada (trigger) e views de KPI chat_kpi_* (só responsável
-- no SQL Editor, sem grant p/ a equipe).
-- Operação da loja (28/12/2026, rodar de novo): status pendente/andamento/
-- resolvido, reações 👀✅⚠️, encaminhar sem vazar privado, enquetes,
-- Web Push (29/12/2026, rodar de novo): tabela chat_push_inscricoes
-- (RLS só o dono) + chat_push_registrar(). O disparo é a Edge Function
-- supabase/functions/chat-push via Database Webhook em chat_mensagens
-- INSERT; chave privada VAPID só como secret da função (ver README).
-- Avisos só responsável/ADM (configurável em chat_salas.somente_adm,
-- padrão ligado p/ Avisos) e "Li e entendi" em fixados. Sem busca.

create extension if not exists pgcrypto;

create table if not exists public.chat_perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  papel text not null default 'vendedor' check (papel in ('vendedor','caixa','adm','suporte','responsavel')),
  ativo boolean not null default false,
  foto_path text,
  criado_em timestamptz not null default now()
);

-- Se a tabela já existia com default true, corrige: perfil novo nasce pendente.
alter table public.chat_perfis alter column ativo set default false;
alter table public.chat_perfis alter column papel set default 'vendedor';
alter table public.chat_perfis add column if not exists foto_path text;
-- Setores novos em tabela já criada (idempotente): troca o check antigo
-- (vendedor/responsavel) pelo novo. Não apaga perfil nenhum.
alter table public.chat_perfis drop constraint if exists chat_perfis_papel_check;
alter table public.chat_perfis add constraint chat_perfis_papel_check
  check (papel in ('vendedor','caixa','adm','suporte','responsavel'));

create table if not exists public.chat_salas (
  id text primary key,
  nome text not null,
  descricao text,
  ordem int not null default 0,
  somente_adm boolean not null default false
);
alter table public.chat_salas add column if not exists somente_adm boolean not null default false;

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
  responde_a uuid references public.chat_mensagens(id) on delete set null,
  editado_em timestamptz,
  apagado_em timestamptz,
  fixado boolean not null default false,
  fixado_por uuid references public.chat_perfis(id),
  fixado_em timestamptz,
  status_operacional text check (status_operacional in ('pendente','andamento','resolvido')),
  status_por uuid references public.chat_perfis(id),
  status_em timestamptz,
  encaminhada_de uuid references public.chat_mensagens(id) on delete set null,
  enquete_opcoes jsonb check (enquete_opcoes is null or (jsonb_typeof(enquete_opcoes)='array' and jsonb_array_length(enquete_opcoes) between 2 and 6)),
  criado_em timestamptz not null default now(),
  constraint chat_mensagens_conteudo_check
    check (apagado_em is not null or coalesce(btrim(texto), '') <> '' or anexo_path is not null),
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
-- Responder/editar/apagar/fixar em tabela já criada (idempotente):
alter table public.chat_mensagens add column if not exists responde_a uuid
  references public.chat_mensagens(id) on delete set null;
alter table public.chat_mensagens add column if not exists editado_em timestamptz;
alter table public.chat_mensagens add column if not exists apagado_em timestamptz;
alter table public.chat_mensagens add column if not exists fixado boolean not null default false;
alter table public.chat_mensagens add column if not exists fixado_por uuid references public.chat_perfis(id);
alter table public.chat_mensagens add column if not exists fixado_em timestamptz;
-- Apagada pode ficar sem texto/anexo (apagar limpa o conteúdo): troca o check.
alter table public.chat_mensagens drop constraint if exists chat_mensagens_conteudo_check;
alter table public.chat_mensagens add constraint chat_mensagens_conteudo_check
  check (apagado_em is not null or coalesce(btrim(texto), '') <> '' or anexo_path is not null);
do $$
begin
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
alter table public.chat_mensagens add column if not exists status_operacional text;
alter table public.chat_mensagens add column if not exists status_por uuid references public.chat_perfis(id);
alter table public.chat_mensagens add column if not exists status_em timestamptz;
alter table public.chat_mensagens add column if not exists encaminhada_de uuid references public.chat_mensagens(id) on delete set null;
alter table public.chat_mensagens add column if not exists enquete_opcoes jsonb;
alter table public.chat_mensagens drop constraint if exists chat_mensagens_status_check;
alter table public.chat_mensagens add constraint chat_mensagens_status_check
  check (status_operacional is null or status_operacional in ('pendente','andamento','resolvido'));
alter table public.chat_mensagens drop constraint if exists chat_mensagens_enquete_check;
alter table public.chat_mensagens add constraint chat_mensagens_enquete_check
  check (enquete_opcoes is null or (jsonb_typeof(enquete_opcoes)='array' and jsonb_array_length(enquete_opcoes) between 2 and 6));
create index if not exists chat_mensagens_status_idx
  on public.chat_mensagens (status_operacional, criado_em desc) where sala_id is not null;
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

-- Reações operacionais 👍👀✅⚠️ (uma de cada por pessoa por mensagem).
create table if not exists public.chat_reacoes (
  mensagem_id uuid not null references public.chat_mensagens(id) on delete cascade,
  usuario_id uuid not null references public.chat_perfis(id) on delete cascade,
  emoji text not null default '👍' check (emoji in ('👍','👀','✅','⚠️')),
  criado_em timestamptz not null default now(),
  primary key (mensagem_id, usuario_id, emoji)
);
alter table public.chat_reacoes drop constraint if exists chat_reacoes_emoji_check;
alter table public.chat_reacoes add constraint chat_reacoes_emoji_check
  check (emoji in ('👍','👀','✅','⚠️'));

-- Enquete rápida: 1 voto por pessoa por mensagem-enquete (trocar = update).
create table if not exists public.chat_enquete_votos (
  mensagem_id uuid not null references public.chat_mensagens(id) on delete cascade,
  usuario_id uuid not null references public.chat_perfis(id) on delete cascade,
  opcao int not null check (opcao between 0 and 5),
  criado_em timestamptz not null default now(),
  primary key (mensagem_id, usuario_id)
);

-- "Li e entendi" explícito em aviso fixado (diferente do ✓✓ automático).
create table if not exists public.chat_confirmacoes (
  mensagem_id uuid not null references public.chat_mensagens(id) on delete cascade,
  usuario_id uuid not null references public.chat_perfis(id) on delete cascade,
  confirmado_em timestamptz not null default now(),
  primary key (mensagem_id, usuario_id)
);


-- Web Push: inscrição de cada aparelho (endpoint + chaves do navegador).
-- RLS: só o dono lê/apaga a sua; registrar é pela função abaixo (PC
-- compartilhado: o aparelho passa p/ quem entrou por último, sem a
-- pessoa nova enxergar a inscrição de quem usou antes).
create table if not exists public.chat_push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.chat_perfis(id) on delete cascade,
  endpoint text not null unique
    check (endpoint like 'https://%' and char_length(endpoint) <= 2048),
  p256dh text not null check (char_length(p256dh) between 10 and 200),
  auth text not null check (char_length(auth) between 10 and 200),
  user_agent text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists chat_push_inscricoes_usuario_idx
  on public.chat_push_inscricoes (usuario_id);

insert into public.chat_salas (id, nome, descricao, ordem, somente_adm) values
  ('geral',   'Geral',    'Avisos rápidos de toda a loja', 1, false),
  ('balcao',  'Balcão',   'Atendimento e pedidos do balcão', 2, false),
  ('entregas','Entregas', 'Romaneio, motorista e rota', 3, false),
  ('avisos',  'Avisos',   'Comunicados importantes', 4, true)
on conflict (id) do update set nome = excluded.nome,
  descricao = excluded.descricao, ordem = excluded.ordem;
-- somente_adm NÃO é sobrescrito no conflito: o responsável liga/desliga
-- pelo painel e rodar o schema de novo não desfaz a escolha dele.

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

-- Quem é o responsável ativo (painel de liberação e fixar aviso).
create or replace function public.chat_eh_responsavel()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.chat_perfis
    where id = auth.uid() and ativo and papel = 'responsavel'
  );
$$;
revoke all on function public.chat_eh_responsavel() from public, anon;
grant execute on function public.chat_eh_responsavel() to authenticated;

-- Posso ver esta mensagem? Sala: equipe ativa. Privada: só autor/destinatário.
create or replace function public.chat_pode_ver_mensagem(p_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.chat_eh_equipe() and exists (
    select 1 from public.chat_mensagens m
    where m.id = p_id
      and (m.sala_id is not null or m.autor_id = auth.uid() or m.destinatario_id = auth.uid())
  );
$$;
revoke all on function public.chat_pode_ver_mensagem(uuid) from public, anon;
grant execute on function public.chat_pode_ver_mensagem(uuid) to authenticated;

-- Responder só mensagem da MESMA conversa (mesma sala ou mesmo par privado):
-- não dá para citar privada alheia numa sala nem o contrário.
create or replace function public.chat_resposta_valida(
  p_responde_a uuid, p_sala_id text, p_destinatario_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p_responde_a is null or exists (
    select 1 from public.chat_mensagens m
    where m.id = p_responde_a
      and ((p_sala_id is not null and m.sala_id = p_sala_id)
        or (p_destinatario_id is not null and m.sala_id is null
            and ((m.autor_id = auth.uid() and m.destinatario_id = p_destinatario_id)
              or (m.autor_id = p_destinatario_id and m.destinatario_id = auth.uid()))))
  );
$$;
revoke all on function public.chat_resposta_valida(uuid, text, uuid) from public, anon;
grant execute on function public.chat_resposta_valida(uuid, text, uuid) to authenticated;

-- Perfil ativo? (para só mandar privado para quem já foi liberado)
create or replace function public.chat_perfil_ativo(p_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.chat_perfis where id = p_id and ativo);
$$;
revoke all on function public.chat_perfil_ativo(uuid) from public, anon;
grant execute on function public.chat_perfil_ativo(uuid) to authenticated;

-- Avisos só leitura p/ equipe quando somente_adm ligado: só responsável/ADM
-- postam (enquete/encaminhar p/ Avisos idem). Outras salas: equipe ativa.
create or replace function public.chat_pode_postar_sala(p_sala_id text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.chat_eh_equipe() and (
    p_sala_id is null
    or not exists (select 1 from public.chat_salas s
                   where s.id = p_sala_id and s.somente_adm)
    or exists (select 1 from public.chat_perfis pf
               where pf.id = auth.uid() and pf.ativo
                 and pf.papel in ('responsavel','adm'))
  );
$$;
revoke all on function public.chat_pode_postar_sala(text) from public, anon;
grant execute on function public.chat_pode_postar_sala(text) to authenticated;


-- Registrar a inscrição push do MEU aparelho. security definer só p/
-- transferir o endpoint no PC compartilhado (apaga a linha anterior do
-- mesmo aparelho); o dono gravado é sempre auth.uid(), nunca parâmetro.
create or replace function public.chat_push_registrar(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.chat_eh_equipe() then
    raise exception 'só equipe ativa registra notificação';
  end if;
  if p_endpoint is null or p_endpoint not like 'https://%'
     or char_length(p_endpoint) > 2048
     or char_length(coalesce(p_p256dh,'')) not between 10 and 200
     or char_length(coalesce(p_auth,'')) not between 10 and 200 then
    raise exception 'inscrição de notificação inválida';
  end if;
  delete from public.chat_push_inscricoes where endpoint = p_endpoint;
  insert into public.chat_push_inscricoes
    (usuario_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth,
          left(coalesce(p_user_agent,''), 300));
end;
$$;
revoke all on function public.chat_push_registrar(text,text,text,text)
  from public, anon;
grant execute on function public.chat_push_registrar(text,text,text,text)
  to authenticated;

-- Encaminhar sem vazar: só encaminha mensagem que EU posso ver, e o anexo
-- encaminhado tem que ser o MESMO da origem (não dá p/ apontar p/ arquivo
-- privado alheio inventando caminho). Texto vai como cópia do que eu vi.
create or replace function public.chat_encaminhamento_valido(
  p_origem uuid, p_anexo_path text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p_origem is null or exists (
    select 1 from public.chat_mensagens m
    where m.id = p_origem and m.apagado_em is null
      and (m.sala_id is not null or m.autor_id = auth.uid()
           or m.destinatario_id = auth.uid())
      and (p_anexo_path is null or p_anexo_path = m.anexo_path)
  );
$$;
revoke all on function public.chat_encaminhamento_valido(uuid, text) from public, anon;
grant execute on function public.chat_encaminhamento_valido(uuid, text) to authenticated;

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
    -- Foto de perfil: equipe ativa lê (link assinado), nunca público.
    or exists (select 1 from public.chat_perfis pf where pf.foto_path = p_path)
  );
$$;
revoke all on function public.chat_pode_ler_anexo(text) from public, anon;
grant execute on function public.chat_pode_ler_anexo(text) to authenticated;

-- Canal privado do "está digitando" (Broadcast efêmero, nada gravado):
-- sala = chat-sala-<sala> só p/ equipe ativa; privado =
-- chat-privado-<uuidA>-<uuidB> só p/ um dos dois do par. Terceiro não
-- entra no canal e não recebe nem o aviso de digitando alheio.
create or replace function public.chat_pode_canal_digitando(p_topico text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.chat_eh_equipe() and (
    p_topico in ('chat-sala-geral','chat-sala-balcao',
                 'chat-sala-entregas','chat-sala-avisos')
    or (p_topico ~ '^chat-privado-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (substring(p_topico from 14 for 36) = auth.uid()::text
             or substring(p_topico from 51 for 36) = auth.uid()::text))
  );
$$;
revoke all on function public.chat_pode_canal_digitando(text) from public, anon;
grant execute on function public.chat_pode_canal_digitando(text) to authenticated;

-- Canal privado da LIGAÇÃO só de áudio (sinalização WebRTC efêmera, nada
-- gravado; o áudio vai direto entre navegadores): chat-ligacao-<uuidA>-<uuidB>
-- só p/ um dos dois do par. Terceiro não entra e não vê oferta/candidatos.
create or replace function public.chat_pode_canal_ligacao(p_topico text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.chat_eh_equipe() and (
    p_topico ~ '^chat-ligacao-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (substring(p_topico from 14 for 36) = auth.uid()::text
         or substring(p_topico from 51 for 36) = auth.uid()::text)
  );
$$;
revoke all on function public.chat_pode_canal_ligacao(text) from public, anon;
grant execute on function public.chat_pode_canal_ligacao(text) to authenticated;

-- Proteção de colunas (RLS não limita coluna): pelo app, ninguém muda o
-- próprio ativo/papel/nome; só o responsável libera/desativa/corrige setor
-- (e não consegue se desativar/rebaixar, para não trancar o painel).
-- No SQL Editor/Table Editor auth.uid() é nulo: continua funcionando.
create or replace function public.chat_perfis_protege()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if public.chat_eh_responsavel() then
    if new.id = auth.uid() then
      new.ativo := true;
      new.papel := 'responsavel';
    end if;
    return new;
  end if;
  new.ativo := old.ativo;
  new.papel := old.papel;
  new.nome := old.nome;
  return new;
end;
$$;
drop trigger if exists chat_perfis_protege_trg on public.chat_perfis;
create trigger chat_perfis_protege_trg
  before update on public.chat_perfis
  for each row execute function public.chat_perfis_protege();

-- Mensagem: destino/autor/citação nunca mudam pelo app. Autor edita/apaga a
-- própria; fixar/desfixar é só do responsável, que não edita texto alheio.
create or replace function public.chat_mensagens_protege()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  -- Mensagem apagada NUNCA fica fixada (nem por update manual no app):
  if new.apagado_em is not null then
    new.fixado := false;
    new.fixado_por := null;
    new.fixado_em := null;
  end if;
  if auth.uid() is null then return new; end if;
  new.autor_id := old.autor_id;
  new.sala_id := old.sala_id;
  new.destinatario_id := old.destinatario_id;
  new.responde_a := old.responde_a;
  new.encaminhada_de := old.encaminhada_de;
  new.enquete_opcoes := old.enquete_opcoes;
  new.criado_em := old.criado_em;
  -- Status operacional: quem muda e quando são do banco, não do cliente.
  if new.status_operacional is distinct from old.status_operacional then
    new.status_por := auth.uid();
    new.status_em := now();
  else
    new.status_por := old.status_por;
    new.status_em := old.status_em;
  end if;
  if new.apagado_em is not null then
    new.status_operacional := old.status_operacional;
  end if;
  if not public.chat_eh_responsavel() and new.apagado_em is null then
    new.fixado := old.fixado;
    new.fixado_por := old.fixado_por;
    new.fixado_em := old.fixado_em;
  end if;
  if old.autor_id <> auth.uid() then
    new.texto := old.texto;
    new.anexo_path := old.anexo_path;
    new.anexo_nome := old.anexo_nome;
    new.anexo_tipo := old.anexo_tipo;
    new.anexo_tamanho := old.anexo_tamanho;
    new.editado_em := old.editado_em;
    new.apagado_em := old.apagado_em;
  end if;
  return new;
end;
$$;
drop trigger if exists chat_mensagens_protege_trg on public.chat_mensagens;
create trigger chat_mensagens_protege_trg
  before update on public.chat_mensagens
  for each row execute function public.chat_mensagens_protege();

alter table public.chat_perfis    enable row level security;
alter table public.chat_salas     enable row level security;
alter table public.chat_mensagens enable row level security;
alter table public.chat_leituras  enable row level security;
alter table public.chat_leituras_privadas enable row level security;
alter table public.chat_reacoes  enable row level security;
alter table public.chat_enquete_votos enable row level security;
alter table public.chat_confirmacoes enable row level security;
alter table public.chat_push_inscricoes enable row level security;

-- Sem policies para anon. Só remove/recria policies com prefixo chat_,
-- nunca policies de outros sistemas que dividem o projeto.
drop policy if exists "chat_equipe_le_perfis"      on public.chat_perfis;
drop policy if exists "chat_proprio_le_perfil"     on public.chat_perfis;
drop policy if exists "chat_proprio_cria_perfil_pendente" on public.chat_perfis;
drop policy if exists "chat_responsavel_atualiza_perfis" on public.chat_perfis;
drop policy if exists "chat_proprio_atualiza_foto" on public.chat_perfis;
drop policy if exists "chat_equipe_le_salas"       on public.chat_salas;
drop policy if exists "chat_equipe_le_mensagens"   on public.chat_mensagens;
drop policy if exists "chat_equipe_envia_mensagem" on public.chat_mensagens;
drop policy if exists "chat_autor_edita_mensagem" on public.chat_mensagens;
drop policy if exists "chat_responsavel_fixa_mensagem" on public.chat_mensagens;
drop policy if exists "chat_equipe_le_reacoes" on public.chat_reacoes;
drop policy if exists "chat_equipe_reage" on public.chat_reacoes;
drop policy if exists "chat_dono_remove_reacao" on public.chat_reacoes;
drop policy if exists "chat_responsavel_configura_salas" on public.chat_salas;
drop policy if exists "chat_equipe_status_mensagem" on public.chat_mensagens;
drop policy if exists "chat_equipe_le_votos" on public.chat_enquete_votos;
drop policy if exists "chat_equipe_vota" on public.chat_enquete_votos;
drop policy if exists "chat_dono_troca_voto" on public.chat_enquete_votos;
drop policy if exists "chat_dono_remove_voto" on public.chat_enquete_votos;
drop policy if exists "chat_equipe_le_confirmacoes" on public.chat_confirmacoes;
drop policy if exists "chat_equipe_confirma" on public.chat_confirmacoes;
drop policy if exists "chat_dono_remove_confirmacao" on public.chat_confirmacoes;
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
-- Update em chat_perfis: só o responsável (painel: liberar/desativar/corrigir
-- setor) e o próprio usuário para a foto — o trigger chat_perfis_protege
-- trava ativo/papel/nome para quem não é responsável, então ninguém se
-- ativa nem se promove sozinho.
create policy "chat_proprio_cria_perfil_pendente" on public.chat_perfis
  for insert to authenticated
  with check (
    id = auth.uid()
    and ativo = false
    and papel in ('vendedor','caixa','adm','suporte')
    and char_length(btrim(nome)) between 2 and 60
  );

-- Painel do responsável: liberar, desativar e corrigir setor sem SQL.
-- O trigger impede o responsável de se desativar/rebaixar.
create policy "chat_responsavel_atualiza_perfis" on public.chat_perfis
  for update to authenticated
  using (public.chat_eh_responsavel())
  with check (public.chat_eh_responsavel()
    and papel in ('vendedor','caixa','adm','suporte','responsavel'));

-- Foto de perfil: o próprio usuário atualiza o seu perfil (só a foto muda,
-- o trigger protege ativo/papel/nome). Pendente também pode pôr foto.
create policy "chat_proprio_atualiza_foto" on public.chat_perfis
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "chat_equipe_le_salas" on public.chat_salas
  for select to authenticated using (public.chat_eh_equipe());

-- Ligar/desligar "Avisos só responsável/ADM": só o responsável, pelo painel.
create policy "chat_responsavel_configura_salas" on public.chat_salas
  for update to authenticated
  using (public.chat_eh_responsavel())
  with check (public.chat_eh_responsavel());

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
    and coalesce(fixado, false) = false
    and apagado_em is null and editado_em is null
    and public.chat_pode_postar_sala(sala_id)
    and (status_operacional is null or (sala_id is not null and status_operacional = 'pendente'))
    and status_por is null and status_em is null
    and public.chat_encaminhamento_valido(encaminhada_de, anexo_path)
    and public.chat_resposta_valida(responde_a, sala_id, destinatario_id)
  );

-- Editar/apagar: só a própria mensagem, ainda não apagada. Apagar é suave
-- (apagado_em + limpa texto/anexo na tela); o trigger trava o resto.
create policy "chat_autor_edita_mensagem" on public.chat_mensagens
  for update to authenticated
  using (public.chat_eh_equipe() and autor_id = auth.uid() and apagado_em is null)
  with check (public.chat_eh_equipe() and autor_id = auth.uid());

-- Fixar/desfixar aviso no topo: só o responsável, mensagem visível p/ ele.
create policy "chat_responsavel_fixa_mensagem" on public.chat_mensagens
  for update to authenticated
  using (public.chat_eh_responsavel()
    and (sala_id is not null or autor_id = auth.uid() or destinatario_id = auth.uid()))
  with check (public.chat_eh_responsavel());

-- Status operacional: qualquer equipe ativa muda o status de mensagem de
-- SALA (o trigger trava texto/anexo/fixado p/ quem não é autor/responsável
-- e grava quem/quando). Privado não tem status operacional.
create policy "chat_equipe_status_mensagem" on public.chat_mensagens
  for update to authenticated
  using (public.chat_eh_equipe() and sala_id is not null and apagado_em is null)
  with check (public.chat_eh_equipe() and sala_id is not null);

-- Reações 👍👀✅⚠️: lê/reage só em mensagem que pode ver (privada idem).
create policy "chat_equipe_le_reacoes" on public.chat_reacoes
  for select to authenticated using (public.chat_pode_ver_mensagem(mensagem_id));

create policy "chat_equipe_reage" on public.chat_reacoes
  for insert to authenticated
  with check (usuario_id = auth.uid() and emoji in ('👍','👀','✅','⚠️')
    and public.chat_pode_ver_mensagem(mensagem_id));

-- Enquete: lê/vota só quem pode ver a mensagem (privada idem); voto é o seu.
create policy "chat_equipe_le_votos" on public.chat_enquete_votos
  for select to authenticated using (public.chat_pode_ver_mensagem(mensagem_id));
create policy "chat_equipe_vota" on public.chat_enquete_votos
  for insert to authenticated
  with check (usuario_id = auth.uid()
    and public.chat_pode_ver_mensagem(mensagem_id)
    and exists (select 1 from public.chat_mensagens m
                where m.id = mensagem_id and m.enquete_opcoes is not null
                  and opcao < jsonb_array_length(m.enquete_opcoes)));
create policy "chat_dono_troca_voto" on public.chat_enquete_votos
  for update to authenticated
  using (usuario_id = auth.uid() and public.chat_pode_ver_mensagem(mensagem_id))
  with check (usuario_id = auth.uid()
    and exists (select 1 from public.chat_mensagens m
                where m.id = mensagem_id and m.enquete_opcoes is not null
                  and opcao < jsonb_array_length(m.enquete_opcoes)));
create policy "chat_dono_remove_voto" on public.chat_enquete_votos
  for delete to authenticated using (usuario_id = auth.uid());

-- "Li e entendi": confirma só aviso FIXADO que pode ver; lê quem confirmou
-- só quem pode ver a mensagem (privado fixado não vaza p/ sala).
create policy "chat_equipe_le_confirmacoes" on public.chat_confirmacoes
  for select to authenticated using (public.chat_pode_ver_mensagem(mensagem_id));
create policy "chat_equipe_confirma" on public.chat_confirmacoes
  for insert to authenticated
  with check (usuario_id = auth.uid()
    and public.chat_pode_ver_mensagem(mensagem_id)
    and exists (select 1 from public.chat_mensagens m
                where m.id = mensagem_id and m.fixado and m.apagado_em is null));
create policy "chat_dono_remove_confirmacao" on public.chat_confirmacoes
  for delete to authenticated using (usuario_id = auth.uid());

create policy "chat_dono_remove_reacao" on public.chat_reacoes
  for delete to authenticated using (usuario_id = auth.uid());

-- Confirmar leitura ✓✓ da sala: equipe ativa lê a última leitura de todos
-- nas salas (só horário, sem conteúdo). Gravar continua só a própria.
create policy "chat_dono_le_leituras" on public.chat_leituras
  for select to authenticated using (public.chat_eh_equipe());

create policy "chat_dono_grava_leituras" on public.chat_leituras
  for insert to authenticated
  with check (usuario_id = auth.uid() and public.chat_eh_equipe());

create policy "chat_dono_atualiza_leituras" on public.chat_leituras
  for update to authenticated
  using (usuario_id = auth.uid() and public.chat_eh_equipe())
  with check (usuario_id = auth.uid() and public.chat_eh_equipe());

-- Confirmar leitura ✓✓ do privado: a linha só é visível aos DOIS do par
-- (quem leu e com quem), então o autor vê o ✓✓ e terceiro não vê nada.
create policy "chat_dono_le_leituras_privadas" on public.chat_leituras_privadas
  for select to authenticated using (
    public.chat_eh_equipe()
    and (usuario_id = auth.uid() or outro_id = auth.uid()));

create policy "chat_dono_grava_leituras_privadas" on public.chat_leituras_privadas
  for insert to authenticated
  with check (usuario_id = auth.uid() and public.chat_eh_equipe());

create policy "chat_dono_atualiza_leituras_privadas" on public.chat_leituras_privadas
  for update to authenticated
  using (usuario_id = auth.uid() and public.chat_eh_equipe())
  with check (usuario_id = auth.uid() and public.chat_eh_equipe());


-- Web Push: inscrição é só do dono (ler/apagar). Insert/update direto não
-- tem policy: só pela chat_push_registrar(). A Edge Function lê com
-- service_role (fora do RLS) p/ disparar; equipe não lista aparelho alheio.
drop policy if exists "chat_dono_le_push" on public.chat_push_inscricoes;
drop policy if exists "chat_dono_apaga_push" on public.chat_push_inscricoes;
create policy "chat_dono_le_push" on public.chat_push_inscricoes
  for select to authenticated
  using (usuario_id = auth.uid() and public.chat_eh_equipe());
create policy "chat_dono_apaga_push" on public.chat_push_inscricoes
  for delete to authenticated
  using (usuario_id = auth.uid() and public.chat_eh_equipe());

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

-- Digitando: autoriza o canal privado (Broadcast/Presence) só nos tópicos
-- chat-sala-*/chat-privado-* de quem pode estar neles. Policy permissiva
-- restrita a esses tópicos: não abre canal de outro sistema do projeto.
drop policy if exists "chat_digitando_recebe" on realtime.messages;
drop policy if exists "chat_digitando_envia" on realtime.messages;
create policy "chat_digitando_recebe" on realtime.messages
  for select to authenticated
  using (extension in ('broadcast','presence')
         and public.chat_pode_canal_digitando(realtime.topic()));
create policy "chat_digitando_envia" on realtime.messages
  for insert to authenticated
  with check (extension in ('broadcast','presence')
         and public.chat_pode_canal_digitando(realtime.topic()));

-- Ligação: mesma trava, só nos tópicos chat-ligacao-* do próprio par.
drop policy if exists "chat_ligacao_recebe" on realtime.messages;
drop policy if exists "chat_ligacao_envia" on realtime.messages;
create policy "chat_ligacao_recebe" on realtime.messages
  for select to authenticated
  using (extension in ('broadcast','presence')
         and public.chat_pode_canal_ligacao(realtime.topic()));
create policy "chat_ligacao_envia" on realtime.messages
  for insert to authenticated
  with check (extension in ('broadcast','presence')
         and public.chat_pode_canal_ligacao(realtime.topic()));

-- Realtime das mensagens (idempotente: só adiciona se ainda não estiver).
-- Leituras entram p/ o ✓✓ atualizar ao vivo (RLS limita quem recebe).
do $$
declare t text;
begin
  foreach t in array array['chat_mensagens','chat_reacoes','chat_perfis','chat_leituras','chat_leituras_privadas','chat_salas','chat_enquete_votos','chat_confirmacoes'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;


-- ============================================================
-- KPIs do chat (views chat_kpi_*): indicadores p/ o responsável conferir
-- no SQL Editor. security_invoker: a view roda com as permissões de quem
-- consulta (RLS das tabelas vale). Sem grant p/ authenticated/anon: a
-- equipe NÃO consulta KPI pela API; só o responsável no SQL Editor
-- (postgres) ou service_role. Só salas nos volumes: conversa privada não
-- entra em indicador nenhum, nem agregada por pessoa.
-- ============================================================

-- Volume por sala, dia e faixa de horário (picos Balcão x Entregas).
create or replace view public.chat_kpi_volume_sala_hora
with (security_invoker = true) as
select
  m.sala_id,
  (m.criado_em at time zone 'America/Sao_Paulo')::date as dia,
  extract(hour from m.criado_em at time zone 'America/Sao_Paulo')::int as hora,
  count(*) as total_mensagens,
  count(distinct m.autor_id) as pessoas
from public.chat_mensagens m
where m.sala_id is not null and m.apagado_em is null
group by m.sala_id, dia, hora;

-- Taxa de leitura dos avisos fixados de sala: quantos ativos (fora o
-- autor) já abriram a sala depois do aviso.
create or replace view public.chat_kpi_leitura_avisos
with (security_invoker = true) as
select
  m.id as mensagem_id,
  m.sala_id,
  m.criado_em,
  m.fixado_em,
  (select count(*) from public.chat_perfis p
    where p.ativo and p.id <> m.autor_id) as total_equipe,
  (select count(*) from public.chat_leituras l
    join public.chat_perfis p on p.id = l.usuario_id and p.ativo
    where l.sala_id = m.sala_id and l.usuario_id <> m.autor_id
      and l.ultima_leitura_em >= m.criado_em) as leitores,
  case
    when (select count(*) from public.chat_perfis p
            where p.ativo and p.id <> m.autor_id) = 0 then null
    else round(100.0 * (select count(*) from public.chat_leituras l
            join public.chat_perfis p on p.id = l.usuario_id and p.ativo
            where l.sala_id = m.sala_id and l.usuario_id <> m.autor_id
              and l.ultima_leitura_em >= m.criado_em)
          / (select count(*) from public.chat_perfis p
               where p.ativo and p.id <> m.autor_id), 1)
  end as taxa_leitura_pct
from public.chat_mensagens m
where m.sala_id is not null and m.fixado and m.apagado_em is null;

-- Consumo mensal de storage pelos anexos das mensagens (planejar limpeza
-- antes do limite do plano gratuito). Foto de perfil não entra: o tamanho
-- dela não fica em chat_mensagens.
create or replace view public.chat_kpi_storage_mensal
with (security_invoker = true) as
select
  date_trunc('month', m.criado_em at time zone 'America/Sao_Paulo')::date as mes,
  count(*) as arquivos,
  coalesce(sum(m.anexo_tamanho), 0) as bytes,
  round(coalesce(sum(m.anexo_tamanho), 0) / 1048576.0, 2) as mb
from public.chat_mensagens m
where m.anexo_path is not null and m.apagado_em is null
group by mes;

-- Tempo médio de resolução por sala/dia (status resolvido - criação).
create or replace view public.chat_kpi_resolucao
with (security_invoker = true) as
select
  m.sala_id,
  (m.criado_em at time zone 'America/Sao_Paulo')::date as dia,
  count(*) filter (where m.status_operacional='resolvido') as resolvidas,
  count(*) filter (where m.status_operacional in ('pendente','andamento')) as abertas,
  round(avg(extract(epoch from (m.status_em - m.criado_em))/60.0)
    filter (where m.status_operacional='resolvido'), 1) as minutos_medio_resolucao
from public.chat_mensagens m
where m.sala_id is not null and m.apagado_em is null
  and m.status_operacional is not null
group by m.sala_id, dia;

revoke all on public.chat_kpi_resolucao from public, anon, authenticated;
revoke all on public.chat_kpi_volume_sala_hora from public, anon, authenticated;
revoke all on public.chat_kpi_leitura_avisos from public, anon, authenticated;
revoke all on public.chat_kpi_storage_mensal from public, anon, authenticated;

-- Exemplos (SQL Editor, como responsável):
--   select * from public.chat_kpi_volume_sala_hora order by dia desc, hora;
--   select * from public.chat_kpi_leitura_avisos order by criado_em desc;
--   select * from public.chat_kpi_storage_mensal order by mes desc;

-- Conferência rápida (opcional): deve listar só objetos chat_ criados.
-- select tablename from pg_tables where schemaname='public' and tablename like 'chat_%';

-- ============================================================
-- LIBERAÇÃO (responsável): pelo PAINEL no próprio chat (botão ⚙️ Painel da
-- equipe, só aparece para o responsável): liberar, desativar e corrigir o
-- setor sem entrar no Supabase. Os comandos abaixo seguem valendo como
-- reserva. Cada pessoa cria a conta na tela do chat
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

-- Tarefa com dono/prazo, lembrete e mensagem programada (31/12/2026).
-- Uma tabela só, sincronizada; privado só o par vê. Rodar de novo é seguro.
create table if not exists public.chat_agendamentos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('tarefa','lembrete','mensagem')),
  texto text not null check (char_length(btrim(texto)) between 1 and 500),
  sala_id text references public.chat_salas(id),
  destinatario_id uuid references public.chat_perfis(id),
  autor_id uuid not null references public.chat_perfis(id),
  dono_id uuid not null references public.chat_perfis(id),
  quando_em timestamptz not null,
  status text not null default 'aberta' check (status in ('aberta','aguardando','feita','cancelada','enviada')),
  criado_em timestamptz not null default now(),
  constraint chat_agendamentos_destino_check check ((sala_id is not null) <> (destinatario_id is not null))
);
create index if not exists chat_agendamentos_quando_idx on public.chat_agendamentos (status, quando_em);
alter table public.chat_agendamentos enable row level security;
drop policy if exists "chat_agendamentos_le" on public.chat_agendamentos;
drop policy if exists "chat_agendamentos_cria" on public.chat_agendamentos;
drop policy if exists "chat_agendamentos_atualiza" on public.chat_agendamentos;
create policy "chat_agendamentos_le" on public.chat_agendamentos for select to authenticated
  using (public.chat_eh_equipe() and (sala_id is not null or autor_id=auth.uid() or destinatario_id=auth.uid() or dono_id=auth.uid()));
create policy "chat_agendamentos_cria" on public.chat_agendamentos for insert to authenticated
  with check (public.chat_eh_equipe() and autor_id=auth.uid()
    and (sala_id is null or public.chat_pode_postar_sala(sala_id)));
create policy "chat_agendamentos_atualiza" on public.chat_agendamentos for update to authenticated
  using (public.chat_eh_equipe() and (autor_id=auth.uid() or dono_id=auth.uid() or public.chat_eh_responsavel()))
  with check (public.chat_eh_equipe());
-- Trigger: cliente só muda status (feita/cancelada); resto é imutável.
create or replace function public.chat_agendamentos_protege() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if (new.tipo,new.texto,new.sala_id,new.destinatario_id,new.autor_id,new.dono_id,new.quando_em)
     is distinct from (old.tipo,old.texto,old.sala_id,old.destinatario_id,old.autor_id,old.dono_id,old.quando_em)
  then raise exception 'agendamento imutavel'; end if;
  if old.status in ('feita','cancelada','enviada') then raise exception 'agendamento encerrado'; end if;
  if new.status='enviada' and coalesce(current_setting('chat.enviando',true),'')='1' then return new; end if;
  if new.status not in ('feita','cancelada') then raise exception 'status invalido'; end if;
  return new;
end $$;
drop trigger if exists chat_agendamentos_protege_trg on public.chat_agendamentos;
create trigger chat_agendamentos_protege_trg before update on public.chat_agendamentos
  for each row execute function public.chat_agendamentos_protege();
-- Envia programadas vencidas como o autor original. Qualquer equipe ativa
-- com chat aberto chama a cada minuto; lock evita duplicar entre PCs.
create or replace function public.chat_enviar_programadas() returns int
language plpgsql security definer set search_path=public as $$
declare n int := 0; a record;
begin
  if not public.chat_eh_equipe() then return 0; end if;
  for a in select * from public.chat_agendamentos
    where tipo='mensagem' and status='aguardando' and quando_em <= now()
    order by quando_em for update skip locked limit 50 loop
    insert into public.chat_mensagens (sala_id,destinatario_id,autor_id,texto)
    values (a.sala_id,a.destinatario_id,a.autor_id,a.texto);
    perform set_config('chat.enviando','1',true);
    update public.chat_agendamentos set status='enviada' where id=a.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.chat_enviar_programadas() from public, anon;
grant execute on function public.chat_enviar_programadas() to authenticated;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime'
    and schemaname='public' and tablename='chat_agendamentos') then
    alter publication supabase_realtime add table public.chat_agendamentos;
  end if;
end $$;
