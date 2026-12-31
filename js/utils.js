export const SALAS = [
  { id: 'geral', nome: 'Geral' },
  { id: 'balcao', nome: 'Balcão' },
  { id: 'entregas', nome: 'Entregas' },
  { id: 'avisos', nome: 'Avisos' },
];

export function slugNome(nome) {
  return String(nome || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
}

export function emailDoNome(nome) {
  const slug = slugNome(nome);
  return slug ? `${slug}@chat.loja.local` : '';
}

export function validarMensagem(texto) {
  const limpo = String(texto || '').trim();
  if (!limpo) return { ok: false, erro: 'Mensagem vazia.' };
  if (limpo.length > 2000) return { ok: false, erro: 'Mensagem passou de 2000 caracteres.' };
  return { ok: true, texto: limpo };
}

export function contarNaoLidas(mensagens, leituras, meuId) {
  const contagem = Object.fromEntries(SALAS.map(s => [s.id, 0]));
  for (const m of mensagens || []) {
    if (m.autor_id === meuId) continue;
    const desde = leituras?.[m.sala_id];
    if (!desde || new Date(m.criado_em) > new Date(desde)) {
      if (m.sala_id in contagem) contagem[m.sala_id] += 1;
    }
  }
  return contagem;
}

export function horaCurta(iso) {
  const d = new Date(iso);
  return Number.isNaN(d) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export const ANEXO_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const ANEXO_TIPOS = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/gif': ['gif'],
  'text/plain': ['txt'],
  'text/csv': ['csv'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  // Áudio gravado no navegador (Chrome: webm/opus; iPhone/Safari: mp4)
  // e áudio anexado pelo clipe. Mesmo limite de 10 MB dos outros anexos.
  'audio/webm': ['webm'],
  'audio/ogg': ['ogg', 'oga'],
  'audio/mp4': ['m4a', 'mp4'],
  'audio/mpeg': ['mp3'],
};
export const ANEXO_ACCEPT = Object.keys(ANEXO_TIPOS).join(',');

export function extensaoArquivo(nome) {
  const m = String(nome || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

export function validarAnexo(arquivo) {
  if (!arquivo) return { ok: false, erro: 'Nenhum arquivo escolhido.' };
  const nome = String(arquivo.name || '').trim();
  const tamanho = Number(arquivo.size || 0);
  const tipo = String(arquivo.type || '').toLowerCase().split(';')[0].trim();
  if (!nome) return { ok: false, erro: 'Arquivo sem nome.' };
  if (!tamanho || tamanho < 0) return { ok: false, erro: 'Arquivo vazio.' };
  if (tamanho > ANEXO_MAX_BYTES) return { ok: false, erro: 'Arquivo passou de 10 MB.' };
  const extensoes = ANEXO_TIPOS[tipo];
  if (!extensoes) return { ok: false, erro: 'Tipo não permitido. Envie foto, PDF, TXT, CSV, XLSX, DOCX ou áudio.' };
  if (!extensoes.includes(extensaoArquivo(nome))) {
    return { ok: false, erro: 'A extensão não combina com o tipo do arquivo.' };
  }
  return { ok: true, nome, tamanho, tipo };
}

export function formatarTamanho(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function nomeSeguroArquivo(nome) {
  const ext = extensaoArquivo(nome);
  const base = String(nome || 'arquivo').replace(/\.[^.]*$/, '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'arquivo';
  return ext ? `${base}.${ext}` : base;
}

// Caminho dentro do bucket privado: pasta do próprio usuário (a policy exige isso).
export function caminhoAnexo(usuarioId, uuid, nome) {
  return `${usuarioId}/${uuid}-${nomeSeguroArquivo(nome)}`;
}

// Setores da loja. 'responsavel' existe no banco, mas NÃO é escolhível no
// cadastro (senão qualquer um se declararia responsável): só o responsável
// promove pelo SQL/Table Editor depois de liberar a pessoa.
export const PAPEIS = [
  { id: 'vendedor', rotulo: 'Vendedor' },
  { id: 'caixa', rotulo: 'Caixa' },
  { id: 'adm', rotulo: 'ADM' },
  { id: 'suporte', rotulo: 'Suporte' },
  { id: 'responsavel', rotulo: 'Responsável' },
];
export const PAPEIS_CADASTRO = PAPEIS.filter(p => p.id !== 'responsavel');

export function rotuloPapel(papel) {
  return PAPEIS.find(p => p.id === papel)?.rotulo || 'Equipe';
}

// Cadastro na hora: nome + senha + setor. O e-mail interno é gerado do nome e
// o perfil nasce PENDENTE (ativo=false); quem libera é o responsável.
export function validarCadastro(nome, senha, papel = 'vendedor') {
  const nomeLimpo = String(nome || '').trim().replace(/\s+/g, ' ');
  if (nomeLimpo.length < 2 || nomeLimpo.length > 60) {
    return { ok: false, erro: 'Digite seu nome (de 2 a 60 caracteres).' };
  }
  const email = emailDoNome(nomeLimpo);
  if (!email) return { ok: false, erro: 'Nome inválido para criar a conta.' };
  if (String(senha || '').length < 8) {
    return { ok: false, erro: 'Crie uma senha com pelo menos 8 caracteres.' };
  }
  if (!PAPEIS_CADASTRO.some(p => p.id === papel)) {
    return { ok: false, erro: 'Escolha seu setor: Vendedor, Caixa, ADM ou Suporte.' };
  }
  return { ok: true, nome: nomeLimpo, email, papel };
}

export function perfilPendente(nome, papel = 'vendedor') {
  const setor = PAPEIS_CADASTRO.some(p => p.id === papel) ? papel : 'vendedor';
  return { nome: String(nome || '').trim(), papel: setor, ativo: false };
}

// --- Áudio gravado no navegador (MediaRecorder) ---
// Chrome/Android grava audio/webm;codecs=opus; Safari/iPhone grava audio/mp4.
// A ordem importa: pega o primeiro formato que o navegador sabe gravar.
export const AUDIO_MIME_CANDIDATOS = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
  'audio/mpeg',
];

export function escolherMimeAudio(isTypeSupported) {
  if (typeof isTypeSupported !== 'function') return '';
  return AUDIO_MIME_CANDIDATOS.find(m => {
    try { return isTypeSupported(m); } catch { return false; }
  }) || '';
}

export function mimeBaseAudio(mime) {
  return String(mime || '').toLowerCase().split(';')[0].trim();
}

export function extensaoAudio(mime) {
  return {
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/mpeg': 'mp3',
  }[mimeBaseAudio(mime)] || 'webm';
}

export function nomeArquivoAudio(mime, quando = new Date()) {
  const p = n => String(n).padStart(2, '0');
  const data = `${quando.getFullYear()}${p(quando.getMonth() + 1)}${p(quando.getDate())}`
    + `-${p(quando.getHours())}${p(quando.getMinutes())}${p(quando.getSeconds())}`;
  return `audio-${data}.${extensaoAudio(mime)}`;
}

export function ehAudio(tipo) {
  return mimeBaseAudio(tipo).startsWith('audio/');
}

export function formatarDuracao(segundos) {
  const total = Math.max(0, Math.floor(Number(segundos) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

// --- Chat privado 1 a 1 ---
// Mensagem de sala: sala_id preenchido, destinatario_id nulo.
// Mensagem privada: sala_id nulo, destinatario_id = a outra pessoa.
// O banco trava esse XOR e o RLS só entrega privada para autor/destinatário.
export function ehPrivada(m) {
  return Boolean(m?.destinatario_id) && !m?.sala_id;
}

export function outroDaConversa(m, meuId) {
  if (!ehPrivada(m)) return null;
  return m.autor_id === meuId ? m.destinatario_id : m.autor_id;
}

// conversa = { tipo: 'sala'|'privado', id: salaId|pessoaId }
export function mensagensDaConversa(mensagens, conversa, meuId) {
  return (mensagens || []).filter(m => conversa?.tipo === 'privado'
    ? ehPrivada(m) && (m.autor_id === meuId || m.destinatario_id === meuId)
      && outroDaConversa(m, meuId) === conversa.id
    : !ehPrivada(m) && m.sala_id === conversa?.id);
}

export function contarNaoLidasPrivadas(mensagens, leiturasPrivadas, meuId) {
  const contagem = {};
  for (const m of mensagens || []) {
    if (!ehPrivada(m) || m.autor_id === meuId || m.destinatario_id !== meuId) continue;
    const desde = leiturasPrivadas?.[m.autor_id];
    if (!desde || new Date(m.criado_em) > new Date(desde)) {
      contagem[m.autor_id] = (contagem[m.autor_id] || 0) + 1;
    }
  }
  return contagem;
}

// Campos de destino para o insert: sala OU pessoa, nunca os dois, nunca si mesmo.
export function destinoMensagem(conversa, meuId) {
  if (conversa?.tipo === 'privado') {
    if (!conversa.id || conversa.id === meuId) return null;
    return { sala_id: null, destinatario_id: conversa.id };
  }
  if (!SALAS.some(s => s.id === conversa?.id)) return null;
  return { sala_id: conversa.id, destinatario_id: null };
}

// --- Melhorias 28/12: aviso, painel, responder/reagir, fixar, foto, editar/apagar ---
// (Busca NÃO entra, por decisão do Ewerton.)

export const REACAO_EMOJI = '👍';
export const FOTO_PERFIL_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const FOTO_PERFIL_TIPOS = {
  'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'],
  'image/webp': ['webp'], 'image/gif': ['gif'],
};

export function validarFotoPerfil(arquivo) {
  if (!arquivo) return { ok: false, erro: 'Nenhuma foto escolhida.' };
  const nome = String(arquivo.name || '').trim();
  const tamanho = Number(arquivo.size || 0);
  const tipo = String(arquivo.type || '').toLowerCase().split(';')[0].trim();
  if (!tamanho) return { ok: false, erro: 'Foto vazia.' };
  if (tamanho > FOTO_PERFIL_MAX_BYTES) return { ok: false, erro: 'Foto passou de 5 MB.' };
  const extensoes = FOTO_PERFIL_TIPOS[tipo];
  if (!extensoes || !extensoes.includes(extensaoArquivo(nome))) {
    return { ok: false, erro: 'Envie uma foto JPG, PNG, WEBP ou GIF.' };
  }
  return { ok: true, nome, tamanho, tipo };
}

// Avisa só mensagem dos outros, com aviso ligado, e fora da conversa aberta
// (ou com a aba escondida). A própria mensagem nunca apita.
export function deveAvisar(m, meuId, conversaAtual, abaEscondida, avisoLigado) {
  if (!avisoLigado || !m || m.autor_id === meuId || m.apagado_em) return false;
  if (abaEscondida) return true;
  return mensagensDaConversa([m], conversaAtual, meuId).length === 0;
}

export function tituloAviso(m, nomeAutor) {
  const quem = nomeAutor || 'Equipe';
  if (ehPrivada(m)) return `🔒 ${quem} mandou mensagem privada`;
  const sala = SALAS.find(s => s.id === m.sala_id);
  return `${quem} em # ${sala?.nome || 'Chat da Loja'}`;
}

export function corpoAviso(m) {
  if (m?.texto) return String(m.texto).slice(0, 120);
  if (ehAudio(m?.anexo_tipo)) return '🎤 Áudio';
  if (m?.anexo_nome) return `📎 ${m.anexo_nome}`;
  return 'Nova mensagem';
}

// Resumo da reação 👍 de uma mensagem: total + se eu já reagi.
export function resumoReacao(reacoes, mensagemId, meuId) {
  const lista = (reacoes || []).filter(r => r.mensagem_id === mensagemId && r.emoji === REACAO_EMOJI);
  return { total: lista.length, euReagi: lista.some(r => r.usuario_id === meuId) };
}

// Aviso fixado da conversa aberta: o fixado mais recente, sem apagada.
export function mensagemFixada(mensagens, conversa, meuId) {
  const fixadas = mensagensDaConversa(mensagens, conversa, meuId)
    .filter(m => m.fixado && !m.apagado_em);
  return fixadas.length ? fixadas[fixadas.length - 1] : null;
}

// Trecho citado ao responder (sem vazar apagada).
export function textoCitacao(m) {
  if (!m) return 'mensagem anterior';
  if (m.apagado_em) return 'mensagem apagada';
  if (m.texto) return String(m.texto).slice(0, 140);
  if (ehAudio(m.anexo_tipo)) return '🎤 Áudio';
  if (m.anexo_nome) return `📎 ${m.anexo_nome}`;
  return 'mensagem';
}

export function podeEditarMensagem(m, meuId) {
  return Boolean(m && m.autor_id === meuId && !m.apagado_em);
}

// Painel do responsável: pendentes primeiro, depois ativos, por nome.
export function ordenarPerfisPainel(perfis) {
  return [...(perfis || [])].sort((a, b) =>
    Number(Boolean(a.ativo)) - Number(Boolean(b.ativo))
    || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
}

// --- Digitando (efêmero) + confirmar leitura ✓✓ ---
// Digitando NÃO grava nada: vai por Broadcast em canal privado por conversa
// (sala: chat-sala-<id>; privado: chat-privado-<idA>-<idB> ordenado). O SQL
// autoriza o canal só para a equipe (sala) ou só para o par (privado), então
// terceiro não recebe nem o "está digitando" de conversa alheia.
export function topicoDigitando(conversa, meuId) {
  if (conversa?.tipo === 'privado') {
    if (!conversa.id || !meuId || conversa.id === meuId) return null;
    const [a, b] = [String(meuId), String(conversa.id)].sort();
    return `chat-privado-${a}-${b}`;
  }
  if (!SALAS.some(s => s.id === conversa?.id)) return null;
  return `chat-sala-${conversa.id}`;
}

// Payload do broadcast confere com a conversa aberta? (defesa extra no cliente:
// privado só mostra se for para mim, de quem está aberto; sala só daquela sala)
export function payloadDigitandoValido(payload, meuId, conversa) {
  if (!payload?.autor_id || payload.autor_id === meuId) return false;
  if (conversa?.tipo === 'privado') {
    return payload.autor_id === conversa.id && payload.para === meuId && !payload.sala;
  }
  return payload.sala === conversa?.id && !payload.para;
}

export function textoDigitando(nomes) {
  const lista = [...new Set((nomes || []).filter(Boolean))];
  if (!lista.length) return '';
  if (lista.length === 1) return `${lista[0]} está digitando...`;
  if (lista.length === 2) return `${lista[0]} e ${lista[1]} estão digitando...`;
  return `${lista[0]}, ${lista[1]} e mais ${lista.length - 2} estão digitando...`;
}

// ✓ enviado · ✓✓ lido por alguém (sala) / pela pessoa (privado) ·
// ✓✓ azul (nivel 'lido') quando TODOS os outros ativos leram.
// leiturasSalasOutros: { salaId: { usuarioId: iso } }
// leiturasPrivadasOutros: { usuarioId: iso } = última leitura daquela pessoa
// na conversa privada COMIGO (o RLS só entrega a linha aos dois do par).
// perfis: Map id->{nome,ativo} ou objeto simples.
export function confirmacaoLeitura(m, meuId, leiturasSalasOutros = {},
  leiturasPrivadasOutros = {}, perfis = new Map()) {
  if (!m || m.autor_id !== meuId || m.apagado_em) return null;
  const criado = new Date(m.criado_em).getTime();
  const leuDepois = iso => Boolean(iso) && new Date(iso).getTime() >= criado;
  const entradas = perfis instanceof Map ? [...perfis.entries()]
    : Object.entries(perfis || {});
  if (ehPrivada(m)) {
    const lido = leuDepois(leiturasPrivadasOutros?.[m.destinatario_id]);
    return { nivel: lido ? 'lido' : 'enviado', simbolo: lido ? '✓✓' : '✓',
      leitores: lido ? [m.destinatario_id] : [], totalOutros: 1 };
  }
  const outrosAtivos = entradas
    .filter(([id, p]) => id !== meuId && p?.ativo !== false).map(([id]) => id);
  const daSala = leiturasSalasOutros?.[m.sala_id] || {};
  const leitores = outrosAtivos.filter(id => leuDepois(daSala[id]));
  const nivel = !leitores.length ? 'enviado'
    : leitores.length >= outrosAtivos.length ? 'lido' : 'lido-parcial';
  return { nivel, simbolo: nivel === 'enviado' ? '✓' : '✓✓',
    leitores, totalOutros: outrosAtivos.length };
}

// --- Ligação só de áudio 1 a 1 (WebRTC, sem vídeo) ---
// Sinalização efêmera por Broadcast no canal privado DO PAR
// (chat-ligacao-<idA>-<idB> ordenado): o SQL só deixa um dos dois entrar,
// então terceiro não vê oferta/resposta/candidatos nem sabe que ligaram.
// O áudio vai direto entre os navegadores (WebRTC). STUN público ajuda a
// achar o caminho; SEM TURN pago, rede muito fechada (NAT simétrico,
// firewall de empresa) pode impedir a ligação — limite avisado na tela.
export const LIGACAO_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];
export const LIGACAO_TIPOS = ['oferta', 'resposta', 'candidato',
  'recusada', 'encerrada', 'ocupado'];
export const LIGACAO_TIMEOUT_MS = 45000;

export function topicoLigacao(meuId, outroId) {
  if (!meuId || !outroId || meuId === outroId) return null;
  const [a, b] = [String(meuId), String(outroId)].sort();
  return `chat-ligacao-${a}-${b}`;
}

// Payload confere? de = quem está no canal comigo, para = eu, tipo conhecido
// e, fora a oferta nova, o mesmo id da ligação em curso.
export function payloadLigacaoValido(payload, meuId, outroId, ligacaoIdAtual = null) {
  if (!payload || payload.de !== outroId || payload.para !== meuId) return false;
  if (!LIGACAO_TIPOS.includes(payload.tipo)) return false;
  if (!payload.ligacao_id || typeof payload.ligacao_id !== 'string') return false;
  if (payload.tipo === 'oferta') return true;
  return Boolean(ligacaoIdAtual) && payload.ligacao_id === ligacaoIdAtual;
}

export function rotuloEstadoLigacao(estado, nome) {
  return {
    chamando: `Chamando ${nome}...`,
    tocando: `${nome} está ligando (só áudio)`,
    conectando: 'Conectando...',
    'em-chamada': 'Em chamada',
  }[estado] || estado || '';
}

// --- Fases 1-4 (28/12/2026): divisória de data, agrupar, scroll, paginação ---

// Chave do dia LOCAL (AAAA-MM-DD): divisória muda à meia-noite da loja,
// não à meia-noite UTC.
export function chaveDia(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// "Hoje" / "Ontem" / "28/12" (mesmo ano) / "28/12/2025".
export function rotuloDia(iso, agora = new Date()) {
  const d = new Date(iso);
  if (Number.isNaN(d)) return '';
  const hoje = chaveDia(agora);
  const ontem = chaveDia(new Date(agora.getFullYear(), agora.getMonth(),
    agora.getDate() - 1));
  const chave = chaveDia(d);
  if (chave === hoje) return 'Hoje';
  if (chave === ontem) return 'Ontem';
  const p = n => String(n).padStart(2, '0');
  const base = `${p(d.getDate())}/${p(d.getMonth() + 1)}`;
  return d.getFullYear() === agora.getFullYear() ? base : `${base}/${d.getFullYear()}`;
}

// Agrupar mensagens seguidas da mesma pessoa (até 5 min, mesmo dia):
// a tela omite avatar/nome repetido nas seguintes.
export const AGRUPAR_MAX_MS = 5 * 60 * 1000;
export function agruparComAnterior(mensagens) {
  return (mensagens || []).map((m, i) => {
    const anterior = mensagens[i - 1];
    if (!anterior || anterior.autor_id !== m.autor_id) return false;
    if (chaveDia(anterior.criado_em) !== chaveDia(m.criado_em)) return false;
    const diff = new Date(m.criado_em) - new Date(anterior.criado_em);
    return diff >= 0 && diff <= AGRUPAR_MAX_MS;
  });
}

// Scroll inteligente: perto do fim = pode rolar sozinho ao chegar mensagem.
export function pertoDoFim(scrollTop, scrollHeight, clientHeight, margem = 140) {
  return scrollHeight - scrollTop - clientHeight <= margem;
}

// Paginação por conversa: página de 100 por sala/privado (não mais 400
// globais, que uma sala ativa podia esconder o histórico das outras).
export const PAGINA_MENSAGENS = 100;
export function chaveConversa(conversa) {
  return conversa?.tipo === 'privado'
    ? `privado:${conversa.id}` : `sala:${conversa?.id}`;
}

// Junta páginas sem duplicar (por id) e ordena por data.
export function mesclarMensagens(atual, novas) {
  const porId = new Map();
  for (const m of [...(atual || []), ...(novas || [])]) {
    if (m?.id) porId.set(m.id, m);
  }
  return [...porId.values()].sort((a, b) =>
    new Date(a.criado_em) - new Date(b.criado_em));
}

// Compressão de foto: reduz mantendo proporção, sem ampliar.
export function dimensoesComprimidas(largura, altura, maxLado = 1600) {
  const maior = Math.max(largura, altura);
  if (!maior || maior <= maxLado) {
    return { largura, altura, reduziu: false };
  }
  const escala = maxLado / maior;
  return {
    largura: Math.max(1, Math.round(largura * escala)),
    altura: Math.max(1, Math.round(altura * escala)),
    reduziu: true,
  };
}

// Nome para imagem colada com Ctrl+V (print da área de transferência).
export function nomeArquivoColado(tipo, quando = new Date()) {
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png',
    'image/webp': 'webp', 'image/gif': 'gif' }[String(tipo || '').toLowerCase()];
  if (!ext) return null;
  const p = n => String(n).padStart(2, '0');
  return `print-${quando.getFullYear()}${p(quando.getMonth() + 1)}${p(quando.getDate())}`
    + `-${p(quando.getHours())}${p(quando.getMinutes())}${p(quando.getSeconds())}.${ext}`;
}

// Selo de conexão do cabeçalho.
export function rotuloConexao(estado) {
  return {
    online: 'online',
    reconectando: 'reconectando...',
    offline: 'offline',
  }[estado] || 'online';
}

// --- Operação da loja: status, menções, atalhos, reações, enquete ---
export const REACOES = ['👍','👀','✅','⚠️'];
export const STATUS_OPERACIONAL = {
  pendente: { rotulo: 'Pendente', icone: '🟠' },
  andamento: { rotulo: 'Em andamento', icone: '🔵' },
  resolvido: { rotulo: 'Resolvido', icone: '🟢' },
};
export function proximoStatus(status) {
  return { pendente: 'andamento', andamento: 'resolvido', resolvido: 'pendente' }[status] || 'pendente';
}
export function resumoReacaoEmoji(reacoes, mensagemId, meuId, emoji) {
  const lista=(reacoes||[]).filter(r=>r.mensagem_id===mensagemId&&r.emoji===emoji);
  return { total: lista.length, euReagi: lista.some(r=>r.usuario_id===meuId) };
}
// Menções @nome (slug, ex. @joao.pedro) e @setor. Responsável também é
// alcançável por @adm? Não: @responsavel explícito, sem surpresa.
export const SETORES_MENCAO = ['vendedor','caixa','adm','suporte','responsavel','entregas'];
export function mencoesDoTexto(texto) {
  return [...String(texto||'').matchAll(/(?:^|\s)@([a-z0-9.]+)/gi)]
    .map(m=>slugNome(m[1])).filter(Boolean);
}
export function fuiMencionado(m, eu) {
  if (!m || !eu || m.autor_id===eu.id || m.apagado_em) return false;
  const ms=mencoesDoTexto(m.texto);
  if (ms.includes(slugNome(eu.nome))) return true;
  const setor = eu.papel==='vendedor' ? ['vendedor'] : [eu.papel];
  if (ms.some(x=>setor.includes(x))) return true;
  // @entregas chama quem está na operação de entregas: vendedores+suporte.
  return ms.includes('entregas') && ['vendedor','suporte','responsavel'].includes(eu.papel);
}
export function deveAvisarComMencao(m, meuId, conversaAtual, abaEscondida, avisoLigado, mencionado=false) {
  if (!avisoLigado || !m || m.autor_id===meuId || m.apagado_em) return false;
  if (mencionado) return true;
  return deveAvisar(m, meuId, conversaAtual, abaEscondida, avisoLigado);
}
// Respostas rápidas: textos padrão SEM dado inventado. /pix, /horario e
// /endereco pedem o texto real na 1ª vez e guardam só no aparelho.
export const RESPOSTAS_RAPIDAS = [
  { comando:'pix', rotulo:'Chave Pix (configurar no aparelho)', texto:null },
  { comando:'horario', rotulo:'Horário da loja (configurar)', texto:null },
  { comando:'endereco', rotulo:'Endereço da loja (configurar)', texto:null },
  { comando:'romaneio', rotulo:'Conferir romaneio', texto:'Pode conferir o romaneio, por favor? Assim que confirmar, marca aqui como resolvido.' },
  { comando:'recebido', rotulo:'Recebido, já vejo', texto:'Recebido 👀 Já estou vendo e retorno aqui.' },
  { comando:'cliente', rotulo:'Cliente aguardando', texto:'Cliente aguardando no balcão, alguém consegue atender agora?' },
];
export function filtrarRespostasRapidas(prefixo) {
  const p=slugNome(String(prefixo||'').replace(/^\//,''));
  return RESPOSTAS_RAPIDAS.filter(r=>!p||r.comando.startsWith(p));
}
export function validarEnquete(pergunta, opcoes) {
  const q=String(pergunta||'').trim();
  const ops=(opcoes||[]).map(o=>String(o||'').trim()).filter(Boolean);
  if (q.length<3||q.length>300) return {ok:false,erro:'Pergunta da enquete: de 3 a 300 caracteres.'};
  if (ops.length<2||ops.length>6) return {ok:false,erro:'Enquete precisa de 2 a 6 opções.'};
  if (ops.some(o=>o.length>80)) return {ok:false,erro:'Opção da enquete passou de 80 caracteres.'};
  if (new Set(ops.map(o=>o.toLowerCase())).size!==ops.length) return {ok:false,erro:'Opções repetidas na enquete.'};
  return {ok:true,pergunta:q,opcoes:ops};
}
export function resumoEnquete(votos, mensagemId, totalOpcoes, meuId) {
  const lista=(votos||[]).filter(v=>v.mensagem_id===mensagemId);
  const contagens=Array.from({length:totalOpcoes},(_,i)=>lista.filter(v=>v.opcao===i).length);
  return { contagens, total: lista.length,
    meuVoto: lista.find(v=>v.usuario_id===meuId)?.opcao ?? null };
}
export function pendenciasDoDia(mensagens, agora=new Date()) {
  const hoje=chaveDia(agora);
  return (mensagens||[]).filter(m=>m.sala_id&&!m.apagado_em
    && ['pendente','andamento'].includes(m.status_operacional)
    && chaveDia(m.criado_em)===hoje)
    .sort((a,b)=>new Date(a.criado_em)-new Date(b.criado_em));
}
export function podePostarNaSala(salaId, papel, salasConfig={}) {
  if (salaId!=='avisos') return true;
  if (!salasConfig?.avisos?.somente_adm) return true;
  return ['responsavel','adm'].includes(papel);
}
export function confirmacaoResumo(confirmacoes, mensagemId, meuId) {
  const lista=(confirmacoes||[]).filter(c=>c.mensagem_id===mensagemId);
  return { total: lista.length, euConfirmei: lista.some(c=>c.usuario_id===meuId),
    ids: lista.map(c=>c.usuario_id) };
}

// --- Web Push (notificação com app fechado) ---
// Converte a chave pública VAPID (base64url) p/ o formato do PushManager.
export function chaveVapidBytes(base64url) {
  const limpo = String(base64url || '').trim();
  if (!/^[A-Za-z0-9_-]+$/.test(limpo)) return null;
  const b64 = (limpo + '='.repeat((4 - limpo.length % 4) % 4))
    .replace(/-/g, '+').replace(/_/g, '/');
  try {
    const bin = atob(b64);
    return Uint8Array.from(bin, c => c.charCodeAt(0));
  } catch { return null; }
}
export function inscricaoPushValida(sub) {
  const endpoint = sub?.endpoint || '';
  const p256dh = sub?.keys?.p256dh || '';
  const auth = sub?.keys?.auth || '';
  return /^https:\/\//.test(endpoint) && endpoint.length <= 2048
    && p256dh.length >= 10 && p256dh.length <= 200
    && auth.length >= 10 && auth.length <= 200;
}
// Quem recebe push desta mensagem: privado SÓ o destinatário (nunca vaza
// p/ sala/terceiro); sala = equipe ativa menos o autor. Menção não amplia
// a lista, só muda o título de quem foi mencionado (Edge Function).
export function destinatariosPush(m, perfisAtivos) {
  if (!m || m.apagado_em) return [];
  const ativos = (perfisAtivos || []).filter(p => p && p.ativo !== false);
  if (m.sala_id == null) {
    return ativos.filter(p => p.id === m.destinatario_id).map(p => p.id);
  }
  return ativos.filter(p => p.id !== m.autor_id).map(p => p.id);
}
// Conversa que a notificação abre ao tocar (validada: sala conhecida ou
// uuid de pessoa; qualquer outra coisa volta null e abre a Geral).
export function conversaDoPush(dados) {
  const tipo = dados?.tipo; const id = String(dados?.id || '');
  if (tipo === 'sala' && SALAS.some(s => s.id === id)) return { tipo, id };
  if (tipo === 'privado' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return { tipo, id };
  }
  return null;
}
export function conversaDoParametro(busca) {
  const bruto = new URLSearchParams(String(busca || '')).get('conversa') || '';
  const [tipo, id] = bruto.split(':');
  return conversaDoPush({ tipo, id });
}
export function urlDaConversa(conversa) {
  const c = conversaDoPush(conversa);
  return c ? `./?conversa=${c.tipo}:${c.id}` : './';
}

// --- Modo claro/escuro ---
// Preferência salva no aparelho (localStorage). Primeira vez (sem salvo
// válido): segue o sistema (prefers-color-scheme).
export const CHAVE_TEMA = 'chat-tema';
export function temaInicial(salvo, sistemaEscuro) {
  if (salvo === 'claro' || salvo === 'escuro') return salvo;
  return sistemaEscuro ? 'escuro' : 'claro';
}
export function alternarTema(atual) {
  return atual === 'escuro' ? 'claro' : 'escuro';
}
export function rotuloBotaoTema(atual) {
  return atual === 'escuro' ? '☀️ Modo claro' : '🌙 Modo escuro';
}

// --- Selo no ícone + título da aba (pedido 30/12) ---
export const TITULO_BASE = 'Chat Interno da Loja';
export function totalNaoLidas(porSala = {}, porPessoa = {}) {
  const soma = o => Object.values(o || {}).reduce((a, n) => a + (Number(n) > 0 ? Number(n) : 0), 0);
  return soma(porSala) + soma(porPessoa);
}
// alternando=true mostra o aviso; false volta ao título com a contagem.
export function tituloAba(total, alternando = false) {
  const n = Number(total) > 0 ? Math.floor(Number(total)) : 0;
  if (!n) return TITULO_BASE;
  const rotulo = n > 99 ? '99+' : String(n);
  return alternando ? `(${rotulo}) Nova mensagem · Chat Loja` : `(${rotulo}) ${TITULO_BASE}`;
}


// --- Tarefa com dono/prazo, lembrete, programada, arquivos (31/12) ---
export const TIPOS_AGENDAMENTO = { tarefa:'✅ Tarefa', lembrete:'⏰ Lembrete', mensagem:'🕒 Mensagem programada' };
export function validarAgendamento(tipo, texto, quandoISO, agora = new Date()) {
  if (!TIPOS_AGENDAMENTO[tipo]) return 'Tipo inválido.';
  const t = String(texto || '').trim();
  if (!t || t.length > 500) return 'Escreva o texto (até 500 letras).';
  const q = new Date(quandoISO);
  if (Number.isNaN(q.getTime())) return 'Escolha data e hora.';
  if (tipo === 'mensagem' && q <= agora) return 'Mensagem programada precisa ser no futuro.';
  return null;
}
export function agendamentosAbertos(lista, agora = new Date()) {
  return (lista || []).filter(a => a && ['aberta','aguardando'].includes(a.status))
    .sort((a,b) => new Date(a.quando_em) - new Date(b.quando_em));
}
export function agendamentoVencido(a, agora = new Date()) {
  return Boolean(a && ['aberta','aguardando'].includes(a.status) && new Date(a.quando_em) <= agora);
}
export function arquivosDaConversa(mensagens, conversa, euId) {
  return mensagensDaConversa(mensagens || [], conversa, euId)
    .filter(m => m.anexo_path && !m.apagado_em)
    .sort((a,b) => new Date(b.criado_em) - new Date(a.criado_em));
}
export function rotuloQuando(iso) {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
}
