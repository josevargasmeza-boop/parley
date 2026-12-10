"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useSession } from "@/features/auth/session-context";
import type { Profile } from "@/types/domain";
import { fetchProfile, updateProfile, uploadAvatar } from "./api";

export const profileKeys = {
  me: ["profile", "me"] as const,
};

export function useMyProfile(initialData?: Profile | null) {
  const { userId } = useSession();
  return useQuery({
    queryKey: profileKeys.me,
    queryFn: () => fetchProfile(getSupabaseBrowserClient(), userId),
    initialData: initialData ?? undefined,
  });
}

export function useUpdateProfile() {
  const { userId } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { displayName: string; bio: string; avatarFile?: File | null; removeAvatar?: boolean }) => {
      const supabase = getSupabaseBrowserClient();
      let avatarUrl: string | null | undefined;
      if (input.avatarFile) avatarUrl = await uploadAvatar(supabase, userId, input.avatarFile);
      else if (input.removeAvatar) avatarUrl = null;

      return updateProfile(supabase, userId, {
        display_name: input.displayName.trim(),
        bio: input.bio.trim() || null,
        ...(avatarUrl !== undefined ? { avatar_url: avatarUrl } : {}),
      });
    },
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKeys.me, profile);
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["explore"] });
    },
  });
}
