// Copie para config.js e preencha com os dados públicos do projeto Supabase.
// A chave publishable/anon pode ficar no frontend; quem protege os dados é o RLS.
// NUNCA coloque service_role/secret aqui.
export const SUPABASE_URL = 'https://SEU-PROJETO.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'SUA_CHAVE_PUBLISHABLE_OU_ANON';
export const VAPID_PUBLIC_KEY = 'SUA_CHAVE_PUBLICA_VAPID'; // a privada só como secret da Edge Function
