"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchExploreProfiles, startConversation } from "./api";

export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export function useExploreProfiles(search: string) {
  const term = useDebouncedValue(search.trim());
  return useQuery({
    queryKey: ["explore", term],
    queryFn: () => fetchExploreProfiles(getSupabaseBrowserClient(), term),
    placeholderData: keepPreviousData,
  });
}

export function useStartConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (otherUserId: string) => startConversation(getSupabaseBrowserClient(), otherUserId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["explore"] });
    },
  });
}
