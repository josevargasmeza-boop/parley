/**
 * Seeds the demo: 6 fictional people, the demo account visitors log in with,
 * an admin, realistic conversations over the last two weeks, and one open
 * report so the moderation queue has something to review.
 *
 *   npm run seed            (reads .env.local)
 *
 * Safe to re-run: it deletes the previous demo accounts (by email) first, which
 * also resets every conversation they were in. All data is fictional and uses
 * the reserved example.com domain.
 */
import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "../src/lib/demo";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (see .env.example).");
  process.exit(1);
}

const supabase = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

type Person = { key: string; email: string; name: string; bio: string; premium?: boolean; role?: "admin" };

const people: Person[] = [
  { key: "alex", email: DEMO_ACCOUNTS.user.email, name: DEMO_ACCOUNTS.user.name, bio: "Product designer · coffee first, pixels second", premium: true },
  { key: "maya", email: DEMO_ACCOUNTS.friend.email, name: DEMO_ACCOUNTS.friend.name, bio: "Illustrator in Lisbon · cats, ramen & sketchbooks", premium: true },
  { key: "liam", email: "liam@example.com", name: "Liam O'Connor", bio: "Backend engineer. Weekend climber, weekday debugger." },
  { key: "sofia", email: "sofia@example.com", name: "Sofía Martínez", bio: "Photographer chasing golden hour 📷" },
  { key: "noah", email: "noah@example.com", name: "Noah Williams", bio: "Startup founder. Running on espresso and optimism.", premium: true },
  { key: "priya", email: "priya@example.com", name: "Priya Patel", bio: "Data scientist & amateur baker 🍰" },
  { key: "ethan", email: "ethan@example.com", name: "Ethan Brooks", bio: "Music producer from Austin. Always looking for collabs." },
  { key: "admin", email: DEMO_ACCOUNTS.admin.email, name: DEMO_ACCOUNTS.admin.name, bio: "Keeping Parley friendly.", role: "admin" },
];

/** [from, text, minutesAgo] — conversations read top to bottom. */
type Line = [string, string, number];
const H = 60;
const D = 24 * H;

const conversations: { a: string; b: string; lines: Line[]; readBy?: Record<string, "all" | number> }[] = [
  {
    a: "alex",
    b: "maya",
    lines: [
      ["maya", "Hey Alex! Are we still on for dinner this week?", 2 * D + 40],
      ["alex", "Yes! Thursday works best for me", 2 * D + 32],
      ["maya", "Thursday it is. Any cuisine you're craving?", 2 * D + 30],
      ["alex", "Ramen. Definitely ramen.", 2 * D + 25],
      ["maya", "Found a new place near the river — the reviews are great", 3 * H],
      ["maya", "They open at 6:30, should we do 7?", 3 * H - 2],
      ["alex", "Perfect, see you at 7 then! 🍜", 2 * H],
      ["maya", "Also — I finished the poster sketches, want a sneak peek tomorrow?", 12],
      ["maya", "No pressure, just excited 😄", 11],
    ],
    readBy: { alex: 7 }, // Alex has 2 unread from Maya
  },
  {
    a: "alex",
    b: "liam",
    lines: [
      ["liam", "Quick one: did the staging deploy go through on your side?", 5 * D],
      ["alex", "It did — the new onboarding flow is live there", 5 * D - 20],
      ["liam", "Nice. I'll run the load tests tonight", 5 * D - 18],
      ["alex", "Sent you the updated Figma link for the settings page", 6 * H],
      ["liam", "Got it, looks clean. Shipping the API changes tomorrow 🚀", 5 * H],
    ],
  },
  {
    a: "alex",
    b: "sofia",
    lines: [
      ["sofia", "I edited the photos from Saturday's shoot", 1 * D + 3 * H],
      ["alex", "Can't wait to see them!", 1 * D + 2 * H],
      ["sofia", "The sunset ones came out amazing — sending the folder tonight", 45],
    ],
    readBy: { alex: 2 },
  },
  {
    a: "alex",
    b: "noah",
    lines: [
      ["noah", "Thanks again for the intro to the design studio", 3 * D],
      ["alex", "Of course! Let me know how the call goes", 3 * D - 30],
      ["noah", "Went great. They're sending a proposal on Monday", 2 * D],
      ["alex", "Love to hear it 🙌", 2 * D - 10],
    ],
  },
  {
    a: "alex",
    b: "priya",
    lines: [
      ["priya", "Is the 3pm still good for the dashboard review?", 4 * D],
      ["alex", "Can we move it to 4? Back-to-back until then", 4 * D - 15],
      ["priya", "Sure, 4 works 👍", 4 * D - 14],
    ],
  },
  {
    a: "maya",
    b: "sofia",
    lines: [
      ["sofia", "Coffee on Sunday?", 2 * D],
      ["maya", "Always. The usual place?", 2 * D - 5],
      ["sofia", "Yes! 10am", 2 * D - 4],
    ],
  },
  {
    a: "priya",
    b: "ethan",
    lines: [
      ["ethan", "Hey, I saw your profile — want to collab on a track?", 6 * D],
      ["priya", "Thanks, but I'm not really a musician 😅", 6 * D - 30],
      ["ethan", "Come on, everyone can make music. Send me your number", 6 * D - 25],
      ["ethan", "Hello??", 5 * D],
      ["ethan", "Why are you ignoring me", 5 * D - 1],
      ["priya", "Please stop messaging me.", 5 * D - 2],
    ],
  },
];

/** Background chatter spread over 14 days so the admin chart has a shape. */
const smallTalk = [
  "Morning! ☀️",
  "Did you see the game last night?",
  "Sending the notes now",
  "Haha that's amazing",
  "Let's sync after lunch",
  "Running 5 minutes late, sorry!",
  "That works for me",
  "Can you review my PR when you get a sec?",
  "🎉🎉🎉",
  "Grabbing coffee, want anything?",
  "Talk soon!",
  "Good call",
];

function minutesAgo(m: number) {
  return new Date(Date.now() - m * 60_000).toISOString();
}

let rng = 42;
function rand() {
  rng = (rng * 1103515245 + 12345) & 0x7fffffff;
  return rng / 0x7fffffff;
}

async function deleteExistingDemoUsers() {
  const emails = new Set(people.map((p) => p.email));
  const deleted: string[] = [];
  let page = 1;
  for (;;) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email && emails.has(user.email)) {
        const { error: delError } = await supabase.auth.admin.deleteUser(user.id);
        if (delError) throw delError;
        deleted.push(user.id);
      }
    }
    if (data.users.length < 1000) break;
    page++;
  }
  // Deleting users cascades their messages and memberships; remove their now-empty DMs too.
  for (const id of deleted) {
    const { error } = await supabase.from("conversations").delete().like("dm_key", `%${id}%`);
    if (error) throw error;
  }
}

async function main() {
  console.log("→ Removing previous demo data");
  await deleteExistingDemoUsers();

  console.log("→ Creating users");
  const ids: Record<string, string> = {};
  for (const [i, p] of people.entries()) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: p.email,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: p.name },
    });
    if (error) throw new Error(`${p.email}: ${error.message}`);
    ids[p.key] = data.user.id;

    const { error: profileError } = await supabase
      .from("profiles")
      .update({
        display_name: p.name,
        bio: p.bio,
        role: p.role ?? "user",
        is_premium: !!p.premium,
        premium_since: p.premium ? minutesAgo(20 * D) : null,
        created_at: minutesAgo((30 - i * 3) * D + Math.round(rand() * D)),
      })
      .eq("id", data.user.id);
    if (profileError) throw profileError;
    console.log(`   ${p.name.padEnd(16)} ${p.email}`);
  }

  console.log("→ Creating conversations");
  const convIds: Record<string, string> = {};

  // Build every message first, then insert in chronological order so `seq` follows time.
  const pending: { conv: string; from: string; body: string; at: number }[] = [];

  async function ensureConversation(a: string, b: string) {
    const key = [ids[a], ids[b]].sort().join(":");
    if (convIds[key]) return convIds[key];
    const { data, error } = await supabase.from("conversations").insert({ dm_key: key }).select("id").single();
    if (error) throw error;
    const { error: memberError } = await supabase.from("conversation_members").insert([
      { conversation_id: data.id, user_id: ids[a] },
      { conversation_id: data.id, user_id: ids[b] },
    ]);
    if (memberError) throw memberError;
    convIds[key] = data.id;
    return data.id;
  }

  for (const c of conversations) {
    const conv = await ensureConversation(c.a, c.b);
    for (const [from, body, ago] of c.lines) pending.push({ conv, from, body, at: ago });
  }

  const chatterPairs: [string, string][] = [
    ["maya", "liam"],
    ["liam", "noah"],
    ["sofia", "priya"],
    ["noah", "priya"],
    ["liam", "sofia"],
  ];
  for (const [a, b] of chatterPairs) {
    const conv = await ensureConversation(a, b);
    for (let day = 13; day >= 0; day--) {
      const count = Math.floor(rand() * 7) + (day % 7 === 5 ? 1 : 3);
      for (let k = 0; k < count; k++) {
        pending.push({
          conv,
          from: rand() > 0.5 ? a : b,
          body: smallTalk[Math.floor(rand() * smallTalk.length)],
          at: day * D + Math.floor(rand() * 10 * H) + 2 * H,
        });
      }
    }
  }

  pending.sort((x, y) => y.at - x.at); // oldest first
  const rows = pending.map((m) => ({
    conversation_id: m.conv,
    sender_id: ids[m.from],
    client_id: randomUUID(),
    body: m.body,
    created_at: minutesAgo(m.at),
  }));
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabase.from("messages").insert(rows.slice(i, i + 200));
    if (error) throw error;
  }
  console.log(`   ${Object.keys(convIds).length} conversations, ${rows.length} messages`);

  console.log("→ Setting read receipts");
  const { data: convs, error: convError } = await supabase.from("conversations").select("id, last_message_seq").in("id", Object.values(convIds));
  if (convError) throw convError;
  for (const conv of convs) {
    const scripted = conversations.find((c) => convIds[[ids[c.a], ids[c.b]].sort().join(":")] === conv.id);
    const { data: msgs } = await supabase.from("messages").select("seq").eq("conversation_id", conv.id).order("seq");
    const seqs = (msgs ?? []).map((m) => m.seq);
    for (const key of scripted ? [scripted.a, scripted.b] : []) {
      const rule = scripted?.readBy?.[key];
      const readUpTo = typeof rule === "number" ? (seqs[rule - 1] ?? 0) : conv.last_message_seq;
      await supabase
        .from("conversation_members")
        .update({ last_read_seq: readUpTo, last_delivered_seq: conv.last_message_seq })
        .eq("conversation_id", conv.id)
        .eq("user_id", ids[key]);
    }
    if (!scripted) {
      await supabase
        .from("conversation_members")
        .update({ last_read_seq: conv.last_message_seq, last_delivered_seq: conv.last_message_seq })
        .eq("conversation_id", conv.id);
    }
  }

  console.log("→ Filing a sample report");
  const reported = convIds[[ids.priya, ids.ethan].sort().join(":")];
  const { error: reportError } = await supabase.from("reports").insert({
    reporter_id: ids.priya,
    reported_user_id: ids.ethan,
    conversation_id: reported,
    reason: "harassment",
    details: "Kept asking for my phone number after I said no.",
  });
  if (reportError) throw reportError;

  console.log("\n✓ Demo data ready. Sign in with:");
  for (const account of Object.values(DEMO_ACCOUNTS)) console.log(`   ${account.label.padEnd(12)} ${account.email} / ${DEMO_PASSWORD}`);
}

main().catch((err) => {
  console.error("\n✗ Seed failed:", err.message ?? err);
  process.exit(1);
});
