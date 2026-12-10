import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/domain";
import { AVATAR_RULES, extensionFor, validateImageFile } from "./validation";

export async function fetchProfile(supabase: TypedSupabaseClient, userId: string): Promise<Profile> {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).single();
  if (error) throw error;
  return data;
}

export async function updateProfile(
  supabase: TypedSupabaseClient,
  userId: string,
  patch: { display_name?: string; bio?: string | null; avatar_url?: string | null },
): Promise<Profile> {
  const { data, error } = await supabase.from("profiles").update(patch).eq("id", userId).select("*").single();
  if (error) throw error;
  return data;
}

/** Uploads to avatars/<userId>/<timestamp>.<ext> and returns the public URL. */
export async function uploadAvatar(supabase: TypedSupabaseClient, userId: string, file: File): Promise<string> {
  const problem = validateImageFile(file, AVATAR_RULES);
  if (problem) throw new Error(problem);

  const path = `${userId}/${Date.now()}.${extensionFor(file)}`;
  const { error } = await supabase.storage.from("avatars").upload(path, file, {
    contentType: file.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;

  return supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
}
