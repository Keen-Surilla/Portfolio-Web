import { createClient } from '@supabase/supabase-js';

// Separate Supabase project just for the public chat (never your ILOPRISAA project).
// The anon key is meant to be public: what visitors can do is limited by the Row Level Security rules in community-chat.sql.
// NEVER put a service_role key in this app.
const url = process.env.REACT_APP_CHAT_SUPABASE_URL;
const key = process.env.REACT_APP_CHAT_SUPABASE_ANON_KEY;

export const chatClient = url && key
  ? createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 10 } },
    })
  : null;