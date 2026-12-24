// Supabase Edge Function: guesses what's on a plate from a photo. The app sends the photo, this asks the AI
// and sends back a list to check; nothing is logged until the person presses save. The photo is never stored here.
// The AI key lives only in Supabase's secrets, never in the app or the repo:
//   GEMINI_API_KEY    the key, from a Google project with billing on (UK users must be on the paid service)
//   FOOD_PHOTO_USERS  who may use it: sign-in emails separated by commas, or "all". Empty means nobody.
//   GEMINI_MODEL      optional, to try another model
// Verify JWT is off at the gateway because the sign-in is checked here.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { ask } from './gemini.ts';   // the only file that knows which AI it is
import { clean } from './clean.ts';

const DAY_MAX = 5, MONTH_MAX = 400, MAX_B64 = 1_500_000;
const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')!,
  { auth: { persistSession: false } }
);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } });
const isJpeg = (s: unknown): s is string => typeof s === 'string' && s.startsWith('/9j/') && s.length <= MAX_B64 && /^[A-Za-z0-9+/]+=*$/.test(s);

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ code: 'bad' }, 405);
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await db.auth.getUser(token).catch(() => ({ data: { user: null } }));
  if (!user) return json({ code: 'signin' }, 401);

  const key = Deno.env.get('GEMINI_API_KEY')?.trim();
  const who = (Deno.env.get('FOOD_PHOTO_USERS') ?? '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  const allowed = !!key && (who.includes('all') || (!!user.email_confirmed_at && who.includes((user.email ?? '').toLowerCase())));
  const body = await req.json().catch(() => null);
  if (body?.check) return json({ on: allowed });
  if (!allowed) return json({ code: 'off' }, 403);

  // Google's terms: 18 and over only
  const { data: b } = await db.from('body_profiles').select('age').eq('user_id', user.id).maybeSingle();
  if (!(Number(b?.age) >= 18)) return json({ code: 'age' }, 403);

  if (!isJpeg(body?.photo) || (body.left != null && !isJpeg(body.left))) return json({ code: 'photo' }, 400);
  const { data: left, error } = await db.rpc('food_photo_take', { p_user: user.id, p_day_max: DAY_MAX, p_month_max: MONTH_MAX });
  if (error) { console.error(error.message); return json({ code: 'error' }, 500); }
  if (left < 0) return json({ code: left === -1 ? 'day' : 'month' }, 429);
  try {
    const raw = await ask(key!, Deno.env.get('GEMINI_MODEL')?.trim(), body.photo, body.left ?? null, String(body.note ?? '').slice(0, 300));
    return json({ ...clean(raw), left });
  } catch (e) {
    console.error('estimate failed', (e as Error).message);   // status only: never the photo or the key
    await db.rpc('food_photo_return', { p_user: user.id });
    return json({ code: 'ai' }, 502);
  }
});
