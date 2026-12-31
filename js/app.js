import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, VAPID_PUBLIC_KEY } from './config.js?v=14';
import { SALAS, emailDoNome, validarMensagem, contarNaoLidas, horaCurta,
  validarAnexo, formatarTamanho, caminhoAnexo, validarCadastro, perfilPendente, rotuloPapel,
  escolherMimeAudio, mimeBaseAudio, nomeArquivoAudio, ehAudio, formatarDuracao,
  mensagensDaConversa, contarNaoLidasPrivadas, destinoMensagem, PAPEIS,
  validarFotoPerfil, deveAvisar, tituloAviso, corpoAviso, resumoReacao,
  mensagemFixada, textoCitacao, podeEditarMensagem, ordenarPerfisPainel,
  REACAO_EMOJI, topicoDigitando, payloadDigitandoValido, textoDigitando,
  confirmacaoLeitura, topicoLigacao, payloadLigacaoValido,
  LIGACAO_ICE_SERVERS, LIGACAO_TIMEOUT_MS, rotuloEstadoLigacao,
  chaveDia, rotuloDia, agruparComAnterior, pertoDoFim, PAGINA_MENSAGENS,
  chaveConversa, mesclarMensagens, nomeArquivoColado, rotuloConexao,
  REACOES, STATUS_OPERACIONAL, proximoStatus, resumoReacaoEmoji, fuiMencionado,
  deveAvisarComMencao, filtrarRespostasRapidas, validarEnquete, resumoEnquete,
  pendenciasDoDia, podePostarNaSala, confirmacaoResumo, slugNome,
  chaveVapidBytes, inscricaoPushValida, conversaDoPush, conversaDoParametro, CHAVE_TEMA, temaInicial, alternarTema, rotuloBotaoTema,
  totalNaoLidas, tituloAba, TITULO_BASE, TIPOS_AGENDAMENTO, validarAgendamento, agendamentosAbertos, agendamentoVencido, arquivosDaConversa, rotuloQuando } from './utils.js?v=14';
import { comprimirImagem } from './imagem.js?v=14';

const $ = id => document.getElementById(id);
const demo = new URLSearchParams(location.search).has('demo');
const configurado = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
const supabase = configurado ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, VAPID_PUBLIC_KEY) : null;


// --- Modo claro/escuro: salvo no aparelho; 1ª vez segue o sistema ---
let temaAtual = temaInicial(localStorage.getItem(CHAVE_TEMA),
  matchMedia('(prefers-color-scheme: dark)').matches);
function aplicarTema(tema, salvar) {
  temaAtual = tema === 'escuro' ? 'escuro' : 'claro';
  document.documentElement.dataset.tema = temaAtual;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = temaAtual === 'escuro' ? '#14162e' : '#2b2d56';
  for (const btn of [$('temaBtn'), $('temaBtnLogin')]) {
    if (!btn) continue;
    btn.textContent = rotuloBotaoTema(temaAtual);
    btn.setAttribute('aria-pressed', String(temaAtual === 'escuro'));
  }
  if (salvar) localStorage.setItem(CHAVE_TEMA, temaAtual);
}
aplicarTema(temaAtual, false);
for (const id of ['temaBtn', 'temaBtnLogin'])
  $(id)?.addEventListener('click', () => aplicarTema(alternarTema(temaAtual), true));
// Sem escolha salva, acompanha a troca de tema do sistema ao vivo.
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', ev => {
  if (!localStorage.getItem(CHAVE_TEMA)) aplicarTema(ev.matches ? 'escuro' : 'claro', false);
});

let eu = null;              // { id, nome, papel }
let conversaAtual = { tipo: 'sala', id: 'geral' }; // ou { tipo:'privado', id: pessoaId }
let mensagens = [];         // últimas mensagens de todas as salas (p/ não lidas)
let leituras = {};          // sala_id -> ISO
let leiturasPrivadas = {};  // pessoa_id -> ISO
let leiturasSalasOutros = {};    // sala_id -> { usuario_id -> ISO } (✓✓ da sala)
let leiturasPrivadasOutros = {}; // usuario_id -> ISO, leitura dele no privado comigo (✓✓)
let onlineIds = new Set();  // ids presentes (Presence)
let perfis = new Map();     // id -> { nome, papel }
let canal = null;
let anexoPendente = null;   // File escolhido, aguardando enviar
let modoAuth = 'entrar';    // 'entrar' | 'criar'
let usuarioPendente = null; // user Auth aguardando liberação (sem acesso ao chat)
let gravador = null;        // MediaRecorder em uso
let gravacaoStream = null;  // microfone aberto (fechar sempre ao parar/cancelar)
let gravacaoPartes = [];
let gravacaoCancelada = false;
let audioGravado = null;    // File pronto, aguardando Enviar/Cancelar
let audioPreviewUrl = null;
let audioTimer = null;
let audioSegundos = 0;
const AUDIO_MAX_SEGUNDOS = 300;
let reacoes = [];
let votosEnquete = [];
let confirmacoes = [];
let salasConfig = {}; // sala_id -> { somente_adm }
let encaminhando = null;
let fotoUrls = new Map();
let respondendoA = null;
let editando = null;
let avisoLigado = localStorage.getItem('chat-avisos') === '1';
let canalDigitando = null;  // canal privado da conversa aberta (broadcast efêmero)
let digitandoPor = new Map(); // autor_id -> nome, quem está digitando aqui
let digitandoTimers = new Map();
let ultimoDigitandoEnviado = 0;
let euDigitando = false;
let audioCtx = null; // 5 min: para sozinho p/ não passar de 10 MB
let canaisLigacao = new Map(); // pessoa_id -> canal privado do par (sinalização)
let ligacao = null; // { id, peerId, direcao, estado, pc, stream, oferta, ... }
let toqueTimer = null;
let enviando = false;       // trava duplo envio (Enter repetido)
let conversasEsgotadas = new Set(); // conversa sem página anterior
let carregandoAnteriores = false;
let fotoRenovacaoTimer = null;
let ultimaRenovacaoFotos = 0;
let agendamentos = []; let agendamentosSemSql = false; let agendamentoTimer = null;
let estadoConexao = navigator.onLine === false ? 'offline' : 'online';

const DEMO_MSGS = [
  ['Carlos', 'vendedor', 'Pedido 126190 saiu para entrega, bairro Água Fria.', '15:42'],
  ['Ana', 'caixa', 'Romaneio da tarde já impresso. Falta só conferir o pedido 126192.', '15:44'],
  ['Ewerton', 'responsavel', 'Beleza! Já compartilhei o PDF da folha no WhatsApp do motorista.', '15:46'],
  ['Pedro', 'suporte', 'Cliente do pedido 126192 ligou pedindo para entregar depois das 16h.', '15:48'],
  ['Carlos', 'vendedor', 'Anotado aqui na sala Entregas também, para não perder.', '15:49'],
];

// Selo de conexão real: internet do aparelho + estado do canal Realtime.
function atualizarConexao(estado) {
  estadoConexao = estado;
  const pill = $('conexaoPill');
  if (!pill) return;
  pill.className = `pill conexao-${estado}`;
  pill.replaceChildren();
  const dot = document.createElement('i'); dot.className = 'dot';
  pill.append(dot, document.createTextNode(` ${rotuloConexao(estado)}`));
  pill.title = estado === 'online' ? 'Conectado, mensagens em tempo real'
    : estado === 'offline' ? 'Sem internet neste aparelho'
    : 'Conexão caiu, tentando reconectar...';
}
window.addEventListener('offline', () => atualizarConexao('offline'));
window.addEventListener('online', () => atualizarConexao('reconectando'));

function mostrarApp() {
  $('loginView').hidden = true;
  $('pendenteView').hidden = true;
  $('appView').hidden = false;
  $('meNome').textContent = eu.nome;
  $('meSetor').textContent = rotuloPapel(eu.papel);
  desenharMeFoto();
  $('painelBtn').hidden = eu.papel !== 'responsavel';
  atualizarBotaoAviso();
  sincronizarPush();
  atualizarConexao(demo ? 'online' : estadoConexao);
  desenharSalas();
  desenharEquipe();
  atualizarCabecalho();
  atualizarBotaoPendencias();
}

// Conta criada mas ainda não liberada: NÃO carrega mensagens/anexos nem
// assina Realtime. O RLS também barra no banco (só perfil ativo lê/escreve).
function mostrarPendente(user, nome, papel) {
  usuarioPendente = user;
  eu = null;
  $('loginView').hidden = true;
  $('appView').hidden = true;
  $('pendenteView').hidden = false;
  $('pendenteNome').textContent = nome || 'equipe';
  $('pendenteSetor').textContent = rotuloPapel(papel);
  $('pendenteErro').textContent = '';
}

function mostrarLogin() {
  atualizarSeloETitulo(0); // sair limpa selo e título
  usuarioPendente = null;
  $('pendenteView').hidden = true;
  $('appView').hidden = true;
  $('loginView').hidden = false;
}

function desenharSalas(naoLidas = {}) {
  const nav = $('salas');
  nav.replaceChildren();
  for (const sala of SALAS) {
    const b = document.createElement('button');
    b.className = 'sala' + (conversaAtual.tipo === 'sala' && sala.id === conversaAtual.id ? ' ativa' : '');
    const nome = document.createElement('span');
    nome.textContent = `# ${sala.nome}`;
    b.append(nome);
    const n = naoLidas[sala.id] || 0;
    if (n > 0 && !(conversaAtual.tipo === 'sala' && sala.id === conversaAtual.id)) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = n > 99 ? '99+' : String(n);
      b.append(badge);
    }
    b.onclick = () => trocarSala(sala.id);
    nav.append(b);
  }
}

function atualizarCabecalho() {
  if (conversaAtual.tipo === 'privado') {
    const pessoa = perfis.get(conversaAtual.id);
    $('salaTitulo').textContent = `🔒 ${pessoa?.nome || 'Conversa privada'}`;
    $('salaSub').textContent = pessoa
      ? `${rotuloPapel(pessoa.papel)} · conversa privada, só vocês dois veem`
      : 'conversa privada, só vocês dois veem';
    $('texto').placeholder = `Mensagem privada para ${pessoa?.nome || 'a pessoa'}...`;
    $('ligarBtn').hidden = demo;
  } else {
    const sala = SALAS.find(s => s.id === conversaAtual.id);
    $('salaTitulo').textContent = `# Sala ${sala.nome}`;
    $('salaSub').textContent = demo ? 'MODO DEMO — dados fictícios, nada é salvo' : 'mensagens salvas na nuvem';
    $('texto').placeholder = 'Digite uma mensagem para a loja...';
    $('ligarBtn').hidden = true;
  }
  const podePostar = conversaAtual.tipo !== 'sala'
    || podePostarNaSala(conversaAtual.id, eu?.papel, salasConfig);
  $('somenteLeituraBar').hidden = podePostar;
  for (const id of ['texto','enviarBtn','anexoBtn','audioBtn','enqueteBtn']) {
    const el = $(id); if (el) el.disabled = !podePostar;
  }
  if (!podePostar) $('texto').placeholder = 'Avisos só leitura para a equipe';
}

// Lista da equipe ativa (menos eu): clicar abre o privado 1 a 1.
function desenharEquipe(naoLidasPrivadas = {}) {
  const nav = $('equipe');
  if (!nav) return;
  nav.replaceChildren();
  const pessoas = [...perfis.entries()]
    .filter(([id, pessoa]) => id !== eu?.id && pessoa.ativo !== false)
    .sort((a, b) => a[1].nome.localeCompare(b[1].nome, 'pt-BR'));
  if (!pessoas.length) {
    const vazio = document.createElement('p');
    vazio.className = 'equipe-vazia';
    vazio.textContent = 'Ninguém liberado ainda.';
    nav.append(vazio);
    return;
  }
  for (const [id, pessoa] of pessoas) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pessoa' + (conversaAtual.tipo === 'privado' && conversaAtual.id === id ? ' ativa' : '');
    const nome = document.createElement('span');
    nome.className = 'pessoa-nome';
    if (onlineIds.has(id)) {
      const dot = document.createElement('i'); dot.className = 'dot';
      nome.append(dot, document.createTextNode(' '));
    }
    nome.append(document.createTextNode(`${pessoa.nome} · ${rotuloPapel(pessoa.papel)}`));
    b.append(avatarEl(id, pessoa), nome);
    const n = naoLidasPrivadas[id] || 0;
    if (n > 0 && !(conversaAtual.tipo === 'privado' && conversaAtual.id === id)) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = n > 99 ? '99+' : String(n);
      b.append(badge);
    }
    b.onclick = () => trocarPrivado(id);
    nav.append(b);
  }
}

function avatarEl(id, pessoa, classe = 'mini-avatar') {
  const span = document.createElement('span');
  span.className = classe;
  const url = fotoUrls.get(id);
  if (url) {
    const img = document.createElement('img');
    img.src = url; img.alt = `Foto de ${pessoa?.nome || 'equipe'}`;
    img.onerror = () => renovarFotosExpiradas();
    span.append(img);
  } else {
    span.textContent = (pessoa?.nome || '?').slice(0, 1).toUpperCase();
  }
  return span;
}

function desenharMeFoto() {
  const btn = $('meAvatar');
  btn.replaceChildren();
  const url = fotoUrls.get(eu.id);
  if (url) {
    const img = document.createElement('img');
    img.src = url; img.alt = 'Minha foto de perfil';
    img.onerror = () => renovarFotosExpiradas();
    btn.append(img);
  } else btn.textContent = eu.nome.slice(0, 1).toUpperCase();
}

function desenharFixado() {
  const bar = $('fixadoBar');
  const fixada = mensagemFixada(mensagens, conversaAtual, eu.id);
  bar.replaceChildren();
  bar.hidden = !fixada;
  if (!fixada) return;
  const pin = document.createElement('span'); pin.textContent = '📌';
  const texto = document.createElement('span'); texto.className = 'fixado-texto';
  const nome = perfis.get(fixada.autor_id)?.nome || fixada.autor_nome || 'Equipe';
  texto.textContent = `${nome}: ${textoCitacao(fixada)}`;
  bar.append(pin, texto);
  const conf = confirmacaoResumo(confirmacoes, fixada.id, eu.id);
  const confInfo = document.createElement('span'); confInfo.className = 'confirmacao-info';
  const nomesConf = conf.ids.map(id => perfis.get(id)?.nome || 'Equipe');
  confInfo.textContent = conf.total ? `✓ ${conf.total} confirmou: ${nomesConf.join(', ')}` : 'Ninguém confirmou ainda';
  bar.append(confInfo);
  const confBtn = document.createElement('button');
  confBtn.type = 'button'; confBtn.className = 'acao' + (conf.euConfirmei ? ' reagi' : '');
  confBtn.textContent = conf.euConfirmei ? '✅ Li e entendi' : 'Li e entendi';
  confBtn.onclick = () => alternarConfirmacao(fixada);
  bar.append(confBtn);
  if (eu.papel === 'responsavel') {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'acao'; btn.textContent = 'Desfixar';
    btn.onclick = () => alternarFixado(fixada);
    bar.append(btn);
  }
}

function acoesMensagem(m) {
  const linha = document.createElement('div'); linha.className = 'acoes';
  const botao = (rotulo, titulo, fn, classe = '') => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `acao ${classe}`.trim();
    b.textContent = rotulo; b.title = titulo; b.onclick = fn;
    linha.append(b); return b;
  };
  if (!m.apagado_em) {
    botao('↩ Responder', 'Responder citando esta mensagem', () => responderA(m));
    for (const emoji of REACOES) {
      const r = resumoReacaoEmoji(reacoes, m.id, eu.id, emoji);
      botao(`${emoji}${r.total ? ` ${r.total}` : ''}`,
        r.euReagi ? `Tirar meu ${emoji}` : `Reagir com ${emoji}`,
        () => alternarReacao(m, emoji), r.euReagi ? 'reagi' : '');
    }
    botao('↪ Encaminhar', 'Encaminhar para sala ou pessoa', () => abrirEncaminhar(m));
    if (m.sala_id) {
      if (!m.status_operacional) {
        botao('🟠 Marcar pendente', 'Virar pendência operacional',
          () => mudarStatus(m, 'pendente'));
      } else {
        const prox = proximoStatus(m.status_operacional);
        botao(`${STATUS_OPERACIONAL[prox].icone} ${STATUS_OPERACIONAL[prox].rotulo}`,
          'Avançar status operacional', () => mudarStatus(m, prox));
      }
    }
    if (m.fixado) {
      const conf = confirmacaoResumo(confirmacoes, m.id, eu.id);
      botao(conf.euConfirmei ? `✅ Li e entendi (${conf.total})` : `Li e entendi (${conf.total})`,
        'Confirmar leitura do aviso fixado', () => alternarConfirmacao(m),
        conf.euConfirmei ? 'reagi' : '');
    }
    if (eu.papel === 'responsavel') {
      botao(m.fixado ? '📌 Desfixar' : '📌 Fixar', 'Fixar aviso no topo da conversa',
        () => alternarFixado(m));
    }
    if (podeEditarMensagem(m, eu.id)) {
      botao('✏️ Editar', 'Editar minha mensagem', () => editarMensagem(m));
      botao('🗑 Apagar', 'Apagar minha mensagem', () => apagarMensagem(m));
    }
  }
  return linha;
}

function ticksEl(m) {
  const conf = confirmacaoLeitura(m, eu.id, leiturasSalasOutros,
    leiturasPrivadasOutros, perfis);
  if (!conf) return null;
  const span = document.createElement('span');
  span.className = `ticks ${conf.nivel}`;
  span.dataset.ticksId = m.id;
  span.textContent = ` ${conf.simbolo}`;
  const nomes = conf.leitores.map(id => perfis.get(id)?.nome || 'Equipe');
  span.title = conf.nivel === 'enviado' ? 'Enviado, ainda não lido'
    : conf.totalOutros > 1
      ? `Lido por ${nomes.join(', ')} (${conf.leitores.length}/${conf.totalOutros})`
      : `Lido por ${nomes.join(', ')}`;
  span.setAttribute('aria-label', span.title);
  return span;
}

// Atualiza só os ✓✓ na tela (sem redesenhar: não corta áudio/anexo aberto).
function atualizarTicks() {
  for (const span of document.querySelectorAll('[data-ticks-id]')) {
    const m = mensagens.find(x => x.id === span.dataset.ticksId);
    const novo = m && ticksEl(m);
    if (novo) span.replaceWith(novo);
  }
}

function textoComMencoes(texto) {
  const p = document.createElement('p');
  const partes = String(texto).split(/(\s@[^\s]+|^@[^\s]+)/g);
  for (const parte of partes) {
    if (/^\s?@/.test(parte)) {
      const span = document.createElement('span'); span.className = 'mencao';
      span.textContent = parte; p.append(span);
    } else p.append(document.createTextNode(parte));
  }
  return p;
}
function enqueteEl(m) {
  const box = document.createElement('div'); box.className = 'enquete';
  const resumo = resumoEnquete(votosEnquete, m.id, m.enquete_opcoes.length, eu.id);
  m.enquete_opcoes.forEach((opcao, i) => {
    const btn = document.createElement('button'); btn.type = 'button';
    btn.className = 'enquete-opcao' + (resumo.meuVoto === i ? ' meu-voto' : '');
    const pct = resumo.total ? Math.round(100 * resumo.contagens[i] / resumo.total) : 0;
    const barra = document.createElement('i'); barra.className = 'enquete-barra';
    barra.style.width = `${pct}%`;
    const rotulo = document.createElement('span');
    rotulo.textContent = `${resumo.meuVoto === i ? '✅ ' : ''}${opcao} · ${resumo.contagens[i]} voto(s) (${pct}%)`;
    btn.append(barra, rotulo);
    btn.onclick = () => votarEnquete(m, i);
    box.append(btn);
  });
  const total = document.createElement('small');
  total.textContent = `📊 ${resumo.total} voto(s) — toque de novo na sua opção para tirar o voto`;
  box.append(total);
  return box;
}
function atualizarBotaoPendencias() {
  const btn = $('pendenciasBtn'); if (!btn || !eu) return;
  const n = pendenciasDoDia(mensagens).length;
  btn.textContent = `📋 Pendências de hoje${n ? ` (${n})` : ''}`;
}

// Scroll inteligente: mensagem nova só rola sozinha se a pessoa já estava
// perto do fim (ou trocou de conversa / mandou a própria). Senão mantém a
// posição de leitura e mostra o botão flutuante "↓ Novas mensagens".
function desenharMensagens(manterScroll = false, forcarFim = false) {
  const box = $('mensagens');
  const scrollAntes = box.scrollTop;
  const alturaAntes = box.scrollHeight;
  const estavaPertoDoFim = pertoDoFim(box.scrollTop, box.scrollHeight, box.clientHeight);
  box.replaceChildren();
  desenharFixado();
  const daConversa = mensagensDaConversa(mensagens, conversaAtual, eu.id);
  // Paginação: botão no topo quando pode haver página anterior.
  if (!demo && daConversa.length >= PAGINA_MENSAGENS
      && !conversasEsgotadas.has(chaveConversa(conversaAtual))) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'anteriores-btn';
    btn.textContent = carregandoAnteriores
      ? 'Carregando...' : '↑ Carregar mensagens anteriores';
    btn.disabled = carregandoAnteriores;
    btn.onclick = carregarAnteriores;
    box.append(btn);
  }
  const agrupadas = agruparComAnterior(daConversa);
  let diaAnterior = null;
  daConversa.forEach((m, i) => {
    const dia = chaveDia(m.criado_em);
    if (dia && dia !== diaAnterior) {
      const sep = document.createElement('div');
      sep.className = 'dia-sep';
      sep.textContent = rotuloDia(m.criado_em);
      box.append(sep);
      diaAnterior = dia;
    }
    const agrupada = agrupadas[i];
    const div = document.createElement('article');
    div.className = 'msg' + (m.autor_id === eu.id ? ' minha' : '')
      + (agrupada ? ' agrupada' : '');
    const top = document.createElement('div'); top.className = 'top';
    const hora = document.createElement('time');
    hora.textContent = (m.hora || horaCurta(m.criado_em)) + (m.editado_em && !m.apagado_em ? ' · editado' : '');
    const ticks = ticksEl(m);
    if (ticks) hora.append(ticks);
    if (!agrupada) {
      const autorLinha = document.createElement('span'); autorLinha.className = 'autor-linha';
      const autor = document.createElement('strong');
      const perfilAutor = perfis.get(m.autor_id);
      const nomeAutor = perfilAutor?.nome || m.autor_nome || 'Equipe';
      const papelAutor = perfilAutor?.papel || m.autor_papel;
      autor.textContent = papelAutor ? `${nomeAutor} · ${rotuloPapel(papelAutor)}` : nomeAutor;
      autorLinha.append(avatarEl(m.autor_id, perfilAutor || { nome: nomeAutor }), autor);
      top.append(autorLinha, hora);
    } else {
      top.append(hora);
    }
    div.append(top);
    if (m.responde_a) {
      const citada = mensagens.find(x => x.id === m.responde_a);
      const cit = document.createElement('div'); cit.className = 'citacao';
      const nomeCitada = citada
        ? (perfis.get(citada.autor_id)?.nome || citada.autor_nome || 'Equipe') : 'Equipe';
      cit.textContent = `↩ ${nomeCitada}: ${textoCitacao(citada)}`;
      div.append(cit);
    }
    if (m.apagado_em) {
      const p = document.createElement('p'); p.className = 'apagada';
      p.textContent = '🚫 Mensagem apagada';
      div.append(p);
    } else {
      if (m.encaminhada_de) {
        const enc = document.createElement('div'); enc.className = 'encaminhada';
        enc.textContent = '↪ Encaminhada';
        div.append(enc);
      }
      if (m.texto) div.append(textoComMencoes(m.texto));
      if (m.enquete_opcoes?.length) div.append(enqueteEl(m));
      if (m.anexo_nome) div.append(cartaoAnexo(m));
      if (m.status_operacional && STATUS_OPERACIONAL[m.status_operacional]) {
        const st = document.createElement('div');
        st.className = `status-badge status-${m.status_operacional}`;
        const quem = m.status_por ? (perfis.get(m.status_por)?.nome || 'Equipe') : null;
        st.textContent = `${STATUS_OPERACIONAL[m.status_operacional].icone} ${STATUS_OPERACIONAL[m.status_operacional].rotulo}`
          + (quem ? ` · ${quem} ${horaCurta(m.status_em)}` : '');
        div.append(st);
      }
    }
    const acoes = acoesMensagem(m);
    if (acoes.childNodes.length) div.append(acoes);
    box.append(div);
  });
  if (manterScroll) {
    box.scrollTop = scrollAntes;
  } else if (forcarFim || estavaPertoDoFim || !alturaAntes) {
    box.scrollTop = box.scrollHeight;
    esconderBotaoNovas();
  } else {
    box.scrollTop = scrollAntes;
    mostrarBotaoNovas();
  }
}

function mostrarBotaoNovas() {
  const btn = $('novasBtn');
  if (btn) btn.hidden = false;
}
function esconderBotaoNovas() {
  const btn = $('novasBtn');
  if (btn) btn.hidden = true;
}
$('novasBtn')?.addEventListener('click', () => {
  const box = $('mensagens');
  box.scrollTop = box.scrollHeight;
  esconderBotaoNovas();
});
$('mensagens')?.addEventListener('scroll', () => {
  const box = $('mensagens');
  if (pertoDoFim(box.scrollTop, box.scrollHeight, box.clientHeight)) {
    esconderBotaoNovas();
  }
});

function iconeAnexo(tipo) {
  if (ehAudio(tipo)) return '🎤';
  if (String(tipo).startsWith('image/')) return '🖼️';
  if (tipo === 'application/pdf') return '📄';
  return '📎';
}

function cartaoAnexo(m) {
  const card = document.createElement('div'); card.className = 'anexo-card';
  const icone = document.createElement('span'); icone.textContent = iconeAnexo(m.anexo_tipo);
  const info = document.createElement('div'); info.className = 'info';
  const nome = document.createElement('strong'); nome.textContent = m.anexo_nome;
  const meta = document.createElement('small');
  meta.textContent = formatarTamanho(m.anexo_tamanho);
  info.append(nome, meta);
  const btn = document.createElement('button'); btn.type = 'button';
  btn.textContent = ehAudio(m.anexo_tipo) ? '▶ Ouvir'
    : String(m.anexo_tipo).startsWith('image/') ? 'Ver foto' : 'Abrir';
  btn.onclick = () => abrirAnexo(m, btn, card);
  card.append(icone, info, btn);
  if (ehAudio(m.anexo_tipo)) {
    const tr = document.createElement('button'); tr.type = 'button';
    tr.textContent = 'Transcrever';
    tr.title = 'Transcrição de áudio (precisa ativar no servidor)';
    tr.onclick = () => alert('Transcrição ainda não ativada: ela precisa de uma Edge Function no Supabase com um serviço de transcrição (chave/custo). Sem isso, o chat não inventa texto do áudio. Por enquanto, use ▶ Ouvir.');
    card.append(tr);
  }
  return card;
}

// Anexo é privado: só abre com link assinado temporário (5 min), gerado na hora.
function mostrarPlayerAudio(card, btn, url) {
  let player = card.querySelector('audio');
  if (!player) {
    player = document.createElement('audio');
    player.controls = true;
    player.preload = 'metadata';
    card.append(player);
  }
  player.src = url;
  btn.textContent = '▶ Ouvir';
  player.play().catch(() => { /* usuário aperta o play do player */ });
}

async function abrirAnexo(m, btn, card) {
  if (m.anexo_url_local) {
    if (ehAudio(m.anexo_tipo)) mostrarPlayerAudio(card, btn, m.anexo_url_local);
    else window.open(m.anexo_url_local, '_blank', 'noopener');
    return;
  }
  if (!supabase || !m.anexo_path) return;
  btn.disabled = true; btn.textContent = 'Abrindo...';
  const { data, error } = await supabase.storage
    .from('chat-anexos').createSignedUrl(m.anexo_path, 300);
  btn.disabled = false;
  btn.textContent = ehAudio(m.anexo_tipo) ? '▶ Ouvir'
    : String(m.anexo_tipo).startsWith('image/') ? 'Ver foto' : 'Abrir';
  if (error || !data?.signedUrl) { alert('Não foi possível abrir o anexo. Tente de novo.'); return; }
  if (ehAudio(m.anexo_tipo)) {
    // Player na própria mensagem, com o link assinado temporário (5 min).
    mostrarPlayerAudio(card, btn, data.signedUrl);
  } else if (String(m.anexo_tipo).startsWith('image/') && !card.querySelector('img')) {
    const img = document.createElement('img');
    img.className = 'anexo-thumb'; img.alt = m.anexo_nome; img.src = data.signedUrl;
    card.after(img);
  } else {
    window.open(data.signedUrl, '_blank', 'noopener');
  }
}

function limparAnexoPendente() {
  anexoPendente = null;
  $('anexoInput').value = '';
  $('anexoPreview').hidden = true;
  $('anexoInfo').textContent = '';
}

// Selo no ícone do app instalado (Badging API; onde não há suporte,
// simplesmente não aparece) + título da aba alternando até ler tudo.
let seloTotal = 0, seloTimer = null, seloAlternando = false;
function atualizarSeloETitulo(total) {
  seloTotal = total;
  try {
    const p = total > 0 ? navigator.setAppBadge?.(total) : navigator.clearAppBadge?.();
    p?.catch?.(() => {});
  } catch { /* sem selo neste navegador/aparelho */ }
  if (!total) {
    clearInterval(seloTimer); seloTimer = null; seloAlternando = false;
    document.title = TITULO_BASE;
    return;
  }
  document.title = tituloAba(total, seloAlternando);
  if (!seloTimer) {
    seloTimer = setInterval(() => {
      seloAlternando = !seloAlternando;
      document.title = tituloAba(seloTotal, seloAlternando);
    }, 1000);
  }
}
function atualizarNaoLidas() {
  const porSala = contarNaoLidas(mensagens, leituras, eu.id);
  const porPessoa = contarNaoLidasPrivadas(mensagens, leiturasPrivadas, eu.id);
  desenharSalas(porSala);
  desenharEquipe(porPessoa);
  atualizarSeloETitulo(totalNaoLidas(porSala, porPessoa));
}

async function marcarLida(salaId) {
  leituras[salaId] = new Date().toISOString();
  atualizarNaoLidas();
  if (supabase && eu) {
    await supabase.from('chat_leituras').upsert(
      { usuario_id: eu.id, sala_id: salaId, ultima_leitura_em: leituras[salaId] },
      { onConflict: 'usuario_id,sala_id' });
  }
}

async function marcarLidaPrivada(pessoaId) {
  leiturasPrivadas[pessoaId] = new Date().toISOString();
  atualizarNaoLidas();
  if (supabase && eu) {
    await supabase.from('chat_leituras_privadas').upsert(
      { usuario_id: eu.id, outro_id: pessoaId, ultima_leitura_em: leiturasPrivadas[pessoaId] },
      { onConflict: 'usuario_id,outro_id' });
  }
}

async function marcarConversaAtualLida() {
  if (conversaAtual.tipo === 'privado') await marcarLidaPrivada(conversaAtual.id);
  else await marcarLida(conversaAtual.id);
}

async function trocarSala(salaId) {
  fecharMenuMobile();
  cancelarRespostaEdicao();
  enviarDigitando(false);
  conversaAtual = { tipo: 'sala', id: salaId };
  limparDigitando();
  atualizarCabecalho();
  desenharMensagens(false, true);
  assinarDigitando();
  await marcarConversaAtualLida();
}

async function trocarPrivado(pessoaId) {
  fecharMenuMobile();
  cancelarRespostaEdicao();
  enviarDigitando(false);
  conversaAtual = { tipo: 'privado', id: pessoaId };
  limparDigitando();
  atualizarCabecalho();
  desenharMensagens(false, true);
  assinarDigitando();
  await marcarConversaAtualLida();
}

// Foto de perfil: link assinado de 1 h. Renova sozinho a cada 50 min e
// também se uma imagem falhar (link expirado), com trava anti-loop.
async function carregarFotos() {
  fotoUrls = new Map();
  if (!supabase) return;
  const comFoto = [...perfis.entries()].filter(([, p]) => p.foto_path);
  if (comFoto.length) {
    const { data } = await supabase.storage.from('chat-anexos')
      .createSignedUrls(comFoto.map(([, p]) => p.foto_path), 3600);
    (data || []).forEach((item, i) => {
      if (item?.signedUrl) fotoUrls.set(comFoto[i][0], item.signedUrl);
    });
  }
  clearTimeout(fotoRenovacaoTimer);
  fotoRenovacaoTimer = setTimeout(async () => {
    await carregarFotos();
    if (eu) { desenharMeFoto(); desenharMensagens(true); atualizarNaoLidas(); }
  }, 50 * 60 * 1000);
}

async function renovarFotosExpiradas() {
  const agora = Date.now();
  if (!supabase || !eu || agora - ultimaRenovacaoFotos < 60000) return;
  ultimaRenovacaoFotos = agora;
  await carregarFotos();
  desenharMeFoto(); desenharMensagens(true); atualizarNaoLidas();
}

// Consulta de uma conversa (sala ou privado com uma pessoa), página de
// PAGINA_MENSAGENS, opcionalmente só anteriores a um instante (paginação).
// O RLS limita o privado aos dois do par; o filtro aqui é só de tela.
function consultaConversa(conversa, antesDe = null) {
  let q = supabase.from('chat_mensagens').select('*');
  if (conversa.tipo === 'privado') {
    q = q.is('sala_id', null).or(
      `and(autor_id.eq.${eu.id},destinatario_id.eq.${conversa.id}),`
      + `and(autor_id.eq.${conversa.id},destinatario_id.eq.${eu.id})`);
  } else {
    q = q.eq('sala_id', conversa.id);
  }
  if (antesDe) q = q.lt('criado_em', antesDe);
  return q.order('criado_em', { ascending: false }).limit(PAGINA_MENSAGENS);
}

async function carregarAnteriores() {
  if (carregandoAnteriores || demo || !supabase) return;
  const daConversa = mensagensDaConversa(mensagens, conversaAtual, eu.id);
  if (!daConversa.length) return;
  carregandoAnteriores = true;
  desenharMensagens(true);
  try {
    const { data, error } = await consultaConversa(
      conversaAtual, daConversa[0].criado_em);
    if (error) throw error;
    const pagina = data || [];
    if (pagina.length < PAGINA_MENSAGENS) {
      conversasEsgotadas.add(chaveConversa(conversaAtual));
    }
    mensagens = mesclarMensagens(mensagens, pagina);
    // Reações das mensagens recém-carregadas.
    if (pagina.length) {
      const { data: novasReacoes } = await supabase.from('chat_reacoes')
        .select('*').in('mensagem_id', pagina.map(m => m.id));
      for (const r of novasReacoes || []) {
        if (!reacoes.some(x => x.mensagem_id === r.mensagem_id
            && x.usuario_id === r.usuario_id && x.emoji === r.emoji)) reacoes.push(r);
      }
      const [{ data: novosVotos }, { data: novasConf }] = await Promise.all([
        supabase.from('chat_enquete_votos').select('*').in('mensagem_id', pagina.map(m => m.id)),
        supabase.from('chat_confirmacoes').select('*').in('mensagem_id', pagina.map(m => m.id)),
      ]);
      for (const v of novosVotos || []) {
        if (!votosEnquete.some(x => x.mensagem_id === v.mensagem_id && x.usuario_id === v.usuario_id)) votosEnquete.push(v);
      }
      for (const c of novasConf || []) {
        if (!confirmacoes.some(x => x.mensagem_id === c.mensagem_id && x.usuario_id === c.usuario_id)) confirmacoes.push(c);
      }
    }
    // Mantém a posição de leitura: compensa a altura que entrou no topo.
    const box = $('mensagens');
    const alturaAntes = box.scrollHeight;
    const scrollAntes = box.scrollTop;
    carregandoAnteriores = false;
    desenharMensagens(true);
    box.scrollTop = scrollAntes + (box.scrollHeight - alturaAntes);
  } catch {
    carregandoAnteriores = false;
    desenharMensagens(true);
    alert('Não foi possível carregar as mensagens anteriores. Tente de novo.');
  }
}

async function carregarTudo() {
  let listaPerfis = (await supabase.from('chat_perfis')
    .select('id,nome,papel,ativo,foto_path')).data;
  if (!listaPerfis) {
    listaPerfis = (await supabase.from('chat_perfis')
      .select('id,nome,papel').eq('ativo', true)).data || [];
    listaPerfis = listaPerfis.map(p => ({ ...p, ativo: true, foto_path: null }));
  }
  perfis = new Map(listaPerfis.map(p => [p.id,
    { nome: p.nome, papel: p.papel, ativo: p.ativo, foto_path: p.foto_path }]));
  // Paginação por conversa: últimas PAGINA_MENSAGENS de cada sala e de
  // cada privado (antes era um limite global: uma sala ativa escondia o
  // histórico das outras). Fixada antiga entra junto, para o aviso do topo
  // não sumir quando a página não alcança a mensagem fixada.
  conversasEsgotadas = new Set();
  const conversas = [
    ...SALAS.map(sala => ({ tipo: 'sala', id: sala.id })),
    ...[...perfis.entries()]
      .filter(([id, pessoa]) => id !== eu.id && pessoa.ativo !== false)
      .map(([id]) => ({ tipo: 'privado', id })),
  ];
  const paginas = await Promise.all(conversas.map(async conversa => {
    const { data, error } = await consultaConversa(conversa);
    if (error) throw error;
    const pagina = data || [];
    if (pagina.length < PAGINA_MENSAGENS) {
      conversasEsgotadas.add(chaveConversa(conversa));
    }
    let fixada = [];
    if (conversa.tipo === 'sala') {
      const { data: f } = await supabase.from('chat_mensagens').select('*')
        .eq('sala_id', conversa.id).eq('fixado', true)
        .order('criado_em', { ascending: false }).limit(1);
      fixada = f || [];
    }
    return [...pagina, ...fixada];
  }));
  mensagens = mesclarMensagens([], paginas.flat());
  const { data: listaSalas } = await supabase.from('chat_salas')
    .select('id,somente_adm');
  salasConfig = Object.fromEntries((listaSalas || []).map(x => [x.id, x]));
  const idsMsgs = mensagens.map(m => m.id);
  const [{ data: listaLeituras }, { data: listaLeiturasPrivadas }, { data: listaReacoes },
    { data: listaVotos }, { data: listaConfirmacoes }] =
    await Promise.all([
      supabase.from('chat_leituras').select('*'),
      supabase.from('chat_leituras_privadas').select('*'),
      mensagens.length
        ? supabase.from('chat_reacoes').select('*').in('mensagem_id', idsMsgs)
        : Promise.resolve({ data: [] }),
      mensagens.length
        ? supabase.from('chat_enquete_votos').select('*').in('mensagem_id', idsMsgs)
        : Promise.resolve({ data: [] }),
      mensagens.length
        ? supabase.from('chat_confirmacoes').select('*').in('mensagem_id', idsMsgs)
        : Promise.resolve({ data: [] }),
    ]);
  votosEnquete = listaVotos || [];
  confirmacoes = listaConfirmacoes || [];
  leituras = {}; leiturasSalasOutros = {};
  for (const l of listaLeituras || []) {
    if (l.usuario_id === eu.id) leituras[l.sala_id] = l.ultima_leitura_em;
    else (leiturasSalasOutros[l.sala_id] ??= {})[l.usuario_id] = l.ultima_leitura_em;
  }
  leiturasPrivadas = {}; leiturasPrivadasOutros = {};
  for (const l of listaLeiturasPrivadas || []) {
    if (l.usuario_id === eu.id) leiturasPrivadas[l.outro_id] = l.ultima_leitura_em;
    else if (l.outro_id === eu.id) leiturasPrivadasOutros[l.usuario_id] = l.ultima_leitura_em;
  }
  reacoes = listaReacoes || [];
  const ag = await supabase.from('chat_agendamentos').select('*').order('quando_em');
  agendamentosSemSql = Boolean(ag.error); agendamentos = ag.data || [];
  await carregarFotos();
}

function assinarRealtime() {
  canal = supabase.channel('chat-loja', { config: { presence: { key: eu.id } } })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_mensagens' }, ({ new: m }) => {
      if (mensagens.some(x => x.id === m.id)) return;
      mensagens.push(m);
      // RLS: privada só chega aqui para autor/destinatário, nunca para a sala.
      avisarNovaMensagem(m);
      if (mensagensDaConversa([m], conversaAtual, eu.id).length) {
        desenharMensagens(false, m.autor_id === eu.id); marcarConversaAtualLida();
      } else atualizarNaoLidas();
      atualizarBotaoPendencias();
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_mensagens' }, ({ new: m }) => {
      const i = mensagens.findIndex(x => x.id === m.id);
      if (i >= 0) mensagens[i] = m; else mensagens.push(m);
      desenharMensagens(true); atualizarNaoLidas(); atualizarBotaoPendencias();
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_mensagens' }, ({ old: m }) => {
      mensagens = mensagens.filter(x => x.id !== m.id);
      desenharMensagens(true); atualizarNaoLidas();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_reacoes' }, payload => {
      if (payload.eventType === 'INSERT') {
        if (!reacoes.some(r => r.mensagem_id === payload.new.mensagem_id
          && r.usuario_id === payload.new.usuario_id
          && r.emoji === payload.new.emoji)) reacoes.push(payload.new);
      } else if (payload.eventType === 'DELETE') {
        reacoes = reacoes.filter(r => !(r.mensagem_id === payload.old.mensagem_id
          && r.usuario_id === payload.old.usuario_id
          && (!payload.old.emoji || r.emoji === payload.old.emoji)));
      }
      desenharMensagens(true);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_enquete_votos' }, payload => {
      if (payload.eventType === 'DELETE') {
        votosEnquete = votosEnquete.filter(v => !(v.mensagem_id === payload.old.mensagem_id
          && v.usuario_id === payload.old.usuario_id));
      } else if (payload.new?.mensagem_id) {
        votosEnquete = votosEnquete.filter(v => !(v.mensagem_id === payload.new.mensagem_id
          && v.usuario_id === payload.new.usuario_id));
        votosEnquete.push(payload.new);
      }
      desenharMensagens(true);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_confirmacoes' }, payload => {
      if (payload.eventType === 'DELETE') {
        confirmacoes = confirmacoes.filter(c => !(c.mensagem_id === payload.old.mensagem_id
          && c.usuario_id === payload.old.usuario_id));
      } else if (payload.new?.mensagem_id
          && !confirmacoes.some(c => c.mensagem_id === payload.new.mensagem_id
            && c.usuario_id === payload.new.usuario_id)) {
        confirmacoes.push(payload.new);
      }
      desenharMensagens(true);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_salas' }, payload => {
      if (payload.new?.id) {
        salasConfig[payload.new.id] = payload.new;
        atualizarCabecalho();
      }
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_leituras' }, payload => {
      const l = payload.new;
      if (!l?.usuario_id || l.usuario_id === eu.id) return;
      (leiturasSalasOutros[l.sala_id] ??= {})[l.usuario_id] = l.ultima_leitura_em;
      atualizarTicks();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_leituras_privadas' }, payload => {
      const l = payload.new;
      // RLS: linha privada só chega aos dois do par; aqui só interessa a
      // leitura do outro na conversa comigo (meu ✓✓).
      if (!l?.usuario_id || l.usuario_id === eu.id || l.outro_id !== eu.id) return;
      leiturasPrivadasOutros[l.usuario_id] = l.ultima_leitura_em;
      atualizarTicks();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_perfis' }, async payload => {
      const p = payload.new;
      if (!p?.id) return;
      if (p.id === eu.id && p.ativo === false) {
        alert('Seu acesso foi desativado pelo responsável.');
        location.reload(); return;
      }
      const fotoMudou = perfis.get(p.id)?.foto_path !== p.foto_path;
      perfis.set(p.id, { nome: p.nome, papel: p.papel, ativo: p.ativo, foto_path: p.foto_path });
      if (p.id === eu.id) { eu.papel = p.papel; eu.foto_path = p.foto_path; }
      if (fotoMudou) await carregarFotos();
      mostrarApp(); desenharMensagens(true); atualizarNaoLidas(); assinarLigacoes();
      if (!$('painelView').hidden) desenharPainel();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_agendamentos' }, payload => {
      if (payload.eventType === 'DELETE') agendamentos = agendamentos.filter(a => a.id !== payload.old.id);
      else if (payload.new?.id) { agendamentos = agendamentos.filter(a => a.id !== payload.new.id); agendamentos.push(payload.new); }
      desenharOrganizacao(); atualizarBotaoOrganizacao();
    })
    .on('presence', { event: 'sync' }, () => {
      const estado = canal.presenceState();
      const pessoas = Object.values(estado).flat().filter(p => p.nome && p.id);
      const unicos = [...new Map(pessoas.map(p => [p.id, p])).values()];
      onlineIds = new Set(pessoas.map(p => p.id).filter(Boolean));
      atualizarNaoLidas();
      $('onlineCount').textContent = String(unicos.length);
      const ul = $('onlineList');
      ul.replaceChildren(...unicos.map(p => {
        const li = document.createElement('li');
        li.innerHTML = '<i class="dot"></i> ';
        li.append(document.createTextNode(`${p.nome} · ${rotuloPapel(p.papel)}`));
        return li;
      }));
    })
    .subscribe(async status => {
      if (status === 'SUBSCRIBED') {
        atualizarConexao('online');
        await canal.track({ id: eu.id, nome: eu.nome, papel: eu.papel });
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        atualizarConexao(navigator.onLine === false ? 'offline' : 'reconectando');
      } else if (status === 'CLOSED' && navigator.onLine === false) {
        atualizarConexao('offline');
      }
    });
}

async function buscarOuCriarPerfilPendente(user) {
  let { data: perfil, error } = await supabase
    .from('chat_perfis').select('id,nome,papel,ativo,foto_path').eq('id', user.id).maybeSingle();
  if (error) {
    ({ data: perfil, error } = await supabase
      .from('chat_perfis').select('id,nome,papel,ativo').eq('id', user.id).maybeSingle());
  }
  if (error) throw error;
  if (perfil) return perfil;
  // Recuperação: conta do chat (@chat.loja.local) sem perfil — ex.: o insert
  // do cadastro falhou. Cria pendente; a policy só aceita ativo=false/vendedor.
  if (!String(user.email || '').endsWith('@chat.loja.local')) return null;
  const nome = user.user_metadata?.nome
    || String(user.email).split('@')[0].replace(/\./g, ' ');
  const papel = user.user_metadata?.papel;
  const { data: criado, error: erroInsert } = await supabase
    .from('chat_perfis')
    .insert({ id: user.id, ...perfilPendente(nome, papel) })
    .select('id,nome,papel,ativo').single();
  if (erroInsert) throw erroInsert;
  return criado;
}

async function entrarComSessao(user) {
  const perfil = await buscarOuCriarPerfilPendente(user);
  if (!perfil) {
    await supabase.auth.signOut();
    throw new Error('Usuário sem perfil da equipe. Crie a conta na aba Criar conta.');
  }
  if (!perfil.ativo) { mostrarPendente(user, perfil.nome, perfil.papel); return; }
  usuarioPendente = null;
  eu = { id: perfil.id, nome: perfil.nome, papel: perfil.papel, foto_path: perfil.foto_path || null };
  await carregarTudo();
  mostrarApp();
  desenharMensagens(false, true);
  atualizarNaoLidas();
  assinarRealtime(); iniciarAgendamentos();
  assinarDigitando();
  assinarLigacoes();
  const conversaPush = conversaDoParametro(location.search);
  if (conversaPush?.tipo === 'sala') await trocarSala(conversaPush.id);
  else if (conversaPush?.tipo === 'privado' && perfis.has(conversaPush.id)) {
    await trocarPrivado(conversaPush.id);
  } else await marcarConversaAtualLida();
}

function iniciarDemo() {
  eu = { id: 'demo-ewerton', nome: 'Ewerton', papel: 'responsavel' };
  mensagens = DEMO_MSGS.map(([nome, papel, texto, hora], i) => ({
    id: `demo-${i}`, sala_id: 'geral', autor_id: nome === 'Ewerton' ? eu.id : `demo-${nome}`,
    autor_nome: nome, autor_papel: papel, texto, hora, criado_em: new Date().toISOString(),
  }));
  perfis = new Map([
    [eu.id, { nome: 'Ewerton', papel: 'responsavel', ativo: true, foto_path: null }],
    ['demo-Carlos', { nome: 'Carlos', papel: 'vendedor', ativo: true, foto_path: null }],
    ['demo-Ana', { nome: 'Ana', papel: 'caixa', ativo: true, foto_path: null }],
    ['demo-Pedro', { nome: 'Pedro', papel: 'suporte', ativo: true, foto_path: null }],
    ['demo-Maria', { nome: 'Maria', papel: 'vendedor', ativo: false, foto_path: null }],
  ]);
  salasConfig = { avisos: { id: 'avisos', somente_adm: true } };
  mensagens[0].fixado = true;
  mensagens[1].status_operacional = 'pendente';
  mensagens[3].status_operacional = 'andamento';
  mensagens[3].status_por = 'demo-Carlos';
  mensagens[3].status_em = new Date().toISOString();
  votosEnquete = []; confirmacoes = [];
  const agoraDemo = new Date(Date.now() + 60000).toISOString();
  leiturasSalasOutros = { geral: { 'demo-Carlos': agoraDemo, 'demo-Ana': agoraDemo } };
  leiturasPrivadasOutros = {};
  reacoes = [{ mensagem_id: 'demo-0', usuario_id: 'demo-Ana', emoji: REACAO_EMOJI }];
  onlineIds = new Set(perfis.keys());
  mensagens.push({ id: 'demo-privada', sala_id: null, destinatario_id: eu.id,
    autor_id: 'demo-Carlos', autor_nome: 'Carlos', autor_papel: 'vendedor',
    texto: 'Privado: consegue cobrir meu balcão às 16h?', hora: '15:52',
    criado_em: new Date().toISOString() });
  mostrarApp();
  $('onlineCount').textContent = '4';
  $('onlineList').replaceChildren(...[
    ['Ewerton', 'responsavel'], ['Carlos', 'vendedor'], ['Ana', 'caixa'], ['Pedro', 'suporte'],
  ].map(([nome, papel]) => {
    const li = document.createElement('li');
    li.innerHTML = '<i class="dot"></i> ';
    li.append(document.createTextNode(`${nome} · ${rotuloPapel(papel)}`));
    return li;
  }));
  mensagens.push({ id: 'demo-anexo', sala_id: 'geral', autor_id: 'demo-Ana', autor_nome: 'Ana',
    texto: 'Segue a foto do romaneio assinado.', hora: '15:50', autor_papel: 'caixa', criado_em: new Date().toISOString(),
    anexo_nome: 'romaneio-assinado.jpg', anexo_tipo: 'image/jpeg', anexo_tamanho: 482000 });
  mensagens.push({ id: 'demo-audio', sala_id: 'geral', autor_id: 'demo-Carlos', autor_nome: 'Carlos',
    texto: '', hora: '15:51', autor_papel: 'vendedor', criado_em: new Date().toISOString(),
    anexo_nome: 'audio-20261228-155100.webm', anexo_tipo: 'audio/webm', anexo_tamanho: 68400 });
  desenharSalas({ balcao: 2, avisos: 1 });
  desenharEquipe({ 'demo-Carlos': 1 });
  atualizarSeloETitulo(totalNaoLidas({ balcao: 2, avisos: 1 }, { 'demo-Carlos': 1 }));
  desenharMensagens(false, true);
}

function trocarModoAuth(modo) {
  modoAuth = modo;
  const criar = modo === 'criar';
  $('abaEntrar').classList.toggle('ativa', !criar);
  $('abaCriar').classList.toggle('ativa', criar);
  $('abaEntrar').setAttribute('aria-selected', String(!criar));
  $('abaCriar').setAttribute('aria-selected', String(criar));
  $('loginTitulo').textContent = criar ? 'Criar conta' : 'Entrar';
  $('loginSub').textContent = criar
    ? 'Nome, setor e senha. Depois o responsável libera seu acesso.'
    : 'Só a equipe entra, cada um com sua senha.';
  $('setorWrap').hidden = !criar;
  $('loginBtn').textContent = criar ? 'Criar conta' : 'Entrar';
  $('loginSenha').autocomplete = criar ? 'new-password' : 'current-password';
  $('loginErro').textContent = '';
}
// Menu mobile em gaveta: ☰ abre, ✕/fundo/escolher conversa fecha.
function abrirMenuMobile() {
  $('sidebar')?.classList.add('aberta');
  $('menuOverlay').hidden = false;
  $('menuBtn')?.setAttribute('aria-expanded', 'true');
}
function fecharMenuMobile() {
  $('sidebar')?.classList.remove('aberta');
  const overlay = $('menuOverlay'); if (overlay) overlay.hidden = true;
  $('menuBtn')?.setAttribute('aria-expanded', 'false');
}
$('menuBtn')?.addEventListener('click', abrirMenuMobile);
$('menuFechar')?.addEventListener('click', fecharMenuMobile);
$('menuOverlay')?.addEventListener('click', fecharMenuMobile);
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') fecharMenuMobile(); });

$('abaEntrar').addEventListener('click', () => trocarModoAuth('entrar'));
$('abaCriar').addEventListener('click', () => trocarModoAuth('criar'));

async function criarConta() {
  const v = validarCadastro($('loginNome').value, $('loginSenha').value, $('loginSetor').value);
  if (!v.ok) { $('loginErro').textContent = v.erro; return; }
  const { data, error } = await supabase.auth.signUp({
    email: v.email,
    password: $('loginSenha').value,
    options: { data: { nome: v.nome, papel: v.papel } },
  });
  if (error) {
    $('loginErro').textContent = /already|registered|exists/i.test(error.message || '')
      ? 'Já existe conta com esse nome. Use a aba Entrar.'
      : 'Não foi possível criar a conta. Confira nome/senha e tente de novo.';
    return;
  }
  // Com confirmação de e-mail ligada o Supabase não devolve sessão e o
  // e-mail interno não recebe mensagem: o README manda desligar Confirm email.
  if (!data.session || !data.user) {
    $('loginErro').textContent = 'Conta criada, mas sem sessão: o responsável precisa '
      + 'desligar a confirmação de e-mail no Supabase (ver README) e liberar seu perfil.';
    return;
  }
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    $('loginErro').textContent = 'Já existe conta com esse nome. Use a aba Entrar.';
    return;
  }
  const { error: erroPerfil } = await supabase.from('chat_perfis')
    .insert({ id: data.user.id, ...perfilPendente(v.nome, v.papel) });
  if (erroPerfil && erroPerfil.code !== '23505') throw erroPerfil;
  mostrarPendente(data.user, v.nome, v.papel);
}

$('loginForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  $('loginErro').textContent = '';
  if (!configurado) { $('setupAviso').hidden = false; return; }
  $('loginBtn').disabled = true;
  try {
    if (modoAuth === 'criar') { await criarConta(); return; }
    const email = emailDoNome($('loginNome').value);
    const { data, error } = await supabase.auth.signInWithPassword({
      email, password: $('loginSenha').value,
    });
    if (error) { $('loginErro').textContent = 'Nome ou senha não conferem.'; return; }
    await entrarComSessao(data.user);
  } catch (e) {
    $('loginErro').textContent = e.message || 'Não foi possível entrar. Tente de novo.';
  } finally {
    $('loginBtn').disabled = false;
  }
});

$('pendenteVerificar').addEventListener('click', async () => {
  if (!supabase || !usuarioPendente) { mostrarLogin(); return; }
  $('pendenteErro').textContent = '';
  $('pendenteVerificar').disabled = true;
  try {
    await entrarComSessao(usuarioPendente);
    if (usuarioPendente) {
      $('pendenteErro').textContent = 'Ainda aguardando liberação do responsável.';
    }
  } catch {
    $('pendenteErro').textContent = 'Não foi possível verificar. Confira a conexão.';
  } finally {
    $('pendenteVerificar').disabled = false;
  }
});

$('pendenteSair').addEventListener('click', async () => {
  if (supabase) await supabase.auth.signOut();
  mostrarLogin();
});

$('anexoBtn').addEventListener('click', () => $('anexoInput').click());

function escolherAnexo(arquivo) {
  if (!arquivo) return;
  const v = validarAnexo(arquivo);
  if (!v.ok) { alert(v.erro); limparAnexoPendente(); return; }
  anexoPendente = arquivo;
  $('anexoInfo').textContent = `${v.nome} · ${formatarTamanho(v.tamanho)}`;
  $('anexoPreview').hidden = false;
  $('texto').focus();
}

$('anexoInput').addEventListener('change', () => {
  escolherAnexo($('anexoInput').files?.[0]);
});

// Colar imagem com Ctrl+V no campo de texto (print/foto da área de
// transferência no PC): vira anexo pendente igual ao clipe 📎.
$('texto').addEventListener('paste', ev => {
  const itens = [...(ev.clipboardData?.items || [])]
    .filter(item => item.kind === 'file' && item.type.startsWith('image/'));
  if (!itens.length) return;
  ev.preventDefault();
  const bruto = itens[0].getAsFile();
  if (!bruto) return;
  const nome = nomeArquivoColado(bruto.type);
  if (!nome) { alert('Imagem colada em formato não aceito. Use JPG, PNG, WEBP ou GIF.'); return; }
  escolherAnexo(new File([bruto], nome, { type: bruto.type }));
});

$('anexoRemover').addEventListener('click', limparAnexoPendente);

// Envia texto e/ou arquivo (anexo do clipe ou áudio gravado) para a sala atual.
async function enviarMensagem(texto, arquivo, extra = {}) {
  if (demo) {
    const destino = destinoMensagem(conversaAtual, eu.id);
    mensagens.push({ id: crypto.randomUUID(), ...destino, autor_id: eu.id,
      responde_a: extra.responde_a ?? respondendoA?.id ?? null,
      encaminhada_de: extra.encaminhada_de || null,
      enquete_opcoes: extra.enquete_opcoes || null,
      status_operacional: extra.status_operacional || null,
      autor_nome: eu.nome, texto, criado_em: new Date().toISOString(),
      ...(arquivo ? { anexo_nome: arquivo.name, anexo_tipo: arquivo.type,
        anexo_tamanho: arquivo.size, anexo_url_local: URL.createObjectURL(arquivo) } : {}) });
    desenharMensagens(false, true);
    return true;
  }
  $('enviarBtn').disabled = true;
  $('enviarBtn').textContent = arquivo ? 'Enviando...' : 'Enviar ➤';
  let caminho = null;
  try {
    let anexo = {};
    if (arquivo) {
      // Foto grande é reduzida no aparelho antes de subir (bucket/4G).
      const arquivoFinal = await comprimirImagem(arquivo);
      caminho = caminhoAnexo(eu.id, crypto.randomUUID(), arquivoFinal.name);
      const { error: erroUpload } = await supabase.storage
        .from('chat-anexos')
        .upload(caminho, arquivoFinal, { contentType: mimeBaseAudio(arquivoFinal.type) || arquivoFinal.type, upsert: false });
      if (erroUpload) throw erroUpload;
      anexo = { anexo_path: caminho, anexo_nome: arquivoFinal.name,
        anexo_tipo: mimeBaseAudio(arquivoFinal.type) || arquivoFinal.type, anexo_tamanho: arquivoFinal.size };
    }
    const destino = extra.destino || destinoMensagem(conversaAtual, eu.id);
    if (!destino) throw new Error('destino inválido');
    const { error } = await supabase.from('chat_mensagens')
      .insert({ ...destino, autor_id: eu.id, texto: texto || null,
        responde_a: extra.responde_a ?? respondendoA?.id ?? null,
        encaminhada_de: extra.encaminhada_de || null,
        enquete_opcoes: extra.enquete_opcoes || null,
        status_operacional: extra.status_operacional || null,
        ...(extra.anexo_existente || {}), ...anexo });
    if (error) throw error;
    return true; // a mensagem aparece pelo Realtime
  } catch {
    // Se a mensagem não gravou, apaga o arquivo para não ficar órfão no bucket.
    if (caminho) await supabase.storage.from('chat-anexos').remove([caminho]);
    alert('Não foi possível enviar. Confira a conexão e tente de novo.');
    return false;
  } finally {
    $('enviarBtn').disabled = false;
    $('enviarBtn').textContent = 'Enviar ➤';
  }
}

$('enviarForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  if (enviando) return;
  const textoDigitado = $('texto').value.trim();
  const v = textoDigitado ? validarMensagem(textoDigitado) : { ok: true, texto: '' };
  if (!v.ok) { alert(v.erro); return; }
  if (editando) { await salvarEdicao(v.texto); return; }
  if (!v.texto && !anexoPendente) return;
  const arquivo = anexoPendente;
  enviarDigitando(false);
  $('texto').value = '';
  // Anexo pendente só limpa DEPOIS de enviar: se a rede oscilar, o arquivo
  // continua escolhido para tentar de novo sem procurar de novo.
  enviando = true;
  try {
    const ok = await enviarMensagem(v.texto, arquivo);
    if (ok) { limparAnexoPendente(); cancelarRespostaEdicao(); }
    else if (v.texto) $('texto').value = v.texto;
  } finally {
    enviando = false;
  }
});

// --- Áudio: 🎤 grava no navegador (MediaRecorder), Parar mostra o player
// para conferir, Enviar manda como anexo privado, Cancelar descarta.
// Chrome/Android grava webm/opus; iPhone/Safari grava mp4 (m4a). Exige
// HTTPS (GitHub Pages já é) e permissão do microfone.
function fecharMicrofone() {
  gravacaoStream?.getTracks().forEach(t => t.stop());
  gravacaoStream = null;
  clearInterval(audioTimer);
  audioTimer = null;
}

function esconderBarraAudio() {
  $('audioBar').hidden = true;
  $('audioPreview').hidden = true;
  $('audioPreview').removeAttribute('src');
  $('audioParar').hidden = false;
  $('audioEnviar').hidden = true;
  $('audioEstado').hidden = false;
  if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
  audioPreviewUrl = null;
  audioGravado = null;
}

async function comecarGravacao() {
  if (gravador || audioGravado) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    alert('Este navegador não grava áudio aqui. Use Chrome/Android ou Safari atualizado, no link https do chat.');
    return;
  }
  try {
    gravacaoStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    alert('Microfone não liberado. Permita o microfone para este site e tente de novo.');
    return;
  }
  const mime = escolherMimeAudio(t => MediaRecorder.isTypeSupported(t));
  try {
    gravador = mime ? new MediaRecorder(gravacaoStream, { mimeType: mime })
      : new MediaRecorder(gravacaoStream);
  } catch {
    fecharMicrofone();
    alert('Não foi possível começar a gravação neste aparelho.');
    return;
  }
  gravacaoPartes = [];
  gravacaoCancelada = false;
  gravador.ondataavailable = ev => { if (ev.data?.size) gravacaoPartes.push(ev.data); };
  gravador.onstop = () => {
    const tipo = mimeBaseAudio(gravador.mimeType || mime) || 'audio/webm';
    gravador = null;
    fecharMicrofone();
    if (gravacaoCancelada) { esconderBarraAudio(); return; }
    const blob = new Blob(gravacaoPartes, { type: tipo });
    gravacaoPartes = [];
    const arquivo = new File([blob], nomeArquivoAudio(tipo), { type: tipo });
    const v = validarAnexo(arquivo);
    if (!v.ok) { alert(v.erro); esconderBarraAudio(); return; }
    audioGravado = arquivo;
    audioPreviewUrl = URL.createObjectURL(blob);
    $('audioEstado').hidden = true;
    $('audioParar').hidden = true;
    const preview = $('audioPreview');
    preview.src = audioPreviewUrl;
    preview.hidden = false;
    $('audioEnviar').hidden = false;
  };
  audioSegundos = 0;
  $('audioTempo').textContent = formatarDuracao(0);
  $('audioBar').hidden = false;
  gravador.start();
  audioTimer = setInterval(() => {
    audioSegundos += 1;
    $('audioTempo').textContent = formatarDuracao(audioSegundos);
    if (audioSegundos >= AUDIO_MAX_SEGUNDOS) pararGravacao();
  }, 1000);
}

function pararGravacao() {
  if (gravador && gravador.state !== 'inactive') gravador.stop();
}

$('audioBtn').addEventListener('click', comecarGravacao);
$('audioParar').addEventListener('click', pararGravacao);
$('audioCancelar').addEventListener('click', () => {
  if (gravador) { gravacaoCancelada = true; pararGravacao(); }
  else esconderBarraAudio();
});
$('audioEnviar').addEventListener('click', async () => {
  if (!audioGravado || enviando) return;
  const arquivo = audioGravado;
  const textoDigitado = $('texto').value.trim();
  const v = textoDigitado ? validarMensagem(textoDigitado) : { ok: true, texto: '' };
  if (!v.ok) { alert(v.erro); return; }
  $('audioEnviar').disabled = true;
  $('audioCancelar').disabled = true;
  enviando = true;
  let ok = false;
  try {
    ok = await enviarMensagem(v.texto, arquivo);
  } finally {
    enviando = false;
    $('audioEnviar').disabled = false;
    $('audioCancelar').disabled = false;
  }
  // Se falhar, o áudio gravado continua no player para enviar de novo.
  if (ok) { enviarDigitando(false); $('texto').value = ''; cancelarRespostaEdicao(); esconderBarraAudio(); }
});

$('sairBtn').addEventListener('click', async () => {
  if (ligacao) await encerrarLigacao(true);
  enviarDigitando(false);
  for (const c of canaisLigacao.values()) if (supabase) await supabase.removeChannel(c).catch(() => null);
  canaisLigacao.clear();
  if (canalDigitando && supabase) await supabase.removeChannel(canalDigitando);
  if (canal) await supabase.removeChannel(canal);
  if (supabase) await supabase.auth.signOut();
  location.reload();
});

// A sessão é restaurada no FIM do arquivo (iniciarSessao), depois de TODOS
// os handlers registrados. Antes o await ficava aqui no meio: se a sessão/
// leitura demorasse, Avisos/Minha foto/Painel ficavam sem clique.


// --- Melhorias 28/12: aviso, painel, responder/reagir, fixar, foto, editar/apagar ---
function atualizarBotaoAviso() {
  const btn = $('avisoBtn');
  if (!btn) return;
  btn.textContent = avisoLigado ? '🔔 Avisos ligados' : '🔕 Avisos desligados';
  btn.setAttribute('aria-pressed', String(avisoLigado));
}

function tocarAviso() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t = audioCtx.currentTime;
    [880, 660].forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.value = freq; osc.type = 'sine';
      gain.gain.setValueAtTime(0.12, t + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.16 + 0.15);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t + i * 0.16); osc.stop(t + i * 0.16 + 0.16);
    });
  } catch { /* sem som neste navegador: notificação/badge seguem */ }
}

function avisarNovaMensagem(m) {
  const mencionado = fuiMencionado(m, eu);
  if (!deveAvisarComMencao(m, eu.id, conversaAtual, document.hidden, avisoLigado, mencionado)) return;
  tocarAviso();
  if ('Notification' in window && Notification.permission === 'granted') {
    const nome = perfis.get(m.autor_id)?.nome || 'Equipe';
    const n = new Notification((mencionado ? '📣 Mencionou você · ' : '') + tituloAviso(m, nome),
      { body: corpoAviso(m), tag: `chat-${m.id}` });
    n.onclick = () => { window.focus(); n.close(); };
  }
}

$('avisoBtn').addEventListener('click', async () => {
  avisoLigado = !avisoLigado;
  localStorage.setItem('chat-avisos', avisoLigado ? '1' : '0');
  atualizarBotaoAviso();
  if (avisoLigado) {
    tocarAviso();
    if ('Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => null);
    }
  }
});


// --- Web Push: notificação com o app fechado ---
// Cada aparelho se inscreve (PushManager) e a inscrição fica em
// chat_push_inscricoes (RLS: só o dono). Quem dispara é a Edge Function
// chat-push via webhook do banco; a chave privada VAPID nunca vem p/ cá.
let pushInscrito = false;
function pushSuportado() {
  return 'serviceWorker' in navigator && 'PushManager' in window
    && 'Notification' in window && location.protocol === 'https:';
}
function atualizarBotaoPush() {
  const btn = $('pushBtn');
  if (!btn) return;
  if (demo || !pushSuportado()) {
    btn.textContent = '📲 Notificação neste aparelho: não suportada aqui';
    btn.disabled = true;
    return;
  }
  btn.disabled = false;
  btn.textContent = pushInscrito
    ? '🔔 Notificações ligadas neste aparelho (toque p/ desligar)'
    : '📲 Ativar notificações neste aparelho';
  btn.setAttribute('aria-pressed', String(pushInscrito));
}
async function registrarInscricaoPush(sub) {
  const json = sub?.toJSON ? sub.toJSON() : sub;
  if (!inscricaoPushValida(json)) throw new Error('inscrição inválida');
  const { error } = await supabase.rpc('chat_push_registrar', {
    p_endpoint: json.endpoint, p_p256dh: json.keys.p256dh,
    p_auth: json.keys.auth, p_user_agent: navigator.userAgent.slice(0, 300),
  });
  if (error) throw error;
}
// Se já tinha permissão, renova a inscrição sozinho ao entrar (endpoint
// pode trocar; PC compartilhado passa p/ quem entrou por último).
async function sincronizarPush() {
  if (demo || !supabase || !eu || !pushSuportado()) { atualizarBotaoPush(); return; }
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub && Notification.permission === 'granted') {
      const chave = chaveVapidBytes(VAPID_PUBLIC_KEY);
      if (chave) sub = await reg.pushManager.subscribe(
        { userVisibleOnly: true, applicationServerKey: chave });
    }
    if (sub) { await registrarInscricaoPush(sub); pushInscrito = true; }
    else pushInscrito = false;
  } catch { pushInscrito = false; }
  atualizarBotaoPush();
}
$('pushBtn').addEventListener('click', async () => {
  if (demo || !supabase || !eu) return;
  if (!pushSuportado()) {
    alert('Este navegador não suporta notificação com o app fechado. '
      + 'No iPhone, instale o chat na Tela de Início primeiro.');
    return;
  }
  const btn = $('pushBtn');
  btn.disabled = true;
  try {
    const reg = await navigator.serviceWorker.ready;
    const atual = await reg.pushManager.getSubscription();
    if (pushInscrito && atual) {
      await supabase.from('chat_push_inscricoes').delete()
        .eq('endpoint', atual.endpoint);
      await atual.unsubscribe();
      pushInscrito = false;
      atualizarBotaoPush();
      return;
    }
    const permissao = await Notification.requestPermission();
    if (permissao !== 'granted') {
      alert('Notificação não permitida neste aparelho. Libere nas '
        + 'configurações do navegador/celular e tente de novo.');
      atualizarBotaoPush();
      return;
    }
    const chave = chaveVapidBytes(VAPID_PUBLIC_KEY);
    if (!chave) throw new Error('chave pública VAPID ausente');
    const sub = atual || await reg.pushManager.subscribe(
      { userVisibleOnly: true, applicationServerKey: chave });
    await registrarInscricaoPush(sub);
    pushInscrito = true;
    avisoLigado = true;
    localStorage.setItem('chat-avisos', '1');
    atualizarBotaoPush(); atualizarBotaoAviso();
    alert('Pronto! Este aparelho vai receber notificação mesmo com o chat fechado.');
  } catch (e) {
    console.error(e);
    alert('Não deu para ativar aqui. Confira se o SQL novo já rodou no '
      + 'Supabase e tente de novo.');
    atualizarBotaoPush();
  } finally { btn.disabled = false; atualizarBotaoPush(); }
});
// Toque na notificação com o chat já aberto: o SW manda a conversa.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', ev => {
    if (ev.data?.tipo !== 'abrir-conversa' || !eu) return;
    const conversa = conversaDoPush(ev.data.conversa);
    if (!conversa) return;
    if (conversa.tipo === 'sala') trocarSala(conversa.id);
    else if (perfis.has(conversa.id)) trocarPrivado(conversa.id);
  });
}

function mostrarRespostaBar(texto) {
  $('respostaInfo').textContent = texto;
  $('respostaBar').hidden = false;
  $('texto').focus();
}

function cancelarRespostaEdicao() {
  if (editando) $('texto').value = '';
  respondendoA = null; editando = null;
  $('respostaBar').hidden = true;
  $('enviarBtn').textContent = 'Enviar ➤';
}

function responderA(m) {
  editando = null;
  respondendoA = m;
  const nome = perfis.get(m.autor_id)?.nome || m.autor_nome || 'Equipe';
  mostrarRespostaBar(`↩ Respondendo a ${nome}: ${textoCitacao(m)}`);
}

function editarMensagem(m) {
  respondendoA = null;
  editando = m;
  $('texto').value = m.texto || '';
  $('enviarBtn').textContent = 'Salvar ✏️';
  mostrarRespostaBar('✏️ Editando sua mensagem (anexo/áudio continua o mesmo)');
}

$('respostaCancelar').addEventListener('click', cancelarRespostaEdicao);

async function salvarEdicao(texto) {
  if (!texto && !editando.anexo_nome) {
    alert('Mensagem vazia. Para tirar, use 🗑 Apagar.');
    return;
  }
  const alvo = editando;
  const campos = { texto: texto || null, editado_em: new Date().toISOString() };
  if (!demo) {
    const { error } = await supabase.from('chat_mensagens')
      .update(campos).eq('id', alvo.id);
    if (error) { alert('Não foi possível editar. Rode o SQL atualizado e tente de novo.'); return; }
  }
  Object.assign(alvo, campos);
  cancelarRespostaEdicao();
  desenharMensagens(true);
}

async function apagarMensagem(m) {
  if (!confirm('Apagar esta mensagem para todo mundo?')) return;
  const caminho = m.anexo_path;
  const campos = { apagado_em: new Date().toISOString(), texto: null,
    anexo_path: null, anexo_nome: null, anexo_tipo: null, anexo_tamanho: null,
    fixado: false, fixado_por: null, fixado_em: null };
  if (!demo) {
    const { error } = await supabase.from('chat_mensagens')
      .update(campos).eq('id', m.id);
    if (error) { alert('Não foi possível apagar. Rode o SQL atualizado e tente de novo.'); return; }
    if (caminho) await supabase.storage.from('chat-anexos').remove([caminho]);
  }
  Object.assign(m, campos);
  if (respondendoA?.id === m.id || editando?.id === m.id) cancelarRespostaEdicao();
  desenharMensagens(true);
}

async function alternarReacao(m, emoji = REACAO_EMOJI) {
  const r = resumoReacaoEmoji(reacoes, m.id, eu.id, emoji);
  if (!demo) {
    const q = r.euReagi
      ? supabase.from('chat_reacoes').delete()
          .eq('mensagem_id', m.id).eq('usuario_id', eu.id).eq('emoji', emoji)
      : supabase.from('chat_reacoes')
          .insert({ mensagem_id: m.id, usuario_id: eu.id, emoji });
    const { error } = await q;
    if (error) { alert('Não foi possível reagir. Rode o SQL atualizado e tente de novo.'); return; }
  }
  reacoes = r.euReagi
    ? reacoes.filter(x => !(x.mensagem_id === m.id && x.usuario_id === eu.id && x.emoji === emoji))
    : [...reacoes, { mensagem_id: m.id, usuario_id: eu.id, emoji }];
  desenharMensagens(true);
}

async function alternarFixado(m) {
  const campos = m.fixado
    ? { fixado: false, fixado_por: null, fixado_em: null }
    : { fixado: true, fixado_por: eu.id, fixado_em: new Date().toISOString() };
  if (!demo) {
    const { error } = await supabase.from('chat_mensagens')
      .update(campos).eq('id', m.id);
    if (error) { alert('Não foi possível fixar. Rode o SQL atualizado e tente de novo.'); return; }
  }
  Object.assign(m, campos);
  desenharMensagens(true);
}

async function trocarFoto(arquivo) {
  const v = validarFotoPerfil(arquivo);
  if (!v.ok) { alert(v.erro); return; }
  if (demo) {
    fotoUrls.set(eu.id, URL.createObjectURL(arquivo));
    desenharMeFoto(); desenharMensagens(true); desenharEquipe();
    return;
  }
  const fotoFinal = await comprimirImagem(arquivo, 512);
  const caminho = caminhoAnexo(eu.id, crypto.randomUUID(),
    `foto-perfil.${fotoFinal.name.split('.').pop()}`);
  const { error: erroUpload } = await supabase.storage.from('chat-anexos')
    .upload(caminho, fotoFinal, { contentType: fotoFinal.type, upsert: false });
  if (erroUpload) { alert('Não foi possível enviar a foto. Tente de novo.'); return; }
  const antiga = eu.foto_path;
  const { error } = await supabase.from('chat_perfis')
    .update({ foto_path: caminho }).eq('id', eu.id);
  if (error) {
    await supabase.storage.from('chat-anexos').remove([caminho]);
    alert('Não foi possível salvar a foto. Rode o SQL atualizado e tente de novo.');
    return;
  }
  eu.foto_path = caminho;
  const meu = perfis.get(eu.id); if (meu) meu.foto_path = caminho;
  if (antiga) await supabase.storage.from('chat-anexos').remove([antiga]);
  await carregarFotos();
  desenharMeFoto(); desenharMensagens(true); atualizarNaoLidas();
}

$('fotoBtn').addEventListener('click', () => $('fotoInput').click());
$('meAvatar').addEventListener('click', () => $('fotoInput').click());
$('fotoInput').addEventListener('change', () => {
  const arquivo = $('fotoInput').files?.[0];
  $('fotoInput').value = '';
  if (arquivo) trocarFoto(arquivo);
});

function desenharPainel() {
  const lista = $('painelLista');
  lista.replaceChildren();
  const cfg = document.createElement('div'); cfg.className = 'painel-item';
  const cfgTexto = document.createElement('div'); cfgTexto.className = 'quem';
  const cfgTitulo = document.createElement('strong');
  cfgTitulo.textContent = '🔒 Avisos só responsável/ADM postam';
  const cfgSub = document.createElement('small');
  cfgSub.textContent = salasConfig.avisos?.somente_adm
    ? 'Ligado: equipe só lê e confirma “Li e entendi”.'
    : 'Desligado: toda a equipe posta em Avisos.';
  cfgTexto.append(cfgTitulo, cfgSub);
  const cfgBtn = document.createElement('button'); cfgBtn.type = 'button';
  cfgBtn.className = salasConfig.avisos?.somente_adm ? 'secondary' : 'primary';
  cfgBtn.textContent = salasConfig.avisos?.somente_adm ? 'Desligar' : 'Ligar';
  cfgBtn.onclick = async () => {
    const novoValor = !salasConfig.avisos?.somente_adm;
    if (!demo) {
      const { error } = await supabase.from('chat_salas')
        .update({ somente_adm: novoValor }).eq('id', 'avisos');
      if (error) { $('painelErro').textContent = 'Não foi possível salvar. Rode o SQL atualizado.'; return; }
    }
    salasConfig.avisos = { ...(salasConfig.avisos || {}), somente_adm: novoValor };
    desenharPainel(); atualizarCabecalho();
  };
  cfg.append(cfgTexto, cfgBtn);
  lista.append(cfg);
  const pessoas = ordenarPerfisPainel(
    [...perfis.entries()].map(([id, p]) => ({ id, ...p })));
  for (const pessoa of pessoas) {
    const item = document.createElement('div'); item.className = 'painel-item';
    const quem = document.createElement('div'); quem.className = 'quem';
    const nome = document.createElement('strong'); nome.textContent = pessoa.nome;
    const sub = document.createElement('small');
    sub.textContent = pessoa.id === eu.id ? 'Você (responsável)' : rotuloPapel(pessoa.papel);
    quem.append(nome, sub);
    const estado = document.createElement('span');
    estado.className = `estado ${pessoa.ativo ? 'ativo' : 'pendente'}`;
    estado.textContent = pessoa.ativo ? 'Ativo' : 'Aguardando liberação';
    const setor = document.createElement('select');
    setor.setAttribute('aria-label', `Setor de ${pessoa.nome}`);
    for (const papel of PAPEIS) {
      const opt = document.createElement('option');
      opt.value = papel.id; opt.textContent = papel.rotulo;
      opt.selected = papel.id === pessoa.papel;
      setor.append(opt);
    }
    setor.disabled = pessoa.id === eu.id;
    setor.onchange = () => atualizarPerfilPainel(pessoa.id, { papel: setor.value });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = pessoa.ativo ? 'secondary' : 'primary';
    btn.textContent = pessoa.ativo ? 'Desativar' : 'Liberar';
    btn.disabled = pessoa.id === eu.id;
    btn.onclick = () => {
      if (pessoa.ativo && !confirm(`Desativar ${pessoa.nome}? A pessoa perde o acesso ao chat.`)) return;
      atualizarPerfilPainel(pessoa.id, { ativo: !pessoa.ativo });
    };
    item.append(avatarEl(pessoa.id, pessoa), quem, estado, setor, btn);
    lista.append(item);
  }
}

async function atualizarPerfilPainel(id, campos) {
  $('painelErro').textContent = '';
  if (!demo) {
    const { error } = await supabase.from('chat_perfis').update(campos).eq('id', id);
    if (error) {
      $('painelErro').textContent = 'Não foi possível salvar. Rode o SQL atualizado no Supabase e tente de novo.';
      desenharPainel();
      return;
    }
  }
  const pessoa = perfis.get(id);
  if (pessoa) Object.assign(pessoa, campos);
  desenharPainel(); atualizarNaoLidas();
}

$('painelBtn').addEventListener('click', () => {
  $('painelErro').textContent = '';
  desenharPainel();
  $('painelView').hidden = false;
});
$('painelFechar').addEventListener('click', () => { $('painelView').hidden = true; });
$('painelView').addEventListener('click', ev => {
  if (ev.target === $('painelView')) $('painelView').hidden = true;
});

// --- Operação: status, enquete, Li e entendi, encaminhar, pendências ---
async function mudarStatus(m, status) {
  if (!demo) {
    const { error } = await supabase.from('chat_mensagens')
      .update({ status_operacional: status }).eq('id', m.id);
    if (error) { alert('Não foi possível mudar o status. Rode o SQL atualizado e tente de novo.'); return; }
  }
  Object.assign(m, { status_operacional: status, status_por: eu.id,
    status_em: new Date().toISOString() });
  desenharMensagens(true); atualizarBotaoPendencias();
}
async function votarEnquete(m, opcao) {
  const atual = resumoEnquete(votosEnquete, m.id, m.enquete_opcoes.length, eu.id).meuVoto;
  if (!demo) {
    const q = atual === opcao
      ? supabase.from('chat_enquete_votos').delete()
          .eq('mensagem_id', m.id).eq('usuario_id', eu.id)
      : supabase.from('chat_enquete_votos').upsert(
          { mensagem_id: m.id, usuario_id: eu.id, opcao },
          { onConflict: 'mensagem_id,usuario_id' });
    const { error } = await q;
    if (error) { alert('Não foi possível votar. Rode o SQL atualizado e tente de novo.'); return; }
  }
  votosEnquete = votosEnquete.filter(v => !(v.mensagem_id === m.id && v.usuario_id === eu.id));
  if (atual !== opcao) votosEnquete.push({ mensagem_id: m.id, usuario_id: eu.id, opcao });
  desenharMensagens(true);
}
async function alternarConfirmacao(m) {
  const conf = confirmacaoResumo(confirmacoes, m.id, eu.id);
  if (!demo) {
    const q = conf.euConfirmei
      ? supabase.from('chat_confirmacoes').delete()
          .eq('mensagem_id', m.id).eq('usuario_id', eu.id)
      : supabase.from('chat_confirmacoes')
          .insert({ mensagem_id: m.id, usuario_id: eu.id });
    const { error } = await q;
    if (error) { alert('Não foi possível confirmar. Rode o SQL atualizado e tente de novo.'); return; }
  }
  confirmacoes = conf.euConfirmei
    ? confirmacoes.filter(c => !(c.mensagem_id === m.id && c.usuario_id === eu.id))
    : [...confirmacoes, { mensagem_id: m.id, usuario_id: eu.id }];
  desenharMensagens(true);
}
function abrirEncaminhar(m) {
  encaminhando = m;
  $('encaminharInfo').textContent = `“${textoCitacao(m)}” — escolha o destino. `
    + (m.sala_id ? '' : '⚠️ Veio de conversa privada: ao encaminhar, o destino passa a ver o conteúdo.');
  const lista = $('encaminharLista'); lista.replaceChildren();
  const destinoBtn = (rotulo, conversa) => {
    const b = document.createElement('button'); b.type = 'button';
    b.className = 'pendencia-item'; b.textContent = rotulo;
    b.onclick = () => encaminharPara(conversa);
    lista.append(b);
  };
  for (const sala of SALAS) {
    if (!podePostarNaSala(sala.id, eu.papel, salasConfig)) continue;
    destinoBtn(`# ${sala.nome}`, { tipo: 'sala', id: sala.id });
  }
  for (const [id, pessoa] of [...perfis.entries()]
      .filter(([id, p]) => id !== eu.id && p.ativo !== false)
      .sort((a, b) => a[1].nome.localeCompare(b[1].nome, 'pt-BR'))) {
    destinoBtn(`🔒 ${pessoa.nome} · ${rotuloPapel(pessoa.papel)}`, { tipo: 'privado', id });
  }
  $('encaminharView').hidden = false;
}
async function encaminharPara(conversa) {
  const m = encaminhando; if (!m) return;
  if (!m.sala_id && !confirm('Esta mensagem veio de conversa privada. Encaminhar mesmo assim? O destino vai ver o conteúdo.')) return;
  const destino = destinoMensagem(conversa, eu.id);
  if (!destino) return;
  const extra = { destino, responde_a: null, encaminhada_de: m.id,
    enquete_opcoes: m.enquete_opcoes || null };
  if (m.anexo_path) {
    // Mesmo arquivo no bucket (sem baixar/reenviar). O RLS de leitura passa
    // a valer pela nova mensagem; se a original for apagada, o anexo some.
    extra.anexo_existente = { anexo_path: m.anexo_path, anexo_nome: m.anexo_nome,
      anexo_tipo: m.anexo_tipo, anexo_tamanho: m.anexo_tamanho };
  }
  const ok = await enviarMensagem(m.texto || '', null, extra);
  if (ok) { $('encaminharView').hidden = true; encaminhando = null; alert('Encaminhada ✅'); }
}
$('encaminharFechar')?.addEventListener('click', () => { $('encaminharView').hidden = true; });
$('encaminharView')?.addEventListener('click', ev => {
  if (ev.target === $('encaminharView')) $('encaminharView').hidden = true;
});
$('enqueteBtn')?.addEventListener('click', async () => {
  const pergunta = prompt('📊 Pergunta da enquete (ex.: Ordem de entrega da tarde?)');
  if (!pergunta) return;
  const bruto = prompt('Opções separadas por vírgula (2 a 6). Ex.: Rota A, Rota B, Esperar motorista');
  if (!bruto) return;
  const v = validarEnquete(pergunta, bruto.split(','));
  if (!v.ok) { alert(v.erro); return; }
  const ok = await enviarMensagem(`📊 ${v.pergunta}`, null, { enquete_opcoes: v.opcoes });
  if (ok) cancelarRespostaEdicao();
});
async function abrirPendencias() {
  let lista = pendenciasDoDia(mensagens);
  if (!demo && supabase) {
    const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
    const { data, error } = await supabase.from('chat_mensagens').select('*')
      .not('sala_id', 'is', null)
      .in('status_operacional', ['pendente', 'andamento'])
      .gte('criado_em', inicio.toISOString())
      .order('criado_em', { ascending: true }).limit(200);
    if (!error && data) {
      mensagens = mesclarMensagens(mensagens, data);
      lista = pendenciasDoDia(mensagens);
    }
  }
  const box = $('pendenciasLista'); box.replaceChildren();
  if (!lista.length) {
    const p = document.createElement('p');
    p.textContent = 'Nenhuma pendência de hoje 🎉 Marque um recado com “🟠 Marcar pendente”.';
    box.append(p);
  }
  for (const m of lista) {
    const sala = SALAS.find(s => s.id === m.sala_id);
    const b = document.createElement('button'); b.type = 'button';
    b.className = 'pendencia-item';
    const titulo = document.createElement('strong');
    titulo.textContent = `${STATUS_OPERACIONAL[m.status_operacional].icone} # ${sala?.nome || m.sala_id} · ${perfis.get(m.autor_id)?.nome || 'Equipe'} ${horaCurta(m.criado_em)}`;
    const sub = document.createElement('small');
    sub.textContent = textoCitacao(m)
      + (m.status_por ? ` — ${STATUS_OPERACIONAL[m.status_operacional].rotulo} por ${perfis.get(m.status_por)?.nome || 'Equipe'} ${horaCurta(m.status_em)}` : '');
    b.append(titulo, sub);
    b.onclick = async () => { $('pendenciasView').hidden = true; await trocarSala(m.sala_id); };
    box.append(b);
  }
  atualizarBotaoPendencias();
  $('pendenciasView').hidden = false;
}
$('pendenciasBtn')?.addEventListener('click', abrirPendencias);
$('pendenciasFechar')?.addEventListener('click', () => { $('pendenciasView').hidden = true; });
$('pendenciasView')?.addEventListener('click', ev => {
  if (ev.target === $('pendenciasView')) $('pendenciasView').hidden = true;
});

// Sugestões @menção e /atalho enquanto digita.
function fecharSugestoes() { const el = $('sugestoes'); if (el) el.hidden = true; }
function mostrarSugestoes(itens) {
  const box = $('sugestoes'); if (!box) return;
  box.replaceChildren();
  if (!itens.length) { box.hidden = true; return; }
  for (const item of itens.slice(0, 8)) {
    const b = document.createElement('button'); b.type = 'button';
    b.className = 'sugestao';
    b.append(document.createTextNode(item.rotulo));
    if (item.detalhe) {
      const sm = document.createElement('small'); sm.textContent = item.detalhe; b.append(sm);
    }
    b.onmousedown = ev => { ev.preventDefault(); item.aplicar(); fecharSugestoes(); $('texto').focus(); };
    box.append(b);
  }
  box.hidden = false;
}
function atualizarSugestoes() {
  const input = $('texto'); const valor = input.value;
  const antesCursor = valor.slice(0, input.selectionStart ?? valor.length);
  const mencao = antesCursor.match(/(?:^|\s)@([a-z0-9.]*)$/i);
  if (mencao) {
    const prefixo = slugNome(mencao[1]);
    const pessoas = [...perfis.entries()]
      .filter(([id, p]) => id !== eu?.id && p.ativo !== false)
      .map(([, p]) => ({ slug: slugNome(p.nome), rotulo: `@${slugNome(p.nome)}`,
        detalhe: `${p.nome} · ${rotuloPapel(p.papel)}` }));
    const setores = ['vendedor','caixa','adm','suporte','responsavel','entregas']
      .map(s => ({ slug: s, rotulo: `@${s}`, detalhe: 'Setor inteiro' }));
    mostrarSugestoes([...setores, ...pessoas]
      .filter(x => !prefixo || x.slug.startsWith(prefixo))
      .map(x => ({ ...x, aplicar: () => {
        input.value = valor.slice(0, antesCursor.length - mencao[0].length)
          + (mencao[0].startsWith(' ') ? ' ' : '') + x.rotulo + ' '
          + valor.slice(antesCursor.length);
      } })));
    return;
  }
  const atalho = antesCursor.match(/^\/([a-z]*)$/i);
  if (atalho) {
    mostrarSugestoes(filtrarRespostasRapidas(atalho[1]).map(r => ({
      rotulo: `/${r.comando}`, detalhe: r.rotulo,
      aplicar: () => {
        let texto = r.texto;
        if (!texto) {
          texto = localStorage.getItem(`chat-atalho-${r.comando}`) || '';
          if (!texto) {
            texto = prompt(`Texto real de /${r.comando} (fica guardado só neste aparelho):`) || '';
            if (texto) localStorage.setItem(`chat-atalho-${r.comando}`, texto);
          }
        }
        if (texto) input.value = texto;
      },
    })));
    return;
  }
  fecharSugestoes();
}
$('texto')?.addEventListener('input', atualizarSugestoes);
$('texto')?.addEventListener('blur', () => setTimeout(fecharSugestoes, 150));

// --- Digitando (efêmero, sem gravar) ---
// Canal PRIVADO por conversa: sala só equipe ativa, privado só o par
// (policy chat_digitando_* no SQL). Sem o SQL novo o canal não entra e o
// chat segue normal, só sem o aviso de digitando.
function desenharDigitando() {
  const bar = $('digitandoBar');
  if (!bar) return;
  const texto = textoDigitando([...digitandoPor.values()]);
  bar.textContent = texto;
  bar.hidden = !texto;
}

function limparDigitando() {
  digitandoPor.clear();
  for (const t of digitandoTimers.values()) clearTimeout(t);
  digitandoTimers.clear();
  desenharDigitando();
}

function receberDigitando(payload) {
  if (!payloadDigitandoValido(payload, eu.id, conversaAtual)) return;
  const id = payload.autor_id;
  clearTimeout(digitandoTimers.get(id));
  if (!payload.digitando) {
    digitandoPor.delete(id);
    digitandoTimers.delete(id);
  } else {
    digitandoPor.set(id, payload.nome || perfis.get(id)?.nome || 'Alguém');
    digitandoTimers.set(id, setTimeout(() => {
      digitandoPor.delete(id);
      digitandoTimers.delete(id);
      desenharDigitando();
    }, 3500));
  }
  desenharDigitando();
}

async function assinarDigitando() {
  if (!supabase || !eu || demo) return;
  const topico = topicoDigitando(conversaAtual, eu.id);
  if (!topico) return;
  const anterior = canalDigitando;
  canalDigitando = null;
  if (anterior) await supabase.removeChannel(anterior).catch(() => null);
  const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
  if (data?.session?.access_token) {
    await supabase.realtime.setAuth(data.session.access_token).catch(() => null);
  }
  // Conversa pode ter trocado enquanto esperava: não assina canal velho.
  if (topicoDigitando(conversaAtual, eu.id) !== topico) return;
  canalDigitando = supabase.channel(topico,
    { config: { private: true, broadcast: { self: false } } })
    .on('broadcast', { event: 'digitando' }, ({ payload }) => receberDigitando(payload))
    .subscribe();
}

function enviarDigitando(digitando) {
  if (!canalDigitando || !eu) { euDigitando = false; return; }
  if (!digitando && !euDigitando) return;
  euDigitando = digitando;
  canalDigitando.send({ type: 'broadcast', event: 'digitando', payload: {
    autor_id: eu.id, nome: eu.nome, digitando,
    sala: conversaAtual.tipo === 'sala' ? conversaAtual.id : null,
    para: conversaAtual.tipo === 'privado' ? conversaAtual.id : null,
  } }).catch(() => null);
}

$('texto').addEventListener('input', () => {
  if (!eu || demo) return;
  if (!$('texto').value.trim()) { enviarDigitando(false); return; }
  const agora = Date.now();
  if (agora - ultimoDigitandoEnviado < 2000) return;
  ultimoDigitandoEnviado = agora;
  enviarDigitando(true);
});
$('texto').addEventListener('blur', () => enviarDigitando(false));

// --- Ligação só de áudio 1 a 1 (WebRTC, sem vídeo) ---
// Sinalização efêmera no canal privado DO PAR (chat-ligacao-<a>-<b>): assino
// um canal com cada pessoa ativa, então a ligação toca mesmo fora da conversa
// aberta. O áudio vai direto entre navegadores; STUN público, sem TURN pago:
// rede muito fechada pode não completar (avisado na tela da ligação).
async function assinarLigacoes() {
  if (!supabase || !eu || demo) return;
  const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
  if (data?.session?.access_token) {
    await supabase.realtime.setAuth(data.session.access_token).catch(() => null);
  }
  const ativos = new Set([...perfis.entries()]
    .filter(([id, pessoa]) => id !== eu.id && pessoa.ativo !== false).map(([id]) => id));
  for (const [id, canalPar] of canaisLigacao) {
    if (!ativos.has(id)) {
      canaisLigacao.delete(id);
      await supabase.removeChannel(canalPar).catch(() => null);
    }
  }
  for (const id of ativos) {
    if (canaisLigacao.has(id)) continue;
    const topico = topicoLigacao(eu.id, id);
    if (!topico) continue;
    const canalPar = supabase.channel(topico,
      { config: { private: true, broadcast: { self: false } } })
      .on('broadcast', { event: 'ligacao' }, ({ payload }) => receberSinalLigacao(id, payload))
      .subscribe();
    canaisLigacao.set(id, canalPar);
  }
}

function enviarSinalLigacao(peerId, payload) {
  const canalPar = canaisLigacao.get(peerId);
  if (!canalPar) return Promise.resolve(false);
  return canalPar.send({ type: 'broadcast', event: 'ligacao',
    payload: { de: eu.id, para: peerId, ...payload } })
    .then(r => r === 'ok').catch(() => false);
}

function desenharLigacao() {
  const view = $('ligacaoView');
  if (!ligacao) { view.hidden = true; return; }
  const pessoa = perfis.get(ligacao.peerId);
  const nome = pessoa?.nome || 'Equipe';
  view.hidden = false;
  $('ligacaoNome').textContent = nome;
  $('ligacaoEstado').textContent = rotuloEstadoLigacao(ligacao.estado, nome)
    + (pessoa ? ` · ${rotuloPapel(pessoa.papel)}` : '');
  const avatar = $('ligacaoAvatar');
  avatar.replaceChildren();
  const url = fotoUrls.get(ligacao.peerId);
  if (url) {
    const img = document.createElement('img');
    img.src = url; img.alt = `Foto de ${nome}`;
    avatar.append(img);
  } else avatar.textContent = nome.slice(0, 1).toUpperCase();
  $('ligacaoAtender').hidden = ligacao.estado !== 'tocando';
  $('ligacaoMudo').hidden = !['conectando', 'em-chamada'].includes(ligacao.estado);
  $('ligacaoMudo').setAttribute('aria-pressed', String(Boolean(ligacao.mudo)));
  $('ligacaoMudo').textContent = ligacao.mudo ? '🔊 Tirar mudo' : '🔇 Mudo';
  $('ligacaoEncerrar').textContent = ligacao.estado === 'tocando' ? '📴 Recusar' : '📴 Encerrar';
  $('ligacaoTempo').hidden = ligacao.estado !== 'em-chamada';
  $('ligarBtn').disabled = true;
}

function tocarCampainha() {
  pararCampainha();
  const tocar = () => { tocarAviso(); };
  tocar();
  toqueTimer = setInterval(tocar, 2200);
}
function pararCampainha() {
  if (toqueTimer) clearInterval(toqueTimer);
  toqueTimer = null;
}

function limparLigacao() {
  pararCampainha();
  if (!ligacao) { $('ligacaoView').hidden = true; return; }
  clearTimeout(ligacao.timeout);
  clearInterval(ligacao.timer);
  ligacao.stream?.getTracks().forEach(t => t.stop());
  try { ligacao.pc?.close(); } catch { /* já fechada */ }
  const audio = $('ligacaoAudio');
  audio.pause(); audio.srcObject = null;
  ligacao = null;
  $('ligacaoView').hidden = true;
  $('ligarBtn').disabled = false;
}

async function encerrarLigacao(avisar = true, motivo = 'encerrada') {
  if (!ligacao) return;
  const { peerId, id, estado } = ligacao;
  if (avisar) {
    await enviarSinalLigacao(peerId,
      { tipo: estado === 'tocando' ? 'recusada' : motivo, ligacao_id: id });
  }
  limparLigacao();
}

function criarPeerLigacao() {
  const pc = new RTCPeerConnection({ iceServers: LIGACAO_ICE_SERVERS });
  pc.onicecandidate = ev => {
    if (ev.candidate && ligacao) {
      enviarSinalLigacao(ligacao.peerId, { tipo: 'candidato',
        ligacao_id: ligacao.id, candidato: ev.candidate.toJSON() });
    }
  };
  pc.ontrack = ev => {
    const audio = $('ligacaoAudio');
    audio.srcObject = ev.streams[0];
    audio.play().catch(() => null);
  };
  pc.onconnectionstatechange = () => {
    if (!ligacao || ligacao.pc !== pc) return;
    if (pc.connectionState === 'connected') {
      clearTimeout(ligacao.timeout);
      ligacao.estado = 'em-chamada';
      ligacao.inicio = Date.now();
      $('ligacaoTempo').textContent = '0:00';
      clearInterval(ligacao.timer);
      ligacao.timer = setInterval(() => {
        if (ligacao) $('ligacaoTempo').textContent =
          formatarDuracao((Date.now() - ligacao.inicio) / 1000);
      }, 1000);
      desenharLigacao();
    } else if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)
      && ligacao.estado !== 'tocando') {
      const falhou = pc.connectionState === 'failed';
      encerrarLigacao(true).then(() => {
        if (falhou) alert('A ligação não completou. Rede muito fechada pode bloquear '
          + 'sem servidor TURN. Tente de novo ou mande áudio na conversa.');
      });
    }
  };
  return pc;
}

async function abrirMicrofoneLigacao() {
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
    throw new Error('Este navegador não suporta ligação. Use Chrome/Edge atualizados.');
  }
  // SÓ áudio: video nunca é pedido.
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true }, video: false });
}

async function ligarPara(peerId) {
  if (ligacao || demo || !eu) return;
  const pessoa = perfis.get(peerId);
  if (!pessoa || pessoa.ativo === false) { alert('Pessoa não está liberada no chat.'); return; }
  if (!canaisLigacao.has(peerId)) await assinarLigacoes();
  if (!canaisLigacao.has(peerId)) {
    alert('Não foi possível abrir o canal da ligação. Rode o SQL atualizado e tente de novo.');
    return;
  }
  ligacao = { id: crypto.randomUUID(), peerId, direcao: 'saindo',
    estado: 'chamando', pc: null, stream: null, mudo: false, candidatos: [] };
  desenharLigacao();
  try {
    ligacao.stream = await abrirMicrofoneLigacao();
    if (!ligacao) return; // cancelou enquanto pedia o microfone
    ligacao.pc = criarPeerLigacao();
    ligacao.stream.getTracks().forEach(t => ligacao.pc.addTrack(t, ligacao.stream));
    const oferta = await ligacao.pc.createOffer();
    await ligacao.pc.setLocalDescription(oferta);
    const ok = await enviarSinalLigacao(peerId,
      { tipo: 'oferta', ligacao_id: ligacao.id, sdp: ligacao.pc.localDescription });
    if (!ok) throw new Error('sinal');
    ligacao.timeout = setTimeout(() => {
      if (ligacao?.estado === 'chamando') {
        encerrarLigacao(true).then(() =>
          alert(`${pessoa.nome} não atendeu. A pessoa precisa estar com o chat aberto.`));
      }
    }, LIGACAO_TIMEOUT_MS);
  } catch (e) {
    limparLigacao();
    alert(e?.name === 'NotAllowedError'
      ? 'Microfone bloqueado. Permita o microfone no navegador para ligar.'
      : 'Não foi possível ligar. Rode o SQL atualizado, confira o microfone e tente de novo.');
  }
}

async function atenderLigacao() {
  if (!ligacao || ligacao.estado !== 'tocando') return;
  pararCampainha();
  ligacao.estado = 'conectando';
  desenharLigacao();
  try {
    ligacao.stream = await abrirMicrofoneLigacao();
    if (!ligacao) return;
    ligacao.pc = criarPeerLigacao();
    ligacao.stream.getTracks().forEach(t => ligacao.pc.addTrack(t, ligacao.stream));
    await ligacao.pc.setRemoteDescription(ligacao.oferta);
    for (const c of ligacao.candidatos) await ligacao.pc.addIceCandidate(c).catch(() => null);
    ligacao.candidatos = [];
    const resposta = await ligacao.pc.createAnswer();
    await ligacao.pc.setLocalDescription(resposta);
    await enviarSinalLigacao(ligacao.peerId,
      { tipo: 'resposta', ligacao_id: ligacao.id, sdp: ligacao.pc.localDescription });
  } catch (e) {
    await encerrarLigacao(true);
    alert(e?.name === 'NotAllowedError'
      ? 'Microfone bloqueado. Permita o microfone no navegador para atender.'
      : 'Não foi possível atender. Confira o microfone e tente de novo.');
  }
}

async function receberSinalLigacao(peerId, payload) {
  if (!eu || demo) return;
  if (!payloadLigacaoValido(payload, eu.id, peerId, ligacao?.id)) return;
  if (payload.tipo === 'oferta') {
    if (ligacao) { // ocupado: avisa sem derrubar a ligação atual
      enviarSinalLigacao(peerId, { tipo: 'ocupado', ligacao_id: payload.ligacao_id });
      return;
    }
    ligacao = { id: payload.ligacao_id, peerId, direcao: 'entrando',
      estado: 'tocando', pc: null, stream: null, mudo: false,
      oferta: payload.sdp, candidatos: [] };
    desenharLigacao();
    tocarCampainha();
    const nome = perfis.get(peerId)?.nome || 'Equipe';
    if ('Notification' in window && Notification.permission === 'granted') {
      const n = new Notification(`📞 ${nome} está ligando`,
        { body: 'Ligação só de áudio no Chat Interno da Loja', tag: `ligacao-${payload.ligacao_id}` });
      n.onclick = () => { window.focus(); n.close(); };
    }
    ligacao.timeout = setTimeout(() => {
      if (ligacao?.estado === 'tocando') encerrarLigacao(true);
    }, LIGACAO_TIMEOUT_MS);
    return;
  }
  if (!ligacao || ligacao.peerId !== peerId) return;
  if (payload.tipo === 'resposta' && ligacao.direcao === 'saindo') {
    pararCampainha();
    ligacao.estado = 'conectando';
    desenharLigacao();
    try {
      await ligacao.pc.setRemoteDescription(payload.sdp);
      for (const c of ligacao.candidatos) await ligacao.pc.addIceCandidate(c).catch(() => null);
      ligacao.candidatos = [];
    } catch { await encerrarLigacao(true); }
  } else if (payload.tipo === 'candidato') {
    if (ligacao.pc?.remoteDescription) {
      await ligacao.pc.addIceCandidate(payload.candidato).catch(() => null);
    } else ligacao.candidatos.push(payload.candidato);
  } else if (['recusada', 'encerrada', 'ocupado'].includes(payload.tipo)) {
    const nome = perfis.get(peerId)?.nome || 'A pessoa';
    const msg = payload.tipo === 'recusada' ? `${nome} recusou a ligação.`
      : payload.tipo === 'ocupado' ? `${nome} está em outra ligação.` : null;
    limparLigacao();
    if (msg) alert(msg);
  }
}

$('ligarBtn').addEventListener('click', () => {
  if (conversaAtual.tipo === 'privado') ligarPara(conversaAtual.id);
});
$('ligacaoAtender').addEventListener('click', atenderLigacao);
$('ligacaoEncerrar').addEventListener('click', () => encerrarLigacao(true));
$('ligacaoMudo').addEventListener('click', () => {
  if (!ligacao?.stream) return;
  ligacao.mudo = !ligacao.mudo;
  ligacao.stream.getAudioTracks().forEach(t => { t.enabled = !ligacao.mudo; });
  desenharLigacao();
});
window.addEventListener('beforeunload', () => {
  if (ligacao) enviarSinalLigacao(ligacao.peerId,
    { tipo: 'encerrada', ligacao_id: ligacao.id });
});

// --- PWA instalável ---
// Service worker guarda SÓ a casca (HTML/CSS/JS/ícones); mensagem, anexo,
// áudio e login nunca entram em cache (ver sw.js).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => { /* sem SW, chat funciona igual */ });
}
let promptInstalar = null;
window.addEventListener('beforeinstallprompt', ev => {
  ev.preventDefault();
  promptInstalar = ev;
  $('instalarBtn').hidden = false;
});
$('instalarBtn')?.addEventListener('click', async () => {
  if (!promptInstalar) return;
  promptInstalar.prompt();
  await promptInstalar.userChoice.catch(() => null);
  promptInstalar = null;
  $('instalarBtn').hidden = true;
});
window.addEventListener('appinstalled', () => { $('instalarBtn').hidden = true; });
// iPhone/Safari não tem beforeinstallprompt: mostra a instrução manual,
// só se ainda não estiver aberto como app instalado.
const ehIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
const jaInstalado = window.matchMedia?.('(display-mode: standalone)').matches
  || navigator.standalone === true;
if (ehIos && !jaInstalado) $('instalarIos').hidden = false;

// --- Início: só agora, com todos os botões já ligados ---
async function iniciarSessao() {
  if (demo) { iniciarDemo(); return; }
  if (!configurado) { $('setupAviso').hidden = false; return; }
  const { data } = await supabase.auth.getSession();
  if (data.session?.user) {
    try { await entrarComSessao(data.session.user); } catch { /* fica no login */ }
  }
}
iniciarSessao();


// --- Tarefa/lembrete/programada/arquivos: tudo no Supabase, nada local ---
function destinoAtual() {
  return conversaAtual.tipo === 'sala'
    ? { sala_id: conversaAtual.id, destinatario_id: null }
    : { sala_id: null, destinatario_id: conversaAtual.id };
}
function atualizarBotaoOrganizacao() {
  const b = $('organizacaoBtn'); if (!b || !eu) return;
  const n = agendamentosAbertos(agendamentos).filter(a => a.tipo !== 'mensagem').length;
  b.textContent = `✅ Tarefas e lembretes${n ? ` (${n})` : ''}`;
}
async function processarProgramadas() {
  if (!supabase || !eu || demo || agendamentosSemSql) return;
  await supabase.rpc('chat_enviar_programadas').catch(() => null);
  // Lembrete vencido do dono: aviso sonoro/visual 1x por abertura da tela.
  const vencidos = agendamentos.filter(a => a.tipo === 'lembrete' && a.dono_id === eu.id && agendamentoVencido(a) && !a._avisado);
  for (const a of vencidos) { a._avisado = true; tocarAviso(); }
  atualizarBotaoOrganizacao();
}
function iniciarAgendamentos() {
  atualizarBotaoOrganizacao(); processarProgramadas();
  clearInterval(agendamentoTimer);
  agendamentoTimer = setInterval(processarProgramadas, 60000);
}
function desenharOrganizacao() {
  const lista = $('organizacaoLista'); if (!lista) return;
  const dono = $('orgDono');
  if (dono && eu) {
    const atual = dono.value || eu.id;
    dono.replaceChildren(...[...perfis.entries()].filter(([,p]) => p.ativo !== false)
      .map(([id,p]) => { const o=document.createElement('option'); o.value=id; o.textContent=p.nome; return o; }));
    dono.value = [...dono.options].some(o=>o.value===atual) ? atual : eu.id;
  }
  $('organizacaoErro').textContent = agendamentosSemSql
    ? 'Falta rodar o SQL novo no Supabase para ativar tarefas/lembretes/programadas.' : '';
  const itens = agendamentosAbertos(agendamentos);
  lista.replaceChildren(...(itens.length ? itens.map(a => {
    const div=document.createElement('div'); div.className='org-item'+(agendamentoVencido(a)?' vencida':'');
    const txt=document.createElement('div');
    const sala = a.sala_id ? (SALAS.find(x=>x.id===a.sala_id)?.nome || a.sala_id) : 'Privado';
    txt.innerHTML=''; const st=document.createElement('strong');
    st.textContent=`${TIPOS_AGENDAMENTO[a.tipo]||a.tipo}: ${a.texto}`;
    const meta=document.createElement('div'); meta.className='org-meta';
    meta.textContent=`${sala} · dono ${perfis.get(a.dono_id)?.nome||'Equipe'} · ${rotuloQuando(a.quando_em)}${agendamentoVencido(a)?' · vencido':''}`;
    txt.append(st,meta); div.append(txt);
    if (a.tipo !== 'mensagem' || a.autor_id === eu.id) {
      const btn=document.createElement('button'); btn.className='secondary'; btn.type='button';
      btn.textContent = a.tipo === 'mensagem' ? 'Cancelar' : 'Feito';
      btn.onclick=async()=>{ const st2=a.tipo==='mensagem'?'cancelada':'feita';
        const {error}=await supabase.from('chat_agendamentos').update({status:st2}).eq('id',a.id);
        if(error) alert('Não foi possível atualizar.'); else {a.status=st2; desenharOrganizacao(); atualizarBotaoOrganizacao();} };
      div.append(btn);
    }
    return div;
  }) : [Object.assign(document.createElement('p'),{textContent:'Nada aberto. 🎉'})]));
}
async function criarAgendamento(tipo, texto, donoId, quandoLocal) {
  const quando = new Date(quandoLocal);
  const erro = validarAgendamento(tipo, texto, quando.toISOString());
  if (erro) throw new Error(erro);
  if (demo) throw new Error('Demo não salva.');
  const { data, error } = await supabase.from('chat_agendamentos').insert({
    tipo, texto: texto.trim(), autor_id: eu.id, dono_id: donoId || eu.id,
    quando_em: quando.toISOString(), status: tipo==='mensagem'?'aguardando':'aberta', ...destinoAtual(),
  }).select().single();
  if (error) throw new Error('Não salvou. Confira se o SQL novo já rodou no Supabase.');
  agendamentos.push(data); desenharOrganizacao(); atualizarBotaoOrganizacao();
}
$('organizacaoBtn')?.addEventListener('click', () => { desenharOrganizacao(); $('organizacaoView').hidden=false; fecharMenuMobile(); });
$('organizacaoFechar')?.addEventListener('click', () => { $('organizacaoView').hidden=true; });
$('organizacaoForm')?.addEventListener('submit', async ev => { ev.preventDefault();
  try { await criarAgendamento($('orgTipo').value, $('orgTexto').value, $('orgDono').value, $('orgQuando').value);
    $('orgTexto').value=''; } catch(e){ $('organizacaoErro').textContent=e.message; } });
$('programarBtn')?.addEventListener('click', () => { $('programarTexto').value=$('texto').value; $('programarErro').textContent=''; $('programarView').hidden=false; });
$('programarFechar')?.addEventListener('click', () => { $('programarView').hidden=true; });
$('programarForm')?.addEventListener('submit', async ev => { ev.preventDefault();
  try { await criarAgendamento('mensagem', $('programarTexto').value, eu.id, $('programarQuando').value);
    $('texto').value=''; $('programarView').hidden=true; alert('Mensagem programada. Ela envia no horário quando alguém da equipe estiver com o chat aberto.');
  } catch(e){ $('programarErro').textContent=e.message; } });
async function abrirArquivos() {
  $('arquivosView').hidden=false;
  const lista=$('arquivosLista'); lista.replaceChildren(Object.assign(document.createElement('p'),{textContent:'Carregando...'}));
  let itens = arquivosDaConversa(mensagens, conversaAtual, eu.id);
  if (supabase && !demo) {
    let q=supabase.from('chat_mensagens').select('*').not('anexo_path','is',null).is('apagado_em',null)
      .order('criado_em',{ascending:false}).limit(200);
    q = conversaAtual.tipo==='sala' ? q.eq('sala_id',conversaAtual.id)
      : q.is('sala_id',null).or(`and(autor_id.eq.${eu.id},destinatario_id.eq.${conversaAtual.id}),and(autor_id.eq.${conversaAtual.id},destinatario_id.eq.${eu.id})`);
    const {data,error}=await q; if(!error && data) itens=data;
  }
  lista.replaceChildren(...(itens.length ? itens.map(m=>{ const d=document.createElement('div'); d.className='org-item';
    const t=document.createElement('div'); const st=document.createElement('strong'); st.textContent=`${iconeAnexo(m.anexo_tipo)} ${m.anexo_nome||'Arquivo'}`;
    const meta=document.createElement('div'); meta.className='org-meta';
    meta.textContent=`${perfis.get(m.autor_id)?.nome||m.autor_nome||'Equipe'} · ${rotuloQuando(m.criado_em)} · ${formatarTamanho(m.anexo_tamanho)}`;
    t.append(st,meta); const b=document.createElement('button'); b.className='secondary'; b.type='button'; b.textContent='Abrir';
    b.onclick=()=>abrirAnexo(m,b,d); d.append(t,b); return d; })
    : [Object.assign(document.createElement('p'),{textContent:'Nenhum arquivo nesta conversa ainda.'})]));
}
$('arquivosBtn')?.addEventListener('click', abrirArquivos);
$('arquivosFechar')?.addEventListener('click', () => { $('arquivosView').hidden=true; });
