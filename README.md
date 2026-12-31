# Chat Interno da Loja

Chat separado para a equipe — 4 vendedores, caixa, ADM e suporte (login
próprio ou **Criar conta** na hora com nome + setor + senha, com liberação
do responsável; o setor aparece no perfil, no online e nas mensagens), salas **Geral / Balcão / Entregas / Avisos**, **chat privado 1 a 1** (lista EQUIPE, clicar na pessoa), **PWA instalável** no celular/PC,
mensagens em tempo real, **anexo de foto/PDF/arquivo**, **áudio gravado no navegador (🎤)**, quem está online, bolinha de não lidas, **aviso sonoro + notificação (🔔 liga/desliga)**, **painel do responsável** (liberar/desativar/corrigir setor sem Supabase), **responder citando + reação 👍**, **fixar aviso no topo (📌 responsável)**, **foto de perfil privada** e **editar/apagar a própria mensagem**, **“está digitando...”** (efêmero, sem gravar), **confirmar leitura ✓/✓✓** e **ligação só de áudio 1 a 1 (📞, sem vídeo)**. Busca de conversa ficou fora por decisão do Ewerton (28/12/2026). No celular a conversa ocupa a tela toda e salas/equipe/botões ficam no menu ☰ em gaveta (fecha ao escolher a conversa); no PC a barra lateral segue fixa. Abre no PC e no celular
pelo navegador. Nada automático para cliente.

**Estado:** publicado no GitHub Pages
(https://tonatan36.github.io/chat-interno-loja/) e conectado ao Supabase
existente do romaneio/CRM: `js/config.js` já está preenchido com a Project
URL e a chave **publishable** (pública, protegida pelo RLS — nunca a
service_role/secret). Para ver a tela sem conta: sirva a pasta
(`python3 -m http.server`) e abra `http://localhost:8000/?demo=1`
(dados fictícios, nada é salvo).

## Ativação (passo a passo)

### 1. Supabase existente (sem projeto novo)
1. Abra o projeto Supabase que você **já tem** (o mesmo do romaneio/CRM).
   Não precisa criar projeto novo nem pagar plano.
2. SQL Editor → cole e rode `supabase/schema.sql` inteiro.
   Ele cria **somente** objetos com prefixo `chat_`: `chat_perfis`,
   `chat_salas`, `chat_mensagens`, `chat_leituras`, função `chat_eh_equipe()`,
   policies `chat_...`, Realtime de `chat_mensagens` e o bucket **privado**
   `chat-anexos` (anexos até 10 MB). Não apaga nem altera tabelas existentes
   (romaneio/CRM/clientes) e rodar de novo é seguro.
   Confira em Storage que `chat-anexos` existe e está **Private** (não público).
3. Authentication → Providers → **Email**: deixe o provedor ligado, o
   cadastro (**Allow new users to sign up**) **ligado** e **Confirm email
   desligado**. É o que permite criar conta na tela só com nome + senha:
   o site gera `nome@chat.loja.local` (nome composto vira
   `joao.pedro@chat.loja.local`, sem acento) e esse e-mail interno não
   recebe mensagem de confirmação.
4. Cada pessoa da equipe (vendedor, caixa, ADM, suporte) abre o chat →
   aba **Criar conta** → nome + **setor** + senha (mínimo 8 caracteres).
   A conta nasce **pendente** (`ativo=false`) e cai na tela
   "Aguardando liberação do responsável", sem ver mensagens nem anexos.
5. O responsável confere **pessoalmente** quem é e o setor escolhido e
   ativa um por um: Table Editor → `chat_perfis` → linha da pessoa →
   confira `papel` (`vendedor`/`caixa`/`adm`/`suporte`) → `ativo = true`,
   ou no SQL Editor
   (comandos prontos no fim do `schema.sql`). O primeiro responsável cria
   a própria conta na tela e roda uma vez o `update` que ativa e promove
   a `responsavel`. Depois de liberado, a pessoa toca em "Já fui liberado,
   verificar" ou entra de novo.
6. Project Settings → API: copie a **Project URL** e a chave
   **publishable/anon** (a pública). Nunca use a `service_role`/secret no site.

### 2. Configurar o site (já feito neste repo)
`js/config.js` já vem preenchido com a URL e a chave publishable do
projeto em uso. Só troque se mudar de projeto Supabase:
```js
export const SUPABASE_URL = 'https://SEU-PROJETO.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'chave-publishable';
```
A chave publishable pode ficar no frontend: quem protege é o RLS.
Sem perfil ativo, a pessoa fica na tela de aguardando liberação mesmo
com senha certa, e o RLS barra mensagens, salas, leituras e anexos.

### 3. Publicar (já publicado)
- GitHub Pages a partir da `main` de
  https://github.com/Tonatan36/chat-interno-loja (site estático, sem build,
  sem variável de ambiente: a config é pública).
- Criar atalho na área de trabalho dos 4 PCs e na tela inicial do celular
  (PWA instalável).

### 4. Testar de verdade
1. Entrar com dois vendedores em dois PCs/celulares.
2. Mandar mensagem na Geral: tem que aparecer no outro sem atualizar a página.
3. Conferir online, bolinha de não lidas nas outras salas e histórico ao reabrir.
4. Anexar uma foto e um PDF pelo clipe 📎: têm que aparecer no outro PC,
   abrir pelo botão Ver/Abrir e recusar arquivo acima de 10 MB ou `.exe`.
   Gravar um áudio pelo 🎤 (permitir o microfone), Parar, conferir no player
   e Enviar: tem que tocar no outro aparelho pelo botão ▶ Ouvir. Cancelar
   durante a gravação ou no player descarta sem enviar.
5. Criar conta nova (nome + setor + senha): tem que cair em "Aguardando liberação",
   mostrando o setor escolhido,
   sem ver mensagem/anexo nenhum. Ativar no `chat_perfis` e verificar:
   tem que entrar. Tentar nome/senha errados: tem que recusar.
6. Abrir o link de um anexo deslogado/em aba anônima depois de 5 minutos:
   tem que expirar (link assinado temporário, anexo nunca é público).

## Como funciona
- `index.html` + `style.css` + `js/app.js`: tela nas cores amarelo/azul-marinho do mock.
- `js/utils.js`: regras puras testáveis. `js/imagem.js`: compressão de foto
  antes do upload. Realtime/áudio/ligação seguem em `js/app.js` de
  propósito: compartilham o mesmo estado (sessão, mensagens, canais) e
  separar sem teste real entre 2 contas arriscaria quebrar o que funciona.
- Login: nome → e-mail interno `nome@chat.loja.local` no Supabase Auth.
- Criar conta: `signUp` com esse e-mail + insert do próprio perfil pendente
  (`ativo=false`, `papel` = setor escolhido entre `vendedor`/`caixa`/`adm`/
  `suporte`; `responsavel` não é escolhível no cadastro, só promovido pelo
  responsável). A policy de insert só aceita isso e
  não há policy de update para o usuário: ninguém se libera sozinho.
- Tempo real: Realtime `postgres_changes` em `chat_mensagens`; online via Presence.
- Não lidas: tabela `chat_leituras` guarda a última leitura de cada um por sala.
- Texto da mensagem é inserido com `textContent` (sem HTML/XSS).
- Anexo: botão 📎 ao lado de digitar, prévia com nome/tamanho antes de enviar.
  Arquivo vai para o bucket privado `chat-anexos`, na pasta do próprio usuário;
  leitura só por link assinado de 5 minutos gerado ao clicar em Ver/Abrir.
  Tipos aceitos: JPG/PNG/WEBP/GIF, PDF, TXT, CSV, XLSX, DOCX e áudio
  (WEBM/OGG/M4A/MP3), até 10 MB.
  Se a mensagem falhar depois do upload, o arquivo é apagado para não ficar órfão.
- Áudio: botão 🎤 grava com `MediaRecorder` + `getUserMedia` (exige HTTPS e
  permissão do microfone), com cronômetro, **Parar** (mostra player para
  conferir), **Enviar áudio** e **Cancelar** (descarta). Para sozinho em
  5 minutos. O arquivo vai para o mesmo bucket privado `chat-anexos` e a
  mensagem mostra player com link assinado de 5 minutos ao clicar em
  ▶ Ouvir. Formato por aparelho: Chrome/Android grava `audio/webm` (opus);
  iPhone/Safari grava `audio/mp4` (m4a) — os dois tocam no player do outro
  lado nos navegadores atuais. Quem já rodou o schema antigo precisa rodar
  o `schema.sql` atualizado de novo (ou só o `update` do bucket) para o
  Supabase aceitar os tipos de áudio.

## Risco do cadastro aberto e mitigação
Ligar o signup vale para o **projeto Supabase inteiro** (compartilhado com
romaneio/CRM), então qualquer pessoa com o link do chat pode criar uma
conta Auth com nome inventado. O que impede o estrago:
- Conta nova nasce **pendente**: sem `ativo=true` não lê nem escreve
  mensagens, salas, leituras ou anexos (RLS `chat_eh_equipe()`), e não
  consegue se ativar/promover sozinha (sem policy de update).
- O responsável só ativa quem conferir **pessoalmente**; cadastro
  desconhecido não se ativa — apaga-se o usuário em Authentication → Users.
- Nome repetido não rouba conta alheia: o e-mail interno é único, e quem
  já tem conta entra pela aba Entrar com a própria senha.
- **Depois que a equipe estiver criada, desligue o signup**
  (Authentication → Providers → Email → Allow new users to sign up: off)
  e só religue quando entrar alguém novo. Confira antes se outro sistema
  do mesmo projeto depende de cadastro aberto.
- Opcional, se o painel oferecer: captcha no Auth e limites de taxa
  (rate limits) para frear criação em massa de contas pendentes.
- Senha esquecida continua manual pelo responsável no painel (o e-mail
  interno não recebe recuperação).

## Testes
```bash
node --test tests/utils.test.js
```

## Chat privado 1 a 1 e PWA
- Na barra lateral, **EQUIPE — PRIVADO 🔒** lista quem já foi liberado (com
  bolinha verde se online e badge de não lidas). Clicar na pessoa abre a
  conversa privada: texto, 📎 anexo e 🎤 áudio funcionam igual às salas.
- No banco: mensagem privada tem `sala_id` nulo e `destinatario_id` = a outra
  pessoa (constraint trava sala+privado juntos e privado para si mesmo).
  RLS de leitura: sala para a equipe ativa, privada **só autor/destinatário**
  (Realtime respeita a policy, não entrega a terceiro). Envio privado só
  para outra pessoa com perfil ativo. Não lidas em `chat_leituras_privadas`.
  Anexo/áudio de conversa privada: leitura no Storage só para dono da pasta
  ou autor/destinatário da mensagem (`chat_pode_ler_anexo`), link assinado 5 min.
- Quem já rodou o schema antigo: rodar o `schema.sql` atualizado de novo
  (idempotente) para o privado funcionar; sem isso, salas seguem normais e
  enviar privado é recusado pelo banco.
- **PWA instalável:** `manifest.webmanifest` + ícones da logo Aço Forte na raiz do repo (`f2e30d26-f081-4435-a977-0d5b37a580ae.png` 192×192, `b508e298-d612-4aa7-b433-33fc69c27b01.png` 512×512, `ffde9ae9-e227-4a19-95af-6cda81dbb1c4.png` maskable 512×512, enviados pelo site do GitHub em 28/12/2026) + `sw.js`. A mesma logo 192 aparece no login, na tela de aguardando liberação e no cabeçalho lateral, com fallback "AF".
  Botão **📲 Instalar app** aparece quando o navegador oferece
  (`beforeinstallprompt`, Chrome/Android/PC); no iPhone aparece a instrução
  Compartilhar → Adicionar à Tela de Início. O service worker guarda **só a
  casca** (HTML/CSS/JS/ícones/manifest, rede primeiro): mensagem, anexo,
  áudio, login e qualquer resposta do Supabase **nunca** entram em cache —
  pedido para outro domínio vai direto à rede. Offline abre a tela, mas
  conversar exige internet.

## Melhorias de 28/12/2026 (rodar o SQL de novo)
Quem já ativou: rodar o `supabase/schema.sql` atualizado inteiro de novo
(idempotente, só objetos `chat_`) para painel, responder/reagir, fixar,
foto e editar/apagar funcionarem. Sem rodar, o chat abre igual, mas essas
ações são recusadas pelo banco e a tela avisa para rodar o SQL.

## Digitando + confirmar leitura ✓✓ (rodar o SQL de novo)
- **Está digitando...**: Broadcast efêmero em canal privado por conversa
  (`chat-sala-<sala>` só equipe ativa; `chat-privado-<idA>-<idB>` só o par,
  policies `chat_digitando_*` em `realtime.messages`). Nada é gravado no
  banco; some em ~3,5 s, ao enviar, apagar o texto ou trocar de conversa.
  Sem o SQL novo, o canal não entra e o chat segue sem o aviso.
- **Confirmar leitura**: nas minhas mensagens, ✓ = enviado, ✓✓ = lido
  (privado: pela pessoa; sala: por alguém, passe o mouse p/ ver quem e
  quantos), ✓✓ azul = todos os outros ativos leram. Usa as leituras que já
  existiam (`chat_leituras`/`chat_leituras_privadas`, agora no Realtime p/
  atualizar ao vivo). RLS: leitura de sala a equipe vê (só horário);
  leitura privada só os dois do par veem — terceiro não vê nada.

## Ligação só de áudio (rodar o SQL de novo)
- Na conversa privada, botão **📞 Ligar**: toca para a pessoa (mesmo fora da
  conversa aberta, com o chat aberto), ela **atende/recusa**; em chamada tem
  **mudo**, **cronômetro** e **encerrar**. Sem vídeo: a câmera nunca é pedida.
- Sinalização efêmera no canal privado do par (`chat-ligacao-<idA>-<idB>`,
  policies `chat_ligacao_*`); nada é gravado. O áudio vai direto entre os
  navegadores (WebRTC) com STUN público, **sem TURN pago**: rede muito
  fechada (NAT simétrico/firewall) pode impedir a ligação — nesse caso,
  mande áudio gravado na conversa. Sem o SQL novo, a ligação não abre o canal.
- Quem recebe precisa estar com o chat aberto e logado (não é push com o
  app fechado); microfone precisa de permissão no navegador.

## Operação da loja (rodar o SQL de novo)
- **Status operacional** nas salas: “🟠 Marcar pendente” → Em andamento →
  Resolvido (quem/quando gravados pelo banco). **📋 Pendências de hoje**
  na lateral lista só pendente/em andamento do dia (passagem de turno).
  KPI `chat_kpi_resolucao`: tempo médio de resolução por sala/dia.
- **Menções** `@nome`/`@setor` (`@caixa`, `@adm`, `@entregas`...): destaque
  amarelo e aviso sonoro/notificação mesmo com outra sala aberta (com o 🔔
  ligado). Sugestões aparecem ao digitar `@`.
- **Respostas rápidas** com `/`: `/romaneio`, `/recebido`, `/cliente` prontas;
  `/pix`, `/horario`, `/endereco` pedem o texto real na 1ª vez e guardam só
  no aparelho (nenhum dado inventado no código).
- **Reações** 👍 👀 ✅ ⚠️. **Encaminhar** ↪ entre salas/privados sem baixar
  o anexo (mesmo arquivo no bucket; RLS só deixa encaminhar o que a pessoa
  pode ver e com o mesmo anexo da origem; privado pede confirmação antes
  de sair do privado; se a mensagem original for apagada, o anexo some).
- **Enquete rápida** 📊 (2–6 opções, 1 voto por pessoa, trocar/tirar voto).
- **Avisos só leitura**: por padrão só responsável/ADM postam em Avisos;
  o responsável liga/desliga no ⚙️ Painel da equipe (`chat_salas.somente_adm`,
  rodar o schema de novo não desfaz a escolha). Equipe lê e confirma.
- **“Li e entendi”** em aviso fixado, com quem já confirmou (explícito,
  diferente do ✓✓ automático).
- **Transcrever áudio**: botão preparado no player, mas **não ativado** —
  exige Edge Function no Supabase + serviço de transcrição (chave/custo).
  Sem isso o chat não inventa texto; usar ▶ Ouvir.

## Web Push — notificação com o app fechado (29/12/2026)
Botão **📲 Ativar notificações neste aparelho** na lateral (menu ☰ no
celular): cada aparelho se inscreve uma vez e passa a receber aviso mesmo
com o chat fechado; tocar na notificação abre direto na conversa. Privado
só avisa o destinatário; sala avisa a equipe ativa (menos quem mandou);
menção `@nome`/`@setor` vem com 📣 no título. No iPhone só funciona com o
chat **instalado na Tela de Início**. Sem custo por mensagem.

Ativação (responsável, uma vez, nesta ordem):
1. **SQL**: rodar o `supabase/schema.sql` atualizado inteiro no SQL Editor
   (cria `chat_push_inscricoes` com RLS só do dono + `chat_push_registrar`).
2. **Edge Function**: Supabase → Edge Functions → Deploy a new function →
   nome `chat-push`, colar o conteúdo de
   `supabase/functions/chat-push/index.ts` e publicar. Desligar
   **Verify JWT** dessa função (quem chama é o webhook do banco,
   protegido pelo header secreto do passo 4). Pelo CLI:
   `supabase functions deploy chat-push --no-verify-jwt`.
3. **Secrets** (Edge Functions → Secrets; nenhum valor vai p/ Git/chat):
   - `VAPID_PUBLIC_KEY`: a mesma chave pública de `js/config.js`;
   - `VAPID_PRIVATE_KEY`: a chave privada do par (entregue fora do repo;
     quem tem ela consegue mandar push p/ os aparelhos inscritos);
   - `VAPID_SUBJECT`: `mailto:` + seu e-mail, ou a URL do chat;
   - `CHAT_PUSH_WEBHOOK_SECRET`: um texto longo inventado por você
     (ex.: 40 letras/números aleatórios), guardado só aqui e no passo 4.
4. **Webhook**: Database → Webhooks → Create: tabela `chat_mensagens`,
   evento **Insert**, tipo HTTP Request **POST** para a URL da função
   `chat-push` (botão de copiar URL na tela da função), header
   `x-chat-push-secret` com o mesmo texto do passo 3.
5. **Cada pessoa**: abrir o chat atualizado (Ctrl+F5 / fechar e reabrir),
   tocar em **📲 Ativar notificações neste aparelho** e permitir. Teste:
   fechar o chat e outra pessoa mandar mensagem na sala e no privado.

Sem os passos 2–4 o botão até inscreve o aparelho, mas nada chega com o
app fechado (o aviso com a aba aberta segue igual). Inscrição de aparelho
que desinscreveu é apagada sozinha no próximo disparo (404/410). PC
compartilhado: a notificação passa p/ quem entrou por último naquele
navegador.

## Limites
- Editar/apagar: só a própria mensagem (apagar é suave: vira “Mensagem apagada” e o anexo/áudio sai do bucket). Fixar/desfixar e painel: só o responsável, que não consegue se desativar/rebaixar pelo painel. Privado 1 a 1: só os dois leem/enviam/reagem (RLS), anexo/áudio privado idem; responder só cita mensagem da mesma conversa.
- Aviso sonoro: só com a aba aberta, e o som só destrava depois de um clique na página. Notificação com o app fechado é o Web Push acima (botão 📲, exige SQL + Edge Function + webhook ativados); o navegador pede permissão ao ativar. Foto de perfil: JPG/PNG/WEBP/GIF até 5 MB, bucket privado com link assinado de 1 h.
- Áudio: 1 por mensagem, até 5 minutos/10 MB, transcrição só com Edge Function/serviço externo (não ativada). Navegador
  antigo sem `MediaRecorder` (ex.: Safari muito velho) não grava — o site
  avisa na tela; ouvir funciona onde o player do navegador tocar webm/mp4.
- Anexo: 1 arquivo por mensagem, até 10 MB, só os tipos listados acima
  (sem vídeo, ZIP ou executável). Foto JPG/PNG/WEBP é reduzida no aparelho
  antes de enviar (lado maior até 1600 px, qualidade 0.8; GIF fica como
  está). Dá para colar print com **Ctrl+V** no campo de texto.
- Histórico carrega as últimas 100 mensagens **de cada conversa** (sala ou
  privado) e o botão **↑ Carregar mensagens anteriores** busca páginas
  mais antigas da conversa aberta. Badge de não lidas conta sobre o
  carregado (teto visual 99+).
- Tela: divisória Hoje/Ontem/data, mensagens seguidas da mesma pessoa
  agrupadas, scroll inteligente (só rola sozinho perto do fim; senão botão
  **↓ Novas mensagens**), selo de conexão real (online / reconectando /
  offline) e foto de perfil renovada sozinha antes do link expirar.
- Se o envio falhar (rede), o anexo escolhido e o áudio gravado **ficam**
  para tentar de novo, sem procurar/gravar outra vez.
- KPIs (só responsável, no SQL Editor): views `chat_kpi_volume_sala_hora`,
  `chat_kpi_leitura_avisos` e `chat_kpi_storage_mensal` — sem grant para a
  equipe e sem conversa privada nos números. Exemplos no fim do schema.
- Ícones PWA: hoje o manifest aponta para os 3 PNGs com nome UUID na raiz
  do repo (enviados pelo site do GitHub). Os arquivos com nome limpo
  (`icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-512-maskable.png`)
  já estão prontos localmente, mas o conector do GitHub não sobe binário:
  falta o responsável enviá-los pelo site do GitHub para a pasta `icons/`
  e só então trocar as referências no manifest/index/sw (trocar antes
  quebraria logo e ícone do app instalado).
- Online é presença do navegador aberto; fechou a aba, sai da lista.
- Recuperação de senha é manual pelo responsável no painel do Supabase
  (e-mail interno não recebe mensagem).

## Tarefas, lembretes, arquivos e programadas (31/12/2026)
Rodar `supabase/schema.sql` de novo (idempotente) cria `chat_agendamentos`.
Botão ✅ Tarefas e lembretes abaixo do perfil: tarefa com dono/prazo ou lembrete na conversa aberta, sincronizado. 📁 Arquivos no topo lista anexos da conversa. 🕒 no composer programa a mensagem; ela envia no horário quando alguém da equipe estiver com o chat aberto (sem servidor/cron, não envia com todos fechados).
