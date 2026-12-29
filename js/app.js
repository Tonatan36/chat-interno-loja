import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { SALAS, emailDoNome, validarMensagem, contarNaoLidas, horaCurta,
  validarAnexo, formatarTamanho, caminhoAnexo, validarCadastro, perfilPendente, rotuloPapel,
  escolherMimeAudio, mimeBaseAudio, nomeArquivoAudio, ehAudio, formatarDuracao,
  mensagensDaConversa, contarNaoLidasPrivadas, destinoMensagem } from './utils.js';

const $ = id => document.getElementById(id);
const demo = new URLSearchParams(location.search).has('demo');
const configurado = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
const supabase = configurado ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY) : null;

let eu = null;              // { id, nome, papel }
let conversaAtual = { tipo: 'sala', id: 'geral' }; // ou { tipo:'privado', id: pessoaId }
let mensagens = [];         // últimas mensagens de todas as salas (p/ não lidas)
let leituras = {};          // sala_id -> ISO
let leiturasPrivadas = {};  // pessoa_id -> ISO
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
const AUDIO_MAX_SEGUNDOS = 300; // 5 min: para sozinho p/ não passar de 10 MB

const DEMO_MSGS = [
  ['Carlos', 'vendedor', 'Pedido 126190 saiu para entrega, bairro Água Fria.', '15:42'],
  ['Ana', 'caixa', 'Romaneio da tarde já impresso. Falta só conferir o pedido 126192.', '15:44'],
  ['Ewerton', 'responsavel', 'Beleza! Já compartilhei o PDF da folha no WhatsApp do motorista.', '15:46'],
  ['Pedro', 'suporte', 'Cliente do pedido 126192 ligou pedindo para entregar depois das 16h.', '15:48'],
  ['Carlos', 'vendedor', 'Anotado aqui na sala Entregas também, para não perder.', '15:49'],
];

function mostrarApp() {
  $('loginView').hidden = true;
  $('pendenteView').hidden = true;
  $('appView').hidden = false;
  $('meNome').textContent = eu.nome;
  $('meSetor').textContent = rotuloPapel(eu.papel);
  $('meAvatar').textContent = eu.nome.slice(0, 1).toUpperCase();
  desenharSalas();
  desenharEquipe();
  atualizarCabecalho();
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
  } else {
    const sala = SALAS.find(s => s.id === conversaAtual.id);
    $('salaTitulo').textContent = `# Sala ${sala.nome}`;
    $('salaSub').textContent = demo ? 'MODO DEMO — dados fictícios, nada é salvo' : 'mensagens salvas na nuvem';
    $('texto').placeholder = 'Digite uma mensagem para a loja...';
  }
}

// Lista da equipe ativa (menos eu): clicar abre o privado 1 a 1.
function desenharEquipe(naoLidasPrivadas = {}) {
  const nav = $('equipe');
  if (!nav) return;
  nav.replaceChildren();
  const pessoas = [...perfis.entries()]
    .filter(([id]) => id !== eu?.id)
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
    b.append(nome);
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

function desenharMensagens() {
  const box = $('mensagens');
  box.replaceChildren();
  for (const m of mensagensDaConversa(mensagens, conversaAtual, eu.id)) {
    const div = document.createElement('article');
    div.className = 'msg' + (m.autor_id === eu.id ? ' minha' : '');
    const top = document.createElement('div'); top.className = 'top';
    const autor = document.createElement('strong');
    const perfilAutor = perfis.get(m.autor_id);
    const nomeAutor = perfilAutor?.nome || m.autor_nome || 'Equipe';
    const papelAutor = perfilAutor?.papel || m.autor_papel;
    autor.textContent = papelAutor ? `${nomeAutor} · ${rotuloPapel(papelAutor)}` : nomeAutor;
    const hora = document.createElement('time');
    hora.textContent = m.hora || horaCurta(m.criado_em);
    const p = document.createElement('p');
    p.textContent = m.texto; // textContent = sem XSS
    top.append(autor, hora);
    div.append(top);
    if (m.texto) div.append(p);
    if (m.anexo_nome) div.append(cartaoAnexo(m));
    box.append(div);
  }
  box.scrollTop = box.scrollHeight;
}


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

function atualizarNaoLidas() {
  desenharSalas(contarNaoLidas(mensagens, leituras, eu.id));
  desenharEquipe(contarNaoLidasPrivadas(mensagens, leiturasPrivadas, eu.id));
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
  conversaAtual = { tipo: 'sala', id: salaId };
  atualizarCabecalho();
  desenharMensagens();
  await marcarConversaAtualLida();
}

async function trocarPrivado(pessoaId) {
  conversaAtual = { tipo: 'privado', id: pessoaId };
  atualizarCabecalho();
  desenharMensagens();
  await marcarConversaAtualLida();
}

async function carregarTudo() {
  const [{ data: msgs, error }, { data: listaPerfis }, { data: listaLeituras },
    { data: listaLeiturasPrivadas }] = await Promise.all([
    supabase.from('chat_mensagens').select('*').order('criado_em', { ascending: false }).limit(400),
    supabase.from('chat_perfis').select('id,nome,papel').eq('ativo', true),
    supabase.from('chat_leituras').select('*').eq('usuario_id', eu.id),
    // Se o SQL do privado ainda não rodou, vem erro/vazio: salas seguem normais.
    supabase.from('chat_leituras_privadas').select('*').eq('usuario_id', eu.id),
  ]);
  if (error) throw error;
  mensagens = (msgs || []).reverse();
  perfis = new Map((listaPerfis || []).map(p => [p.id, { nome: p.nome, papel: p.papel }]));
  leituras = Object.fromEntries((listaLeituras || []).map(l => [l.sala_id, l.ultima_leitura_em]));
  leiturasPrivadas = Object.fromEntries(
    (listaLeiturasPrivadas || []).map(l => [l.outro_id, l.ultima_leitura_em]));
}

function assinarRealtime() {
  canal = supabase.channel('chat-loja', { config: { presence: { key: eu.id } } })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_mensagens' }, ({ new: m }) => {
      if (mensagens.some(x => x.id === m.id)) return;
      mensagens.push(m);
      // RLS: privada só chega aqui para autor/destinatário, nunca para a sala.
      if (mensagensDaConversa([m], conversaAtual, eu.id).length) {
        desenharMensagens(); marcarConversaAtualLida();
      } else atualizarNaoLidas();
    })
    .on('presence', { event: 'sync' }, () => {
      const estado = canal.presenceState();
      const pessoas = Object.values(estado).flat().filter(p => p.nome);
      const unicos = [...new Map(pessoas.map(p => [p.nome, p])).values()];
      onlineIds = new Set(pessoas.map(p => p.id).filter(Boolean));
      desenharEquipe(contarNaoLidasPrivadas(mensagens, leiturasPrivadas, eu.id));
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
      if (status === 'SUBSCRIBED') await canal.track({ id: eu.id, nome: eu.nome, papel: eu.papel });
    });
}

async function buscarOuCriarPerfilPendente(user) {
  const { data: perfil, error } = await supabase
    .from('chat_perfis').select('id,nome,papel,ativo').eq('id', user.id).maybeSingle();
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
  eu = { id: perfil.id, nome: perfil.nome, papel: perfil.papel };
  await carregarTudo();
  mostrarApp();
  desenharMensagens();
  atualizarNaoLidas();
  assinarRealtime();
  await marcarConversaAtualLida();
}

function iniciarDemo() {
  eu = { id: 'demo-ewerton', nome: 'Ewerton', papel: 'responsavel' };
  mensagens = DEMO_MSGS.map(([nome, papel, texto, hora], i) => ({
    id: `demo-${i}`, sala_id: 'geral', autor_id: nome === 'Ewerton' ? eu.id : `demo-${nome}`,
    autor_nome: nome, autor_papel: papel, texto, hora, criado_em: new Date().toISOString(),
  }));
  perfis = new Map([
    [eu.id, { nome: 'Ewerton', papel: 'responsavel' }],
    ['demo-Carlos', { nome: 'Carlos', papel: 'vendedor' }],
    ['demo-Ana', { nome: 'Ana', papel: 'caixa' }],
    ['demo-Pedro', { nome: 'Pedro', papel: 'suporte' }],
  ]);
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
  desenharMensagens();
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

$('anexoInput').addEventListener('change', () => {
  const arquivo = $('anexoInput').files?.[0];
  if (!arquivo) return;
  const v = validarAnexo(arquivo);
  if (!v.ok) { alert(v.erro); limparAnexoPendente(); return; }
  anexoPendente = arquivo;
  $('anexoInfo').textContent = `${v.nome} · ${formatarTamanho(v.tamanho)}`;
  $('anexoPreview').hidden = false;
  $('texto').focus();
});

$('anexoRemover').addEventListener('click', limparAnexoPendente);

// Envia texto e/ou arquivo (anexo do clipe ou áudio gravado) para a sala atual.
async function enviarMensagem(texto, arquivo) {
  if (demo) {
    const destino = destinoMensagem(conversaAtual, eu.id);
    mensagens.push({ id: crypto.randomUUID(), ...destino, autor_id: eu.id,
      autor_nome: eu.nome, texto, criado_em: new Date().toISOString(),
      ...(arquivo ? { anexo_nome: arquivo.name, anexo_tipo: arquivo.type,
        anexo_tamanho: arquivo.size, anexo_url_local: URL.createObjectURL(arquivo) } : {}) });
    desenharMensagens();
    return true;
  }
  $('enviarBtn').disabled = true;
  $('enviarBtn').textContent = arquivo ? 'Enviando...' : 'Enviar ➤';
  let caminho = null;
  try {
    let anexo = {};
    if (arquivo) {
      caminho = caminhoAnexo(eu.id, crypto.randomUUID(), arquivo.name);
      const { error: erroUpload } = await supabase.storage
        .from('chat-anexos')
        .upload(caminho, arquivo, { contentType: mimeBaseAudio(arquivo.type) || arquivo.type, upsert: false });
      if (erroUpload) throw erroUpload;
      anexo = { anexo_path: caminho, anexo_nome: arquivo.name,
        anexo_tipo: mimeBaseAudio(arquivo.type) || arquivo.type, anexo_tamanho: arquivo.size };
    }
    const destino = destinoMensagem(conversaAtual, eu.id);
    if (!destino) throw new Error('destino inválido');
    const { error } = await supabase.from('chat_mensagens')
      .insert({ ...destino, autor_id: eu.id, texto: texto || null, ...anexo });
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
  const textoDigitado = $('texto').value.trim();
  const v = textoDigitado ? validarMensagem(textoDigitado) : { ok: true, texto: '' };
  if (!v.ok) { alert(v.erro); return; }
  if (!v.texto && !anexoPendente) return;
  const arquivo = anexoPendente;
  $('texto').value = '';
  limparAnexoPendente();
  const ok = await enviarMensagem(v.texto, arquivo);
  if (!ok && v.texto) $('texto').value = v.texto;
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
  if (!audioGravado) return;
  const arquivo = audioGravado;
  const textoDigitado = $('texto').value.trim();
  const v = textoDigitado ? validarMensagem(textoDigitado) : { ok: true, texto: '' };
  if (!v.ok) { alert(v.erro); return; }
  $('audioEnviar').disabled = true;
  $('audioCancelar').disabled = true;
  const ok = await enviarMensagem(v.texto, arquivo);
  $('audioEnviar').disabled = false;
  $('audioCancelar').disabled = false;
  if (ok) { $('texto').value = ''; esconderBarraAudio(); }
});

$('sairBtn').addEventListener('click', async () => {
  if (canal) await supabase.removeChannel(canal);
  if (supabase) await supabase.auth.signOut();
  location.reload();
});

if (demo) iniciarDemo();
else if (!configurado) $('setupAviso').hidden = false;
else {
  const { data } = await supabase.auth.getSession();
  if (data.session?.user) {
    try { await entrarComSessao(data.session.user); } catch { /* fica no login */ }
  }
}


// --- PWA instalável ---
// Service worker guarda SÓ a casca (HTML/CSS/JS/ícones); mensagem, anexo,
// áudio e login nunca entram em cache (ver sw.js).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* sem SW, chat funciona igual */ });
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
