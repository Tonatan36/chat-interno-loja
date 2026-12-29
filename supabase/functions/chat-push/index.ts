// Edge Function chat-push — Web Push do Chat Interno da Loja.
//
// Disparo: Database Webhook em public.chat_mensagens (INSERT) chamando
// esta função com o header x-chat-push-secret. Sem esse header igual ao
// secret CHAT_PUSH_WEBHOOK_SECRET, nada é enviado (verify_jwt desligado
// porque webhook do banco não manda JWT de usuário).
//
// Secrets (Edge Functions > Secrets, NUNCA no Git/chat):
//   VAPID_PUBLIC_KEY        mesma chave pública de js/config.js
//   VAPID_PRIVATE_KEY       chave privada do par (só aqui)
//   VAPID_SUBJECT           mailto:seu-email ou https://tonatan36.github.io/chat-interno-loja/
//   CHAT_PUSH_WEBHOOK_SECRET  texto longo inventado por você (o mesmo
//                             header configurado no webhook)
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY o Supabase injeta sozinho.
//
// Quem recebe: privado SÓ o destinatário; sala = equipe ativa menos o
// autor; menção @nome/@setor só muda o título de quem foi mencionado.
// A mensagem é relida do banco pelo id (o corpo do webhook não é fonte
// de verdade) e inscrição morta (404/410) é apagada.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const SALAS: Record<string, string> = {
  geral: 'Geral', balcao: 'Balcão', entregas: 'Entregas', avisos: 'Avisos',
};

function slugNome(nome: string): string {
  return String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
}
function mencoes(texto: string): string[] {
  return [...String(texto || '').matchAll(/(?:^|\s)@([a-z0-9.]+)/gi)]
    .map((m) => slugNome(m[1])).filter(Boolean);
}
function foiMencionado(m: any, perfil: any): boolean {
  if (!m?.texto || !perfil || m.autor_id === perfil.id) return false;
  const ms = mencoes(m.texto);
  if (ms.includes(slugNome(perfil.nome))) return true;
  if (ms.includes(perfil.papel)) return true;
  return ms.includes('entregas')
    && ['vendedor', 'suporte', 'responsavel'].includes(perfil.papel);
}
function corpo(m: any): string {
  if (m.texto) return String(m.texto).slice(0, 120);
  if (String(m.anexo_tipo || '').startsWith('audio/')) return '🎤 Áudio';
  if (m.anexo_nome) return `📎 ${m.anexo_nome}`;
  return 'Nova mensagem';
}
function iguais(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}
const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), {
    status, headers: { 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ erro: 'só POST' }, 405);
  const segredo = Deno.env.get('CHAT_PUSH_WEBHOOK_SECRET') || '';
  if (!iguais(req.headers.get('x-chat-push-secret') || '', segredo)) {
    return json({ erro: 'não autorizado' }, 401);
  }
  const vapidPublica = Deno.env.get('VAPID_PUBLIC_KEY') || '';
  const vapidPrivada = Deno.env.get('VAPID_PRIVATE_KEY') || '';
  const vapidSubject = Deno.env.get('VAPID_SUBJECT')
    || 'https://tonatan36.github.io/chat-interno-loja/';
  if (!vapidPublica || !vapidPrivada) {
    return json({ erro: 'secrets VAPID não configurados' }, 500);
  }

  let payload: any = {};
  try { payload = await req.json(); } catch { /* corpo vazio */ }
  if (payload?.teste === true) return json({ ok: true, teste: true });

  const mensagemId = payload?.record?.id || payload?.mensagem_id;
  if (!mensagemId) return json({ erro: 'sem id da mensagem' }, 400);

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const { data: m } = await supabase.from('chat_mensagens')
    .select('*').eq('id', mensagemId).maybeSingle();
  if (!m || m.apagado_em) return json({ ok: true, enviados: 0 });

  const { data: perfis } = await supabase.from('chat_perfis')
    .select('id, nome, papel, ativo').eq('ativo', true);
  const ativos = perfis || [];
  const autor = ativos.find((p: any) => p.id === m.autor_id);
  const nomeAutor = autor?.nome || 'Equipe';

  // Privado: SÓ o destinatário. Sala: equipe ativa menos o autor.
  const destinatarios = m.sala_id == null
    ? ativos.filter((p: any) => p.id === m.destinatario_id)
    : ativos.filter((p: any) => p.id !== m.autor_id);
  if (!destinatarios.length) return json({ ok: true, enviados: 0 });

  const { data: inscricoes } = await supabase
    .from('chat_push_inscricoes').select('*')
    .in('usuario_id', destinatarios.map((p: any) => p.id));
  if (!inscricoes?.length) return json({ ok: true, enviados: 0 });

  webpush.setVapidDetails(vapidSubject, vapidPublica, vapidPrivada);
  const conversa = m.sala_id == null
    ? { tipo: 'privado', id: m.autor_id }
    : { tipo: 'sala', id: m.sala_id };
  let enviados = 0;
  for (const insc of inscricoes) {
    const dono = destinatarios.find((p: any) => p.id === insc.usuario_id);
    const mencionado = foiMencionado(m, dono);
    const titulo = (mencionado ? '📣 Mencionou você · ' : '')
      + (m.sala_id == null
        ? `🔒 ${nomeAutor} mandou mensagem privada`
        : `${nomeAutor} em # ${SALAS[m.sala_id] || 'Chat da Loja'}`);
    try {
      await webpush.sendNotification(
        { endpoint: insc.endpoint,
          keys: { p256dh: insc.p256dh, auth: insc.auth } },
        JSON.stringify({
          titulo, corpo: corpo(m), tag: `chat-${m.id}`,
          conversa, url: `./?conversa=${conversa.tipo}:${conversa.id}`,
        }),
        { TTL: 3600 },
      );
      enviados++;
    } catch (e: any) {
      // Aparelho desinscreveu/expirou: limpa p/ não tentar de novo.
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await supabase.from('chat_push_inscricoes')
          .delete().eq('id', insc.id);
      }
    }
  }
  return json({ ok: true, enviados });
});
