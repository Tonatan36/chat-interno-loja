# Chat Interno da Loja

Chat separado para a equipe — 4 vendedores, caixa, ADM e suporte (login
próprio ou **Criar conta** na hora com nome + setor + senha, com liberação
do responsável; o setor aparece no perfil, no online e nas mensagens), salas **Geral / Balcão / Entregas / Avisos**, **chat privado 1 a 1** (lista EQUIPE, clicar na pessoa), **PWA instalável** no celular/PC,
mensagens em tempo real, **anexo de foto/PDF/arquivo**, **áudio gravado no navegador (🎤)**, quem está online, bolinha de não lidas, **aviso sonoro + notificação (🔔 liga/desliga)**, **painel do responsável** (liberar/desativar/corrigir setor sem Supabase), **responder citando + reação 👍**, **fixar aviso no topo (📌 responsável)**, **foto de perfil privada** e **editar/apagar a própria mensagem**, **“está digitando...”** (efêmero, sem gravar), **confirmar leitura ✓/✓✓** e **ligação só de áudio 1 a 1 (📞, sem vídeo)**. Busca de conversa ficou fora por decisão do Ewerton (28/12/2026). No celular a conversa ocupa a tela toda e salas/equipe/botões ficam no menu ☰ em gaveta (fecha ao escolher a conversa); no PC a barra lateral segue fixa. Abre no PC e no celular
pelo navegador. Nada automático para cliente.

**Estado:** preparado localmente, **não publicado** e sem Supabase conectado.
Para ver a tela sem ativar nada: sirva a pasta (`python3 -m http.server`) e abra
`http://localhost:8000/?demo=1` (dados fictícios, nada é salvo).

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

### 2. Configurar o site
Em `js/config.js`, preencha:
```js
export const SUPABASE_URL = 'https://SEU-PROJETO.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'chave-publishable';
```
A chave publishable pode ficar no frontend: quem protege é o RLS.
Sem perfil ativo, a pessoa fica na tela de aguardando liberação mesmo
com senha certa, e o RLS barra mensagens, salas, leituras e anexos.

### 3. Publicar (quando aprovar)
- Vercel: importar a pasta como site estático (sem build), ou arrastar a pasta
  no deploy manual. Não precisa variável de ambiente: a config é pública.
- Criar atalho na área de trabalho dos 4 PCs e na tela inicial do celular.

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

## Limites
- Editar/apagar: só a própria mensagem (apagar é suave: vira “Mensagem apagada” e o anexo/áudio sai do bucket). Fixar/desfixar e painel: só o responsável, que não consegue se desativar/rebaixar pelo painel. Privado 1 a 1: só os dois leem/enviam/reagem (RLS), anexo/áudio privado idem; responder só cita mensagem da mesma conversa.
- Aviso sonoro/notificação: só com a aba aberta (não é push com o app fechado); o navegador pode pedir permissão de notificação ao ligar o 🔔, e o som só destrava depois de um clique na página. Foto de perfil: JPG/PNG/WEBP/GIF até 5 MB, bucket privado com link assinado de 1 h.
- Áudio: 1 por mensagem, até 5 minutos/10 MB, sem transcrição. Navegador
  antigo sem `MediaRecorder` (ex.: Safari muito velho) não grava — o site
  avisa na tela; ouvir funciona onde o player do navegador tocar webm/mp4.
- Anexo: 1 arquivo por mensagem, até 10 MB, só os tipos listados acima
  (sem vídeo, ZIP ou executável). Foto não é comprimida antes de enviar.
- Histórico carrega as últimas 400 mensagens (suficiente para o uso da loja;
  paginação fica para depois, se precisar).
- Online é presença do navegador aberto; fechou a aba, sai da lista.
- Recuperação de senha é manual pelo responsável no painel do Supabase
  (e-mail interno não recebe mensagem).
