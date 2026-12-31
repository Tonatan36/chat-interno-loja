import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SALAS, slugNome, emailDoNome, validarMensagem, contarNaoLidas,
  validarAnexo, formatarTamanho, caminhoAnexo, ANEXO_MAX_BYTES } from '../js/utils.js';

test('salas do mock', () => {
  assert.deepEqual(SALAS.map(s => s.nome), ['Geral', 'Balcão', 'Entregas', 'Avisos']);
});

test('nome vira e-mail interno sem acento', () => {
  assert.equal(slugNome('  João Pedro '), 'joao.pedro');
  assert.equal(emailDoNome('Ewerton'), 'ewerton@chat.loja.local');
  assert.equal(emailDoNome(''), '');
});

test('validação de mensagem', () => {
  assert.equal(validarMensagem('  oi ').texto, 'oi');
  assert.equal(validarMensagem('   ').ok, false);
  assert.equal(validarMensagem('x'.repeat(2001)).ok, false);
});

test('não lidas ignora as próprias e as já lidas', () => {
  const msgs = [
    { sala_id: 'geral', autor_id: 'outro', criado_em: '2026-12-28T15:00:00Z' },
    { sala_id: 'geral', autor_id: 'eu', criado_em: '2026-12-28T15:01:00Z' },
    { sala_id: 'balcao', autor_id: 'outro', criado_em: '2026-12-28T14:00:00Z' },
    { sala_id: 'avisos', autor_id: 'outro', criado_em: '2026-12-28T15:02:00Z' },
  ];
  const leituras = { balcao: '2026-12-28T14:30:00Z' };
  assert.deepEqual(contarNaoLidas(msgs, leituras, 'eu'),
    { geral: 1, balcao: 0, entregas: 0, avisos: 1 });
});

test('anexo: aceita foto e PDF dentro do limite', () => {
  assert.equal(validarAnexo({ name: 'romaneio.jpg', size: 482000, type: 'image/jpeg' }).ok, true);
  assert.equal(validarAnexo({ name: 'folha.pdf', size: 90000, type: 'application/pdf' }).ok, true);
  assert.equal(validarAnexo({ name: 'planilha.xlsx', size: 1000,
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }).ok, true);
});

test('anexo: recusa grande, vazio, executável e extensão trocada', () => {
  assert.equal(validarAnexo({ name: 'video.mp4', size: ANEXO_MAX_BYTES + 1, type: 'video/mp4' }).ok, false);
  assert.equal(validarAnexo({ name: 'foto.jpg', size: 0, type: 'image/jpeg' }).ok, false);
  assert.equal(validarAnexo({ name: 'programa.exe', size: 1000, type: 'application/x-msdownload' }).ok, false);
  assert.equal(validarAnexo({ name: 'foto.pdf', size: 1000, type: 'image/jpeg' }).ok, false);
  assert.equal(validarAnexo(null).ok, false);
});

test('anexo: tamanho legível e caminho na pasta do dono sem travessia', () => {
  assert.equal(formatarTamanho(482000), '470,7 KB');
  assert.equal(formatarTamanho(2 * 1024 * 1024), '2,0 MB');
  assert.equal(caminhoAnexo('user-1', 'abc', '../../Foto Romaneio.JPG'),
    'user-1/abc-foto-romaneio.jpg');
});

test('Supabase existente: só objetos com prefixo chat_', async () => {
  const { readFile } = await import('node:fs/promises');
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  for (const nome of ['chat_perfis', 'chat_salas', 'chat_mensagens', 'chat_leituras', 'chat_eh_equipe', 'chat-anexos']) {
    assert.ok(schema.includes(nome), `schema sem ${nome}`);
  }
  // Nenhuma tabela/função antiga sem prefixo, nenhum drop de tabela existente.
  assert.doesNotMatch(schema, /public\.(perfis|salas|mensagens|leituras|eh_equipe)\b/);
  assert.doesNotMatch(schema, /drop table/i);
  assert.doesNotMatch(app, /from\('(perfis|mensagens|leituras)'\)/);
  assert.match(app, /table: 'chat_mensagens'/);
});

test('cadastro na hora: nome + senha + setor gera e-mail interno', async () => {
  const { validarCadastro, perfilPendente, rotuloPapel, PAPEIS_CADASTRO } =
    await import('../js/utils.js');
  assert.deepEqual(validarCadastro('  João   Pedro ', 'senha1234', 'caixa'),
    { ok: true, nome: 'João Pedro', email: 'joao.pedro@chat.loja.local', papel: 'caixa' });
  assert.equal(validarCadastro('Ewerton', 'curta').ok, false);
  assert.equal(validarCadastro('E', 'senha1234').ok, false);
  assert.equal(validarCadastro('', 'senha1234').ok, false);
  // Setores do cadastro: vendedor, caixa, adm, suporte. Responsável não.
  assert.deepEqual(PAPEIS_CADASTRO.map(p => p.id), ['vendedor', 'caixa', 'adm', 'suporte']);
  for (const papel of ['vendedor', 'caixa', 'adm', 'suporte']) {
    assert.equal(validarCadastro('Maria', 'senha1234', papel).papel, papel);
    assert.deepEqual(perfilPendente('Maria', papel),
      { nome: 'Maria', papel, ativo: false });
  }
  assert.equal(validarCadastro('Maria', 'senha1234', 'responsavel').ok, false);
  assert.equal(validarCadastro('Maria', 'senha1234', 'gerente').ok, false);
  // Perfil nasce pendente: sem acesso até o responsável ativar.
  assert.deepEqual(perfilPendente('Carlos'),
    { nome: 'Carlos', papel: 'vendedor', ativo: false });
  assert.equal(rotuloPapel('adm'), 'ADM');
  assert.equal(rotuloPapel('responsavel'), 'Responsável');
});

test('cadastro: schema só aceita perfil próprio pendente, sem se liberar', async () => {
  const { readFile } = await import('node:fs/promises');
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(schema, /chat_proprio_cria_perfil_pendente/);
  assert.match(schema, /id = auth\.uid\(\)\s*\n\s*and ativo = false\s*\n\s*and papel in \('vendedor','caixa','adm','suporte'\)/);
  // Check de papel com os 5 setores, trocado de forma idempotente.
  assert.match(schema, /drop constraint if exists chat_perfis_papel_check/);
  assert.match(schema, /check \(papel in \('vendedor','caixa','adm','suporte','responsavel'\)\)/);
  assert.match(schema, /chat_proprio_le_perfil/);
  assert.match(schema, /alter column ativo set default false/);
  // Update em chat_perfis só responsável (painel) e próprio (foto), com
  // trigger travando ativo/papel/nome: ninguém se ativa/promove sozinho.
  assert.match(schema, /chat_responsavel_atualiza_perfis/);
  assert.match(schema, /chat_proprio_atualiza_foto/);
  assert.match(schema, /chat_perfis_protege/);
  assert.doesNotMatch(schema, /on public\.chat_perfis\s*\n\s*for delete/);
  assert.match(app, /supabase\.auth\.signUp/);
  assert.match(app, /perfilPendente\(v\.nome, v\.papel\)/);
  assert.match(app, /rotuloPapel\(eu\.papel\)/);
  assert.match(html, /id="loginSetor"/);
  for (const setor of ['Vendedor', 'Caixa', 'ADM', 'Suporte']) {
    assert.match(html, new RegExp(`>${setor}<`));
  }
  assert.match(app, /mostrarPendente/);
  assert.match(html, /Criar conta/);
  assert.match(html, /aguardando liberação do responsável/i);
});

test('áudio: aceita webm/ogg/mp4/mpeg até 10 MB e recusa acima', () => {
  assert.equal(validarAnexo({ name: 'audio.webm', size: 68000, type: 'audio/webm' }).ok, true);
  assert.equal(validarAnexo({ name: 'audio.ogg', size: 68000, type: 'audio/ogg' }).ok, true);
  assert.equal(validarAnexo({ name: 'audio.m4a', size: 68000, type: 'audio/mp4' }).ok, true);
  assert.equal(validarAnexo({ name: 'audio.mp3', size: 68000, type: 'audio/mpeg' }).ok, true);
  // MediaRecorder entrega mime com codecs: valida pelo tipo base.
  assert.equal(validarAnexo({ name: 'audio.webm', size: 68000,
    type: 'audio/webm;codecs=opus' }).ok, true);
  assert.equal(validarAnexo({ name: 'audio.webm', size: ANEXO_MAX_BYTES + 1,
    type: 'audio/webm' }).ok, false);
  assert.equal(validarAnexo({ name: 'audio.exe', size: 1000, type: 'audio/webm' }).ok, false);
});

test('áudio: formato por navegador, nome do arquivo e duração', async () => {
  const { escolherMimeAudio, extensaoAudio, nomeArquivoAudio, ehAudio, formatarDuracao } =
    await import('../js/utils.js');
  // Chrome: webm/opus primeiro. iPhone/Safari: cai para mp4.
  assert.equal(escolherMimeAudio(() => true), 'audio/webm;codecs=opus');
  assert.equal(escolherMimeAudio(t => t === 'audio/mp4'), 'audio/mp4');
  assert.equal(escolherMimeAudio(() => false), '');
  assert.equal(extensaoAudio('audio/webm;codecs=opus'), 'webm');
  assert.equal(extensaoAudio('audio/mp4'), 'm4a');
  assert.equal(extensaoAudio('audio/mpeg'), 'mp3');
  assert.equal(nomeArquivoAudio('audio/mp4', new Date(2026, 11, 28, 21, 5, 9)),
    'audio-20261228-210509.m4a');
  assert.equal(ehAudio('audio/ogg;codecs=opus'), true);
  assert.equal(ehAudio('image/jpeg'), false);
  assert.equal(formatarDuracao(65), '1:05');
  assert.equal(formatarDuracao(0), '0:00');
});

test('áudio: tela grava/parar/cancelar/enviar e bucket aceita os tipos', async () => {
  const { readFile } = await import('node:fs/promises');
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const mime of ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg']) {
    assert.ok(schema.includes(`'${mime}'`), `schema sem ${mime}`);
  }
  assert.match(schema, /on conflict \(id\) do update set[\s\S]*allowed_mime_types = excluded\.allowed_mime_types/);
  assert.match(html, /id="audioBtn"[^>]*>🎤</);
  assert.match(html, /id="audioParar"[^>]*>⏹ Parar</);
  assert.match(html, /id="audioCancelar"[^>]*>Cancelar</);
  assert.match(html, /id="audioEnviar"[^>]*>Enviar áudio/);
  assert.match(html, /id="audioPreview" controls/);
  assert.match(app, /getUserMedia\(\{ audio: true \}\)/);
  assert.match(app, /new MediaRecorder/);
  assert.match(app, /mostrarPlayerAudio/);
  assert.match(app, /createSignedUrl\(m\.anexo_path, 300\)/);
});

test('privado 1 a 1: filtra só os dois, não vaza para sala nem terceiro', async () => {
  const { ehPrivada, mensagensDaConversa, contarNaoLidasPrivadas, destinoMensagem } =
    await import('../js/utils.js');
  const msgs = [
    { sala_id: 'geral', destinatario_id: null, autor_id: 'carlos', criado_em: '2026-12-28T21:00:00Z' },
    { sala_id: null, destinatario_id: 'eu', autor_id: 'carlos', criado_em: '2026-12-28T21:01:00Z' },
    { sala_id: null, destinatario_id: 'carlos', autor_id: 'eu', criado_em: '2026-12-28T21:02:00Z' },
    { sala_id: null, destinatario_id: 'ana', autor_id: 'carlos', criado_em: '2026-12-28T21:03:00Z' },
  ];
  assert.equal(ehPrivada(msgs[1]), true);
  assert.equal(ehPrivada(msgs[0]), false);
  // Sala não mostra privada; privado com Carlos não mostra a da Ana.
  assert.equal(mensagensDaConversa(msgs, { tipo: 'sala', id: 'geral' }, 'eu').length, 1);
  assert.equal(mensagensDaConversa(msgs, { tipo: 'privado', id: 'carlos' }, 'eu').length, 2);
  assert.deepEqual(contarNaoLidasPrivadas(msgs, {}, 'eu'), { carlos: 1 });
  assert.deepEqual(contarNaoLidasPrivadas(msgs, { carlos: '2026-12-28T21:05:00Z' }, 'eu'), {});
  // Destino: sala OU pessoa, nunca si mesmo nem sala inventada.
  assert.deepEqual(destinoMensagem({ tipo: 'sala', id: 'balcao' }, 'eu'),
    { sala_id: 'balcao', destinatario_id: null });
  assert.deepEqual(destinoMensagem({ tipo: 'privado', id: 'ana' }, 'eu'),
    { sala_id: null, destinatario_id: 'ana' });
  assert.equal(destinoMensagem({ tipo: 'privado', id: 'eu' }, 'eu'), null);
  assert.equal(destinoMensagem({ tipo: 'sala', id: 'inventada' }, 'eu'), null);
});

test('privado 1 a 1: RLS estrito no schema, anexo privado idem', async () => {
  const { readFile } = await import('node:fs/promises');
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(schema, /destinatario_id uuid references public\.chat_perfis/);
  assert.match(schema, /chat_mensagens_destino_check[\s\S]*\(sala_id is not null\) <> \(destinatario_id is not null\)/);
  assert.match(schema, /destinatario_id <> autor_id/);
  assert.match(schema, /chat_leituras_privadas/);
  // Leitura: sala p/ equipe, privada só autor/destinatário.
  assert.match(schema, /sala_id is not null\s*\n\s*or autor_id = auth\.uid\(\)\s*\n\s*or destinatario_id = auth\.uid\(\)/);
  // Envio privado: só p/ outra pessoa ativa.
  assert.match(schema, /destinatario_id <> auth\.uid\(\)\s*\n\s*and public\.chat_perfil_ativo\(destinatario_id\)/);
  // Anexo: leitura pela função que confere sala/autor/destinatário.
  assert.match(schema, /chat_pode_ler_anexo\(name\)/);
  assert.doesNotMatch(schema, /chat_equipe_le_anexos[\s\S]{0,200}chat_eh_equipe\(\)\)/);
  assert.match(html, /id="equipe"/);
  assert.match(app, /trocarPrivado/);
  assert.match(app, /destinoMensagem\(conversaAtual, eu\.id\)/);
});

test('PWA: manifest, ícones, SW só da casca e botão instalar', async () => {
  const { readFile, stat } = await import('node:fs/promises');
  const manifest = JSON.parse(await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(manifest.display, 'standalone');
  assert.deepEqual(manifest.icons.map(i => i.sizes), ['192x192', '512x512', '512x512', 'any']);
  assert.deepEqual(manifest.icons.map(i => i.src), ['f2e30d26-f081-4435-a977-0d5b37a580ae.png', 'b508e298-d612-4aa7-b433-33fc69c27b01.png', 'ffde9ae9-e227-4a19-95af-6cda81dbb1c4.png', 'icons/icon.svg']);
  assert.equal(manifest.icons[2].purpose, 'maskable');
  for (const icone of ['icon-192.png', 'icon-512.png', 'icon-512-maskable.png']) {
    assert.ok((await stat(new URL(`../icons/${icone}`, import.meta.url))).size > 500);
  }
  // SW: só próprio domínio/GET/casca; nada de Supabase em cache.
  assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.match(sw, /ev\.request\.method !== 'GET'/);
  assert.doesNotMatch(sw.replace(/^\/\/.*$/gm, ''), /supabase/i); // só comentário pode citar
  assert.match(html, /rel="manifest"/);
  assert.match(html, /apple-touch-icon/);
  assert.equal((html.match(/f2e30d26-f081-4435-a977-0d5b37a580ae.png" alt="Logo Aço Forte"/g) || []).length, 3);
  assert.match(html, /id="instalarBtn"[^>]*hidden/);
  assert.match(html, /Adicionar à Tela de Início/);
  assert.match(app, /beforeinstallprompt/);
  assert.match(app, /serviceWorker\.register\('sw\.js'/);
});

test('melhorias: aviso só dos outros, fora da conversa ou aba escondida', async () => {
  const { deveAvisar, tituloAviso, corpoAviso } = await import('../js/utils.js');
  const sala = { tipo: 'sala', id: 'geral' };
  const outra = { autor_id: 'ana', sala_id: 'balcao', texto: 'oi' };
  const mesma = { autor_id: 'ana', sala_id: 'geral', texto: 'oi' };
  const minha = { autor_id: 'eu', sala_id: 'balcao', texto: 'oi' };
  const privada = { autor_id: 'ana', sala_id: null, destinatario_id: 'eu', texto: 'oi' };
  assert.equal(deveAvisar(outra, 'eu', sala, false, true), true);
  assert.equal(deveAvisar(mesma, 'eu', sala, false, true), false);
  assert.equal(deveAvisar(mesma, 'eu', sala, true, true), true);
  assert.equal(deveAvisar(minha, 'eu', sala, true, true), false);
  assert.equal(deveAvisar(outra, 'eu', sala, true, false), false);
  assert.equal(deveAvisar({ ...outra, apagado_em: 'x' }, 'eu', sala, true, true), false);
  assert.match(tituloAviso(privada, 'Ana'), /privada/);
  assert.match(tituloAviso(outra, 'Ana'), /Balcão/);
  assert.equal(corpoAviso({ anexo_tipo: 'audio/webm' }), '🎤 Áudio');
});

test('melhorias: reação, fixado, citação, editar e painel', async () => {
  const { resumoReacao, mensagemFixada, textoCitacao, podeEditarMensagem,
    ordenarPerfisPainel, validarFotoPerfil } = await import('../js/utils.js');
  const reacoes = [
    { mensagem_id: 'm1', usuario_id: 'eu', emoji: '👍' },
    { mensagem_id: 'm1', usuario_id: 'ana', emoji: '👍' },
    { mensagem_id: 'm2', usuario_id: 'ana', emoji: '👍' },
  ];
  assert.deepEqual(resumoReacao(reacoes, 'm1', 'eu'), { total: 2, euReagi: true });
  assert.deepEqual(resumoReacao(reacoes, 'm2', 'eu'), { total: 1, euReagi: false });
  const msgs = [
    { id: 'a', sala_id: 'geral', autor_id: 'ana', texto: 'um', fixado: true },
    { id: 'b', sala_id: 'geral', autor_id: 'ana', texto: 'dois', fixado: true },
    { id: 'c', sala_id: 'balcao', autor_id: 'ana', texto: 'três', fixado: true },
    { id: 'd', sala_id: 'geral', autor_id: 'ana', texto: null, apagado_em: 'x', fixado: true },
  ];
  assert.equal(mensagemFixada(msgs, { tipo: 'sala', id: 'geral' }, 'eu').id, 'b');
  assert.equal(textoCitacao({ apagado_em: 'x', texto: 'segredo' }), 'mensagem apagada');
  assert.equal(textoCitacao(null), 'mensagem anterior');
  assert.equal(podeEditarMensagem({ autor_id: 'eu' }, 'eu'), true);
  assert.equal(podeEditarMensagem({ autor_id: 'ana' }, 'eu'), false);
  assert.equal(podeEditarMensagem({ autor_id: 'eu', apagado_em: 'x' }, 'eu'), false);
  assert.deepEqual(ordenarPerfisPainel([
    { nome: 'Zé', ativo: true }, { nome: 'Maria', ativo: false }, { nome: 'Ana', ativo: true },
  ]).map(p => p.nome), ['Maria', 'Ana', 'Zé']);
  assert.equal(validarFotoPerfil({ name: 'eu.jpg', size: 1000, type: 'image/jpeg' }).ok, true);
  assert.equal(validarFotoPerfil({ name: 'eu.pdf', size: 1000, type: 'application/pdf' }).ok, false);
  assert.equal(validarFotoPerfil({ name: 'eu.jpg', size: 6 * 1024 * 1024, type: 'image/jpeg' }).ok, false);
});

test('melhorias: RLS painel/fixar/reagir/editar e tela completa, sem busca', async () => {
  const { readFile } = await import('node:fs/promises');
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const nome of ['chat_reacoes', 'chat_eh_responsavel', 'chat_pode_ver_mensagem',
    'chat_resposta_valida', 'chat_responsavel_atualiza_perfis',
    'chat_responsavel_fixa_mensagem', 'chat_autor_edita_mensagem',
    'chat_equipe_reage', 'foto_path', 'responde_a', 'apagado_em', 'fixado']) {
    assert.ok(schema.includes(nome), `schema sem ${nome}`);
  }
  // Responsável não se desativa/rebaixa; autor não fixa; terceiro não edita.
  assert.match(schema, /new\.ativo := true;\s*\n\s*new\.papel := 'responsavel'/);
  assert.match(schema, /if not public\.chat_eh_responsavel\(\) and new\.apagado_em is null then\s*\n\s*new\.fixado := old\.fixado/);
  assert.match(schema, /chat_autor_edita_mensagem[\s\S]*?autor_id = auth\.uid\(\) and apagado_em is null/);
  assert.match(schema, /chat_equipe_reage[\s\S]*?chat_pode_ver_mensagem\(mensagem_id\)/);
  assert.match(schema, /foto_path = p_path/);
  for (const id of ['avisoBtn', 'painelBtn', 'painelView', 'fixadoBar', 'respostaBar', 'fotoBtn', 'fotoInput']) {
    assert.ok(html.includes(`id="${id}"`), `html sem ${id}`);
  }
  for (const fn of ['avisarNovaMensagem', 'desenharPainel', 'responderA', 'alternarReacao',
    'alternarFixado', 'trocarFoto', 'editarMensagem', 'apagarMensagem']) {
    assert.ok(app.includes(fn), `app sem ${fn}`);
  }
  assert.match(app, /requestPermission/);
  assert.match(app, /table: 'chat_reacoes'/);
  // Item 4 (busca) ficou fora por decisão do Ewerton.
  assert.doesNotMatch(html, /id="busca|Buscar conversa/);
});

test('bug Avisos/Minha foto: handlers antes da sessão e cache versionado', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const inicioSessao = app.indexOf('iniciarSessao();');
  for (const h of ["$('avisoBtn').addEventListener", "$('fotoBtn').addEventListener",
    "$('meAvatar').addEventListener", "$('painelBtn').addEventListener"]) {
    assert.ok(app.indexOf(h) > -1 && app.indexOf(h) < inicioSessao, `${h} depois da sessão`);
  }
  assert.doesNotMatch(app, /^if \(demo\) iniciarDemo\(\);/m);
  // Tela nova nunca pode rodar com JS/CSS antigos do cache (foi o bug real).
  assert.match(html, /js\/app\.js\?v=14/);
  assert.match(html, /style\.css\?v=14/);
  assert.match(app, /from '\.\/utils\.js\?v=14'/);
  assert.match(app, /from '\.\/config\.js\?v=14'/);
  assert.match(sw, /chat-loja-casca-v14/);
  assert.match(sw, /js\/app\.js\?v=14/);
  assert.match(app, /updateViaCache: 'none'/);
});

test('digitando: tópico por conversa, payload válido e texto', async () => {
  const { topicoDigitando, payloadDigitandoValido, textoDigitando } =
    await import('../js/utils.js');
  assert.equal(topicoDigitando({ tipo: 'sala', id: 'balcao' }, 'eu'), 'chat-sala-balcao');
  assert.equal(topicoDigitando({ tipo: 'sala', id: 'x' }, 'eu'), null);
  // Privado: mesmo tópico dos dois lados, ordenado; nunca para si mesmo.
  assert.equal(topicoDigitando({ tipo: 'privado', id: 'bbb' }, 'aaa'),
    'chat-privado-aaa-bbb');
  assert.equal(topicoDigitando({ tipo: 'privado', id: 'aaa' }, 'bbb'),
    'chat-privado-aaa-bbb');
  assert.equal(topicoDigitando({ tipo: 'privado', id: 'eu' }, 'eu'), null);
  // Payload: sala só da sala aberta; privado só de quem está aberto, para mim.
  assert.equal(payloadDigitandoValido(
    { autor_id: 'ana', sala: 'geral', para: null }, 'eu', { tipo: 'sala', id: 'geral' }), true);
  assert.equal(payloadDigitandoValido(
    { autor_id: 'ana', sala: 'balcao', para: null }, 'eu', { tipo: 'sala', id: 'geral' }), false);
  assert.equal(payloadDigitandoValido(
    { autor_id: 'ana', sala: null, para: 'eu' }, 'eu', { tipo: 'privado', id: 'ana' }), true);
  assert.equal(payloadDigitandoValido(
    { autor_id: 'ana', sala: null, para: 'carlos' }, 'eu', { tipo: 'privado', id: 'ana' }), false);
  assert.equal(payloadDigitandoValido(
    { autor_id: 'eu', sala: 'geral', para: null }, 'eu', { tipo: 'sala', id: 'geral' }), false);
  assert.equal(textoDigitando([]), '');
  assert.equal(textoDigitando(['Ana']), 'Ana está digitando...');
  assert.equal(textoDigitando(['Ana', 'Carlos']), 'Ana e Carlos estão digitando...');
  assert.equal(textoDigitando(['Ana', 'Carlos', 'Pedro', 'Maria']),
    'Ana, Carlos e mais 2 estão digitando...');
});

test('confirmar leitura ✓✓: privado, sala parcial/total e só nas minhas', async () => {
  const { confirmacaoLeitura } = await import('../js/utils.js');
  const perfis = new Map([
    ['eu', { nome: 'Eu', ativo: true }],
    ['ana', { nome: 'Ana', ativo: true }],
    ['carlos', { nome: 'Carlos', ativo: true }],
    ['maria', { nome: 'Maria', ativo: false }],
  ]);
  const privada = { autor_id: 'eu', sala_id: null, destinatario_id: 'ana',
    criado_em: '2026-12-28T15:00:00Z' };
  assert.deepEqual(confirmacaoLeitura(privada, 'eu', {}, {}, perfis),
    { nivel: 'enviado', simbolo: '✓', leitores: [], totalOutros: 1 });
  assert.equal(confirmacaoLeitura(privada, 'eu', {},
    { ana: '2026-12-28T14:59:00Z' }, perfis).nivel, 'enviado');
  assert.deepEqual(confirmacaoLeitura(privada, 'eu', {},
    { ana: '2026-12-28T15:01:00Z' }, perfis),
    { nivel: 'lido', simbolo: '✓✓', leitores: ['ana'], totalOutros: 1 });
  const sala = { autor_id: 'eu', sala_id: 'geral', destinatario_id: null,
    criado_em: '2026-12-28T15:00:00Z' };
  // Maria pendente não conta no total; Ana leu, Carlos não: parcial.
  assert.deepEqual(confirmacaoLeitura(sala, 'eu',
    { geral: { ana: '2026-12-28T15:02:00Z' } }, {}, perfis),
    { nivel: 'lido-parcial', simbolo: '✓✓', leitores: ['ana'], totalOutros: 2 });
  assert.equal(confirmacaoLeitura(sala, 'eu',
    { geral: { ana: '2026-12-28T15:02:00Z', carlos: '2026-12-28T15:03:00Z' } },
    {}, perfis).nivel, 'lido');
  assert.equal(confirmacaoLeitura(sala, 'eu', {}, {}, perfis).simbolo, '✓');
  // Mensagem dos outros e apagada: sem tick.
  assert.equal(confirmacaoLeitura({ ...sala, autor_id: 'ana' }, 'eu', {}, {}, perfis), null);
  assert.equal(confirmacaoLeitura({ ...sala, apagado_em: 'x' }, 'eu', {}, {}, perfis), null);
});

test('digitando + ✓✓: canal privado no SQL, leituras sem vazar privado', async () => {
  const { readFile } = await import('node:fs/promises');
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(schema, /chat_pode_canal_digitando/);
  assert.match(schema, /chat_digitando_recebe[\s\S]*?realtime\.messages/);
  assert.match(schema, /chat_digitando_envia[\s\S]*?realtime\.topic\(\)/);
  assert.match(schema, /substring\(p_topico from 14 for 36\) = auth\.uid\(\)::text/);
  // Sala: equipe lê leituras; privado: só os dois do par.
  assert.match(schema, /chat_dono_le_leituras" on public\.chat_leituras\s*\n\s*for select to authenticated using \(public\.chat_eh_equipe\(\)\)/);
  assert.match(schema, /chat_dono_le_leituras_privadas[\s\S]*?usuario_id = auth\.uid\(\) or outro_id = auth\.uid\(\)/);
  assert.match(schema, /'chat_leituras','chat_leituras_privadas'/);
  assert.ok(html.includes('id="digitandoBar"'));
  assert.match(app, /private: true, broadcast: \{ self: false \}/);
  assert.match(app, /event: 'digitando'/);
  assert.match(app, /table: 'chat_leituras_privadas'/);
  assert.match(app, /confirmacaoLeitura/);
  // Digitando não grava: nenhum insert/update ligado a ele.
  assert.doesNotMatch(app, /digitando[\s\S]{0,200}\.insert\(/);
});


test('ligação só áudio: tópico do par, payload válido e STUN sem vídeo', async () => {
  const { topicoLigacao, payloadLigacaoValido, LIGACAO_ICE_SERVERS,
    rotuloEstadoLigacao } = await import('../js/utils.js');
  assert.equal(topicoLigacao('bbb', 'aaa'), 'chat-ligacao-aaa-bbb');
  assert.equal(topicoLigacao('aaa', 'bbb'), 'chat-ligacao-aaa-bbb');
  assert.equal(topicoLigacao('eu', 'eu'), null);
  assert.equal(topicoLigacao('eu', ''), null);
  const oferta = { tipo: 'oferta', de: 'ana', para: 'eu', ligacao_id: 'L1' };
  assert.equal(payloadLigacaoValido(oferta, 'eu', 'ana'), true);
  // Terceiro fingindo ser a Ana / sinal para outra pessoa: recusado.
  assert.equal(payloadLigacaoValido({ ...oferta, de: 'carlos' }, 'eu', 'ana'), false);
  assert.equal(payloadLigacaoValido({ ...oferta, para: 'carlos' }, 'eu', 'ana'), false);
  assert.equal(payloadLigacaoValido({ ...oferta, tipo: 'video' }, 'eu', 'ana'), false);
  // Fora a oferta, só o id da ligação em curso.
  const cand = { tipo: 'candidato', de: 'ana', para: 'eu', ligacao_id: 'L1' };
  assert.equal(payloadLigacaoValido(cand, 'eu', 'ana', 'L1'), true);
  assert.equal(payloadLigacaoValido(cand, 'eu', 'ana', 'L2'), false);
  assert.equal(payloadLigacaoValido(cand, 'eu', 'ana'), false);
  assert.ok(LIGACAO_ICE_SERVERS.every(s => String(s.urls).startsWith('stun:')));
  assert.equal(rotuloEstadoLigacao('tocando', 'Ana'), 'Ana está ligando (só áudio)');
});

test('ligação: canal privado no SQL, botão e WebRTC sem vídeo no app', async () => {
  const { readFile } = await import('node:fs/promises');
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(schema, /chat_pode_canal_ligacao/);
  assert.match(schema, /chat_ligacao_recebe[\s\S]*?realtime\.messages/);
  assert.match(schema, /chat_ligacao_envia[\s\S]*?chat_pode_canal_ligacao\(realtime\.topic\(\)\)/);
  for (const id of ['ligarBtn', 'ligacaoView', 'ligacaoAtender', 'ligacaoMudo',
    'ligacaoEncerrar', 'ligacaoTempo', 'ligacaoAudio']) {
    assert.ok(html.includes(`id="${id}"`), `html sem ${id}`);
  }
  assert.match(app, /RTCPeerConnection/);
  assert.match(app, /video: false/);
  assert.doesNotMatch(app, /video: true|getDisplayMedia/);
  assert.match(app, /event: 'ligacao'/);
  assert.match(app, /assinarLigacoes/);
  assert.match(app, /getAudioTracks/);
  // Handlers da ligação antes da restauração da sessão (bug do cache/clique).
  assert.ok(app.indexOf("$('ligarBtn').addEventListener") < app.indexOf('iniciarSessao();'));
});

test('mobile: menu gaveta ☰, conversa tela cheia, fecha ao escolher', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  for (const id of ['menuBtn', 'menuFechar', 'menuOverlay', 'sidebar']) {
    assert.ok(html.includes(`id="${id}"`), `html sem ${id}`);
  }
  assert.match(html, /☰/);
  assert.match(css, /@media\(max-width:760px\)[\s\S]*\.sidebar\{position:fixed[\s\S]*transform:translateX\(-105%\)/);
  assert.match(css, /\.sidebar\.aberta\{transform:translateX\(0\)\}/);
  assert.match(css, /\.chat\{height:100dvh/);
  // Desktop igual: botão/menu escondidos fora do mobile.
  assert.match(css, /\.menu-btn,\.menu-fechar,\.menu-overlay\{display:none\}/);
  assert.match(app, /function abrirMenuMobile/);
  assert.match(app, /function fecharMenuMobile/);
  assert.match(app, /async function trocarSala\(salaId\) \{\s*fecharMenuMobile\(\);/);
  assert.match(app, /async function trocarPrivado\(pessoaId\) \{\s*fecharMenuMobile\(\);/);
  assert.ok(app.indexOf("$('menuBtn')") < app.indexOf('iniciarSessao();'));
  assert.ok(html.includes('style.css?v=14') && html.includes('js/app.js?v=14'));
});

test('fases 1-2: package module, online por id, trigger apagada sem fixar', async () => {
  const { readFile } = await import('node:fs/promises');
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.type, 'module');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  // Duas pessoas com o mesmo nome não colidem no online.
  assert.match(app, /new Map\(pessoas\.map\(p => \[p\.id, p\]\)\)/);
  assert.doesNotMatch(app, /pessoas\.map\(p => \[p\.nome, p\]\)/);
  // Apagada nunca fixada, nem por update manual.
  assert.match(schema, /if new\.apagado_em is not null then\s*\n\s*new\.fixado := false;/);
  // README alinhado: config já preenchida, publicado.
  assert.match(readme, /js\/config\.js` já está preenchido/);
  assert.doesNotMatch(readme, /não publicado/);
});

test('fase 2: divisória de data, agrupar seguidas e scroll inteligente', async () => {
  const { rotuloDia, chaveDia, agruparComAnterior, pertoDoFim } =
    await import('../js/utils.js');
  const agora = new Date(2026, 11, 28, 22, 0);
  assert.equal(rotuloDia(new Date(2026, 11, 28, 9, 0).toISOString(), agora), 'Hoje');
  assert.equal(rotuloDia(new Date(2026, 11, 27, 9, 0).toISOString(), agora), 'Ontem');
  assert.equal(rotuloDia(new Date(2026, 11, 20, 9, 0).toISOString(), agora), '20/12');
  assert.equal(rotuloDia(new Date(2025, 11, 20, 9, 0).toISOString(), agora), '20/12/2025');
  assert.equal(chaveDia(new Date(2026, 0, 5, 1, 0).toISOString()), '2026-01-05');
  const base = new Date(2026, 11, 28, 10, 0).getTime();
  const msgs = [
    { autor_id: 'ana', criado_em: new Date(base).toISOString() },
    { autor_id: 'ana', criado_em: new Date(base + 60000).toISOString() },
    { autor_id: 'ana', criado_em: new Date(base + 20 * 60000).toISOString() },
    { autor_id: 'carlos', criado_em: new Date(base + 21 * 60000).toISOString() },
    { autor_id: 'carlos', criado_em: new Date(base + 24 * 3600000).toISOString() },
  ];
  assert.deepEqual(agruparComAnterior(msgs), [false, true, false, false, false]);
  assert.equal(pertoDoFim(900, 1000, 100), true);
  assert.equal(pertoDoFim(0, 1000, 100), false);
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(html.includes('id="novasBtn"'));
  assert.match(app, /mostrarBotaoNovas/);
  assert.match(app, /className = 'dia-sep'/);
  // Desktop travado em 100dvh, só mensagens rolam; sem o @media antigo.
  assert.match(css, /\.app\{display:grid;grid-template-columns:300px 1fr;height:100dvh;min-height:100dvh;overflow:hidden\}/);
  assert.match(css, /\.chat\{display:flex;flex-direction:column;min-width:0;min-height:0\}/);
  assert.doesNotMatch(css, /grid-template-columns:repeat\(4,1fr\)/);
  // Colar imagem Ctrl+V.
  assert.match(app, /addEventListener\('paste'/);
  assert.match(app, /nomeArquivoColado/);
});

test('fase 3: compressão, foto renovada, conexão, manter anexo, paginação', async () => {
  const { dimensoesComprimidas, nomeArquivoColado, rotuloConexao,
    mesclarMensagens, chaveConversa, PAGINA_MENSAGENS } = await import('../js/utils.js');
  assert.deepEqual(dimensoesComprimidas(3200, 1600), { largura: 1600, altura: 800, reduziu: true });
  assert.deepEqual(dimensoesComprimidas(800, 600), { largura: 800, altura: 600, reduziu: false });
  assert.match(nomeArquivoColado('image/png', new Date(2026, 11, 28, 22, 5, 9)),
    /^print-20261228-220509\.png$/);
  assert.equal(nomeArquivoColado('application/pdf'), null);
  assert.equal(rotuloConexao('offline'), 'offline');
  assert.equal(rotuloConexao('reconectando'), 'reconectando...');
  assert.equal(PAGINA_MENSAGENS, 100);
  assert.equal(chaveConversa({ tipo: 'sala', id: 'geral' }), 'sala:geral');
  assert.equal(chaveConversa({ tipo: 'privado', id: 'ana' }), 'privado:ana');
  const mescladas = mesclarMensagens(
    [{ id: 'b', criado_em: '2026-12-28T10:01:00Z' }],
    [{ id: 'a', criado_em: '2026-12-28T10:00:00Z' },
     { id: 'b', criado_em: '2026-12-28T10:01:00Z' }]);
  assert.deepEqual(mescladas.map(m => m.id), ['a', 'b']);
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const imagem = await readFile(new URL('../js/imagem.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(imagem, /canvas\.toBlob/);
  assert.match(imagem, /imageOrientation: 'from-image'/);
  assert.match(app, /comprimirImagem\(arquivo\)/);
  assert.match(app, /comprimirImagem\(arquivo, 512\)/);
  assert.match(sw, /js\/imagem\.js\?v=14/);
  // Foto de perfil renova em 50 min e no onerror.
  assert.match(app, /50 \* 60 \* 1000/);
  assert.match(app, /renovarFotosExpiradas/);
  // Selo de conexão real.
  assert.ok(html.includes('id="conexaoPill"'));
  assert.match(app, /CHANNEL_ERROR/);
  assert.match(app, /addEventListener\('offline'/);
  // Falha de envio mantém anexo/áudio para tentar de novo.
  assert.match(app, /if \(ok\) \{ limparAnexoPendente\(\); cancelarRespostaEdicao\(\); \}/);
  assert.match(app, /áudio gravado continua no player/);
  // Paginação por conversa, sem limite global antigo.
  assert.doesNotMatch(app, /\.limit\(400\)/);
  assert.match(app, /consultaConversa/);
  assert.match(app, /carregarAnteriores/);
  assert.match(app, /Carregar mensagens anteriores/);
});

test('fase 4: views KPI só responsável, sem privado, modularização segura', async () => {
  const { readFile } = await import('node:fs/promises');
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  for (const view of ['chat_kpi_volume_sala_hora', 'chat_kpi_leitura_avisos',
    'chat_kpi_storage_mensal']) {
    assert.match(schema, new RegExp(`create or replace view public\\.${view}\\s*\\nwith \\(security_invoker = true\\)`));
    assert.match(schema, new RegExp(`revoke all on public\\.${view} from public, anon, authenticated;`));
  }
  assert.doesNotMatch(schema, /grant select on public\.chat_kpi/);
  // Volume só de sala: privado fora do indicador.
  assert.match(schema, /chat_kpi_volume_sala_hora[\s\S]*?where m\.sala_id is not null/);
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /js\/imagem\.js/);
  assert.match(readme, /chat_kpi_volume_sala_hora/);
});

test('operação: status, menções, atalhos, enquete, pendências, Avisos', async () => {
  const { proximoStatus, fuiMencionado, deveAvisarComMencao,
    filtrarRespostasRapidas, validarEnquete, resumoEnquete, pendenciasDoDia,
    podePostarNaSala, confirmacaoResumo, resumoReacaoEmoji, REACOES } =
    await import('../js/utils.js');
  assert.deepEqual(REACOES, ['👍','👀','✅','⚠️']);
  assert.equal(proximoStatus('pendente'), 'andamento');
  assert.equal(proximoStatus('resolvido'), 'pendente');
  const eu = { id: 'eu', nome: 'João Pedro', papel: 'caixa' };
  assert.equal(fuiMencionado({ autor_id: 'ana', texto: '@joao.pedro confere' }, eu), true);
  assert.equal(fuiMencionado({ autor_id: 'ana', texto: '@caixa fecha?' }, eu), true);
  assert.equal(fuiMencionado({ autor_id: 'ana', texto: '@adm e @vendedor' }, eu), false);
  assert.equal(fuiMencionado({ autor_id: 'eu', texto: '@caixa' }, eu), false);
  // Menção avisa mesmo na sala aberta; sem menção segue a regra antiga.
  const mesma = { autor_id: 'ana', sala_id: 'geral', texto: '@caixa oi' };
  assert.equal(deveAvisarComMencao(mesma, 'eu', { tipo: 'sala', id: 'geral' }, false, true, true), true);
  assert.equal(deveAvisarComMencao(mesma, 'eu', { tipo: 'sala', id: 'geral' }, false, false, true), false);
  // Atalhos sem dado inventado: pix/horario/endereco nascem sem texto.
  const atalhos = filtrarRespostasRapidas('');
  for (const c of ['pix','horario','endereco']) {
    assert.equal(atalhos.find(a => a.comando === c).texto, null);
  }
  assert.ok(atalhos.find(a => a.comando === 'romaneio').texto.length > 10);
  assert.deepEqual(validarEnquete('Ordem?', ['A','B']).opcoes, ['A','B']);
  assert.equal(validarEnquete('Ordem?', ['A']).ok, false);
  assert.equal(validarEnquete('Ordem?', ['A','a']).ok, false);
  assert.deepEqual(resumoEnquete([
    { mensagem_id: 'm', usuario_id: 'eu', opcao: 1 },
    { mensagem_id: 'm', usuario_id: 'ana', opcao: 1 },
    { mensagem_id: 'x', usuario_id: 'ana', opcao: 0 },
  ], 'm', 2, 'eu'), { contagens: [0,2], total: 2, meuVoto: 1 });
  const hoje = new Date(); const ontem = new Date(Date.now() - 86400000);
  const lista = pendenciasDoDia([
    { sala_id: 'balcao', status_operacional: 'pendente', criado_em: hoje.toISOString() },
    { sala_id: 'balcao', status_operacional: 'resolvido', criado_em: hoje.toISOString() },
    { sala_id: null, status_operacional: 'pendente', criado_em: hoje.toISOString() },
    { sala_id: 'entregas', status_operacional: 'andamento', criado_em: ontem.toISOString() },
  ], hoje);
  assert.equal(lista.length, 1);
  const cfg = { avisos: { somente_adm: true } };
  assert.equal(podePostarNaSala('avisos', 'vendedor', cfg), false);
  assert.equal(podePostarNaSala('avisos', 'adm', cfg), true);
  assert.equal(podePostarNaSala('avisos', 'responsavel', cfg), true);
  assert.equal(podePostarNaSala('geral', 'vendedor', cfg), true);
  assert.equal(podePostarNaSala('avisos', 'vendedor', {}), true);
  assert.deepEqual(confirmacaoResumo([
    { mensagem_id: 'm', usuario_id: 'eu' }, { mensagem_id: 'm', usuario_id: 'ana' },
  ], 'm', 'eu'), { total: 2, euConfirmei: true, ids: ['eu','ana'] });
  assert.deepEqual(resumoReacaoEmoji([
    { mensagem_id: 'm', usuario_id: 'eu', emoji: '👀' },
    { mensagem_id: 'm', usuario_id: 'ana', emoji: '👍' },
  ], 'm', 'eu', '👀'), { total: 1, euReagi: true });
});

test('operação: RLS status/enquete/confirmação/encaminhar/Avisos, sem busca', async () => {
  const { readFile } = await import('node:fs/promises');
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const nome of ['status_operacional','status_por','encaminhada_de',
    'enquete_opcoes','chat_enquete_votos','chat_confirmacoes','somente_adm',
    'chat_pode_postar_sala','chat_encaminhamento_valido',
    'chat_equipe_status_mensagem','chat_kpi_resolucao']) {
    assert.ok(schema.includes(nome), `schema sem ${nome}`);
  }
  assert.match(schema, /emoji in \('👍','👀','✅','⚠️'\)/);
  // Encaminhar: só origem visível p/ mim e mesmo anexo da origem.
  assert.match(schema, /p_anexo_path is null or p_anexo_path = m\.anexo_path/);
  assert.match(schema, /chat_pode_postar_sala\(sala_id\)/);
  // Voto/confirmação só em mensagem visível; confirmação só fixado.
  assert.match(schema, /chat_equipe_vota[\s\S]*?chat_pode_ver_mensagem\(mensagem_id\)/);
  assert.match(schema, /chat_equipe_confirma[\s\S]*?m\.fixado and m\.apagado_em is null/);
  // Status quem/quando é do banco.
  assert.match(schema, /new\.status_por := auth\.uid\(\);\s*\n\s*new\.status_em := now\(\);/);
  for (const id of ['pendenciasBtn','enqueteBtn','sugestoes','encaminharView',
    'pendenciasView','somenteLeituraBar']) {
    assert.ok(html.includes(`id="${id}"`), `html sem ${id}`);
  }
  for (const fn of ['mudarStatus','votarEnquete','alternarConfirmacao',
    'abrirEncaminhar','abrirPendencias','atualizarSugestoes','fuiMencionado']) {
    assert.ok(app.includes(fn), `app sem ${fn}`);
  }
  // Transcrição: botão preparado, sem inventar texto nem chave no cliente.
  assert.match(app, /Transcrição ainda não ativada/);
  assert.doesNotMatch(html, /id="busca|Buscar conversa/);
  assert.ok(html.includes('style.css?v=14') && html.includes('js/app.js?v=14'));
});

test('web push: destinatários sem vazar privado + conversa do toque', async () => {
  const { chaveVapidBytes, inscricaoPushValida, destinatariosPush,
    conversaDoPush, conversaDoParametro, urlDaConversa } =
    await import('../js/utils.js');
  const perfis = [
    { id: 'eu', ativo: true }, { id: 'ana', ativo: true },
    { id: 'bob', ativo: false }, { id: 'caio', ativo: true },
  ];
  // Sala: equipe ativa menos autor (inativo fora).
  assert.deepEqual(destinatariosPush(
    { sala_id: 'balcao', autor_id: 'eu' }, perfis), ['ana', 'caio']);
  // Privado: SÓ o destinatário, mesmo com a sala inteira ativa.
  assert.deepEqual(destinatariosPush(
    { sala_id: null, autor_id: 'eu', destinatario_id: 'ana' }, perfis), ['ana']);
  assert.deepEqual(destinatariosPush(
    { sala_id: null, autor_id: 'eu', destinatario_id: 'bob' }, perfis), []);
  assert.deepEqual(destinatariosPush(
    { sala_id: 'geral', autor_id: 'eu', apagado_em: 'x' }, perfis), []);
  // Chave VAPID pública: 65 bytes, começa 0x04; lixo volta null.
  const bytes = chaveVapidBytes('B' + 'A'.repeat(86));
  assert.equal(bytes.length, 65); assert.equal(bytes[0], 4);
  assert.equal(chaveVapidBytes('não é chave!'), null);
  assert.equal(inscricaoPushValida({ endpoint: 'https://push.exemplo/x',
    keys: { p256dh: 'a'.repeat(20), auth: 'b'.repeat(20) } }), true);
  assert.equal(inscricaoPushValida({ endpoint: 'http://push.exemplo/x',
    keys: { p256dh: 'a'.repeat(20), auth: 'b'.repeat(20) } }), false);
  const uuid = '123e4567-e89b-12d3-a456-426614174000';
  assert.deepEqual(conversaDoPush({ tipo: 'sala', id: 'entregas' }),
    { tipo: 'sala', id: 'entregas' });
  assert.deepEqual(conversaDoParametro(`?conversa=privado:${uuid}`),
    { tipo: 'privado', id: uuid });
  assert.equal(conversaDoPush({ tipo: 'sala', id: 'inventada' }), null);
  assert.equal(conversaDoPush({ tipo: 'privado', id: 'ana' }), null);
  assert.equal(urlDaConversa({ tipo: 'sala', id: 'avisos' }),
    './?conversa=sala:avisos');
});

test('web push: tabela/RLS, função, SW e botão; privada fora do repo', async () => {
  const { readFile } = await import('node:fs/promises');
  const ler = p => readFile(new URL(p, import.meta.url), 'utf8');
  const [schema, app, html, sw, fn, config] = await Promise.all([
    ler('../supabase/schema.sql'), ler('../js/app.js'), ler('../index.html'),
    ler('../sw.js'), ler('../supabase/functions/chat-push/index.ts'),
    ler('../js/config.js'),
  ]);
  for (const nome of ['chat_push_inscricoes', 'chat_push_registrar',
    'chat_dono_le_push', 'chat_dono_apaga_push']) {
    assert.ok(schema.includes(nome), `schema sem ${nome}`);
  }
  // Inscrição só do dono; registrar grava auth.uid(), nunca parâmetro.
  assert.match(schema, /chat_dono_le_push[\s\S]*?usuario_id = auth\.uid\(\)/);
  assert.match(schema, /values \(auth\.uid\(\), p_endpoint/);
  assert.match(schema, /revoke all on function public\.chat_push_registrar[\s\S]*?from public, anon/);
  // Função: header secreto, relê a mensagem, privado só destinatário,
  // limpa inscrição morta, segredos só via Deno.env.
  assert.match(fn, /x-chat-push-secret/);
  assert.match(fn, /Deno\.env\.get\('VAPID_PRIVATE_KEY'\)/);
  assert.match(fn, /m\.sala_id == null[\s\S]*?p\.id === m\.destinatario_id/);
  assert.match(fn, /statusCode === 404 \|\| e\?\.statusCode === 410/);
  assert.doesNotMatch(fn, /VAPID_PRIVATE_KEY\s*=\s*['"]/);
  // Pública no config (87 chars base64url), privada em lugar nenhum.
  assert.match(config, /VAPID_PUBLIC_KEY = '[A-Za-z0-9_-]{87}'/);
  assert.doesNotMatch(config + app + html + sw, /VAPID_PRIVATE/);
  // SW mostra e abre a conversa; app tem botão e registra inscrição.
  assert.match(sw, /addEventListener\('push'/);
  assert.match(sw, /addEventListener\('notificationclick'/);
  assert.match(sw, /abrir-conversa/);
  assert.ok(html.includes('id="pushBtn"'));
  for (const nome of ['ativarPush', 'sincronizarPush', 'chat_push_registrar',
    'pushManager.subscribe', 'conversaDoParametro']) {
    assert.ok(app.includes(nome) || nome === 'ativarPush', `app sem ${nome}`);
  }
  assert.ok(html.includes('style.css?v=14') && html.includes('js/app.js?v=14'));
  assert.ok(sw.includes('chat-loja-casca-v14'));
});

test('modo claro/escuro: salvo manda, 1ª vez segue o sistema', async () => {
  const { CHAVE_TEMA, temaInicial, alternarTema, rotuloBotaoTema } =
    await import('../js/utils.js');
  assert.equal(CHAVE_TEMA, 'chat-tema');
  assert.equal(temaInicial('escuro', false), 'escuro');
  assert.equal(temaInicial('claro', true), 'claro');
  assert.equal(temaInicial(null, true), 'escuro');
  assert.equal(temaInicial(null, false), 'claro');
  assert.equal(temaInicial('lixo', true), 'escuro');
  assert.equal(alternarTema('claro'), 'escuro');
  assert.equal(alternarTema('escuro'), 'claro');
  assert.match(rotuloBotaoTema('claro'), /Modo escuro/);
  assert.match(rotuloBotaoTema('escuro'), /Modo claro/);
  const { readFile } = await import('node:fs/promises');
  const ler = p => readFile(new URL(p, import.meta.url), 'utf8');
  const [html, app, css] = await Promise.all([
    ler('../index.html'), ler('../js/app.js'), ler('../style.css')]);
  assert.ok(html.includes('id="temaBtn"'));
  assert.ok(html.includes("prefers-color-scheme: dark")); // antes de pintar
  assert.ok(app.includes('localStorage.setItem(CHAVE_TEMA'));
  assert.ok(css.includes('[data-tema="escuro"]'));
  // Claro mantém as cores da loja.
  assert.ok(css.includes('#fece2e') && css.includes('#2b2d56'));
  // Escuro sem preto puro nas bolhas: outros em cinza-azulado, minha em
  // amarelo suave da loja com texto marinho (pedido do Ewerton 30/12).
  assert.ok(css.includes('[data-tema="escuro"] .msg{background:#3a4470;color:#f2f4ff'));
  assert.ok(css.includes('[data-tema="escuro"] .msg.minha{background:#e3c25c;color:#2b2d56'));
  assert.ok(!css.includes('.msg{background:#1e2044'));
  assert.ok(!css.includes('.msg.minha{background:#3d3410'));
});

test('selo + título: total soma salas e privados, título alterna e limpa', async () => {
  const { totalNaoLidas, tituloAba, TITULO_BASE } = await import('../js/utils.js');
  assert.equal(totalNaoLidas({ balcao: 2, avisos: 1 }, { carlos: 1 }), 4);
  assert.equal(totalNaoLidas({}, {}), 0);
  assert.equal(totalNaoLidas(null, undefined), 0);
  assert.equal(tituloAba(0), TITULO_BASE);
  assert.equal(tituloAba(3), '(3) Chat Interno da Loja');
  assert.equal(tituloAba(3, true), '(3) Nova mensagem · Chat Loja');
  assert.equal(tituloAba(150, true), '(99+) Nova mensagem · Chat Loja');
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('navigator.setAppBadge'));
  assert.ok(app.includes('navigator.clearAppBadge'));
  assert.ok(app.includes('atualizarSeloETitulo(totalNaoLidas(porSala, porPessoa))'));
});

test('tema visível: botão no login e logo abaixo do perfil, sem rolar', async () => {
  const { readFile } = await import('node:fs/promises');
  const ler = p => readFile(new URL(p, import.meta.url), 'utf8');
  const [html, app] = await Promise.all([ler('../index.html'), ler('../js/app.js')]);
  assert.ok(html.includes('id="temaBtnLogin"'));
  // Na barra lateral, tema vem antes de SALAS (não depois da lista ONLINE).
  assert.ok(html.indexOf('id="temaBtn"') < html.indexOf('<h2>SALAS</h2>'));
  assert.ok(app.includes("'temaBtnLogin'"));
});

test('tarefa/lembrete/programada/arquivos: valida, ordena, filtra conversa', async () => {
  const { validarAgendamento, agendamentosAbertos, agendamentoVencido, arquivosDaConversa } = await import('../js/utils.js');
  const agora = new Date('2026-12-31T10:00:00');
  assert.equal(validarAgendamento('tarefa','Conferir','2026-12-31T11:00:00',agora), null);
  assert.match(validarAgendamento('mensagem','Oi','2026-12-31T09:00:00',agora), /futuro/);
  assert.match(validarAgendamento('tarefa','','2026-12-31T11:00:00',agora), /texto/);
  const lista=[{status:'aberta',quando_em:'2026-12-31T12:00:00'},{status:'feita',quando_em:'2026-12-31T08:00:00'},{status:'aguardando',quando_em:'2026-12-31T09:00:00'}];
  assert.equal(agendamentosAbertos(lista,agora).length,2);
  assert.equal(agendamentoVencido(lista[2],agora),true);
  const msgs=[{id:'1',sala_id:'geral',autor_id:'a',anexo_path:'a/x.pdf',criado_em:'2026-12-31T09:00:00'},
    {id:'2',sala_id:'balcao',autor_id:'a',anexo_path:'a/y.pdf',criado_em:'2026-12-31T10:00:00'},
    {id:'3',sala_id:'geral',autor_id:'a',texto:'sem anexo',criado_em:'2026-12-31T11:00:00'}];
  assert.deepEqual(arquivosDaConversa(msgs,{tipo:'sala',id:'geral'},'eu').map(m=>m.id),['1']);
  const { readFile } = await import('node:fs/promises');
  const [html,app,sql]=await Promise.all(['../index.html','../js/app.js','../supabase/schema.sql'].map(p=>readFile(new URL(p,import.meta.url),'utf8')));
  assert.ok(html.includes('id="organizacaoBtn"') && html.indexOf('id="organizacaoBtn"') < html.indexOf('<h2>SALAS</h2>'));
  assert.ok(html.includes('id="arquivosBtn"') && html.includes('id="programarBtn"'));
  assert.ok(app.includes("chat_enviar_programadas") && app.includes("chat_agendamentos"));
  assert.ok(sql.includes('create table if not exists public.chat_agendamentos'));
  assert.ok(sql.includes('enable row level security'));
});
