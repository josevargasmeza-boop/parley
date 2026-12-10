/**
 * Creates personal test accounts on YOUR email, using "+" aliases so every
 * message lands in the same inbox (works with Gmail, Outlook, iCloud, Fastmail…):
 *
 *   you@gmail.com          → "Tester One"   (regular user)
 *   you+parley2@gmail.com  → "Tester Two"   (second user, for a second window)
 *   you+admin@gmail.com    → "Tester Admin" (admin role)
 *
 * Usage:
 *   npm run test-accounts -- you@gmail.com
 *   npm run test-accounts -- you@gmail.com --password "MyTestPass-2026"
 *   npm run test-accounts -- --emails a@x.com,b@x.com,c@x.com     (if your provider has no "+" aliases)
 *   npm run test-accounts -- you@gmail.com --dry-run                (preview, changes nothing)
 *
 * Accounts are created already verified (no email needed to log in).
 * Re-running is safe: existing accounts get the new password and keep their data.
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
 */
import { config } from "dotenv";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

function getClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey || url.includes("placeholder")) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local (see .env.example).");
    process.exit(1);
  }
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
let supabase: ReturnType<typeof getClient>;

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const VALUE_FLAGS = ["--password", "--emails"];
const positional = args.filter((a, i) => !a.startsWith("--") && !VALUE_FLAGS.includes(args[i - 1]));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function alias(base: string, tag: string) {
  const [local, domain] = base.split("@");
  return `${local.split("+")[0]}+${tag}@${domain}`;
}

let emails: string[];
const explicit = flag("emails");
if (explicit) {
  emails = explicit.split(",").map((e) => e.trim().toLowerCase());
} else if (positional[0]) {
  const base = positional[0].trim().toLowerCase();
  emails = [base, alias(base, "parley2"), alias(base, "admin")];
} else {
  console.error("Usage: npm run test-accounts -- you@example.com [--password <password>]");
  process.exit(1);
}
if (emails.length !== 3 || !emails.every((e) => EMAIL_RE.test(e)) || new Set(emails).size !== 3) {
  console.error("Need three different, valid email addresses.");
  process.exit(1);
}

const password = flag("password") ?? `Parley-${randomBytes(6).toString("base64url")}`;
if (password.length < 8) {
  console.error("Password must be at least 8 characters.");
  process.exit(1);
}

const accounts = [
  { email: emails[0], name: "Tester One", bio: "My main test account", role: "user" as const },
  { email: emails[1], name: "Tester Two", bio: "Second window for real-time tests", role: "user" as const },
  { email: emails[2], name: "Tester Admin", bio: "Admin test account", role: "admin" as const },
];

// ---------------------------------------------------------------------------
async function findUserId(email: string): Promise<string | null> {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const match = data.users.find((u) => u.email?.toLowerCase() === email);
    if (match) return match.id;
    if (data.users.length < 1000) return null;
  }
}

async function upsertAccount(a: (typeof accounts)[number]): Promise<string> {
  const existing = await findUserId(a.email);
  let id: string;
  if (existing) {
    const { error } = await supabase.auth.admin.updateUserById(existing, { password, email_confirm: true });
    if (error) throw new Error(`${a.email}: ${error.message}`);
    id = existing;
    console.log(`   updated  ${a.email}`);
  } else {
    const { data, error } = await supabase.auth.admin.createUser({
      email: a.email,
      password,
      email_confirm: true,
      user_metadata: { display_name: a.name },
    });
    if (error) throw new Error(`${a.email}: ${error.message}`);
    id = data.user.id;
    console.log(`   created  ${a.email}`);
  }
  const { error } = await supabase.from("profiles").update({ role: a.role }).eq("id", id);
  if (error) throw error;
  if (!existing) {
    const { error: bioError } = await supabase.from("profiles").update({ bio: a.bio }).eq("id", id);
    if (bioError) throw bioError;
  }
  return id;
}

/** Opens a DM between two users (no-op if it exists) and adds a first message if it's empty. */
async function ensureConversation(a: string, b: string, firstMessage: { from: string; body: string }) {
  const dmKey = [a, b].sort().join(":");
  let { data: conv } = await supabase.from("conversations").select("id, last_message_seq").eq("dm_key", dmKey).maybeSingle();
  if (!conv) {
    const created = await supabase.from("conversations").insert({ dm_key: dmKey }).select("id, last_message_seq").single();
    if (created.error) throw created.error;
    conv = created.data;
  }
  const { error: membersError } = await supabase
    .from("conversation_members")
    .upsert(
      [
        { conversation_id: conv.id, user_id: a },
        { conversation_id: conv.id, user_id: b },
      ],
      { onConflict: "conversation_id,user_id", ignoreDuplicates: true },
    );
  if (membersError) throw membersError;

  if (conv.last_message_seq === 0) {
    const { error } = await supabase
      .from("messages")
      .insert({ conversation_id: conv.id, sender_id: firstMessage.from, client_id: randomUUID(), body: firstMessage.body });
    if (error) throw error;
  }
}

async function main() {
  if (args.includes("--dry-run")) {
    console.log("Would create / update:");
    accounts.forEach((a) => console.log(`   ${a.name.padEnd(13)} ${a.email}  (${a.role})`));
    return;
  }
  supabase = getClient();
  console.log("→ Creating test accounts");
  const ids: string[] = [];
  for (const a of accounts) ids.push(await upsertAccount(a));

  console.log("→ Opening conversations");
  await ensureConversation(ids[0], ids[1], { from: ids[1], body: "Hi! This is Tester Two — reply from the other window 👋" });

  // If the demo seed has run, also connect you with a couple of fictional people.
  for (const email of ["maya@example.com", "liam@example.com"]) {
    const otherId = await findUserId(email);
    if (otherId) {
      await ensureConversation(ids[0], otherId, { from: otherId, body: "Welcome to Parley! Say hi anytime." });
      console.log(`   Tester One ↔ ${email}`);
    }
  }

  console.log("\n✓ Ready. All three accounts use the same password:\n");
  accounts.forEach((a) => console.log(`   ${a.name.padEnd(13)} ${a.email}`));
  console.log(`\n   Password: ${password}`);
  if (!flag("password")) console.log("   (generated — save it, or re-run with --password to set your own)");
}

main().catch((err) => {
  console.error("\n✗ Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
