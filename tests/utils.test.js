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
  // Nenhuma policy de update/delete em chat_perfis para o usuário se ativar.
  assert.doesNotMatch(schema, /on public\.chat_perfis\s*\n\s*for (update|delete)/);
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
