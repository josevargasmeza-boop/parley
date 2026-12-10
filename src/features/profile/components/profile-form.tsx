"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { PremiumBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Card } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { useSession } from "@/features/auth/session-context";
import { getErrorMessage } from "@/lib/utils";
import { useMyProfile, useUpdateProfile } from "../hooks";
import { AVATAR_RULES, BIO_MAX, NAME_MAX, formatBytes, validateImageFile } from "../validation";

export function ProfileForm() {
  const { email } = useSession();
  const { data: profile } = useMyProfile();
  const update = useUpdateProfile();

  const [displayName, setDisplayName] = useState(profile?.display_name ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name);
      setBio(profile.bio ?? "");
    }
  }, [profile]);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!profile) return null;

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    const problem = validateImageFile(picked, AVATAR_RULES);
    setFileError(problem);
    if (!problem) {
      setFile(picked);
      setRemoveAvatar(false);
    }
  }

  const avatarSrc = preview ?? (removeAvatar ? null : profile.avatar_url);
  const nameError = displayName.trim().length === 0 ? "Name is required" : null;
  const dirty =
    displayName.trim() !== profile.display_name || (bio.trim() || null) !== (profile.bio ?? null) || !!file || removeAvatar;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (nameError) return;
    try {
      await update.mutateAsync({ displayName, bio, avatarFile: file, removeAvatar });
      setFile(null);
      setRemoveAvatar(false);
      toast.success("Profile saved");
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not save your profile"));
    }
  }

  return (
    <Card className="p-5 sm:p-6">
      <form onSubmit={onSubmit} className="space-y-6">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
          <div className="relative">
            <Avatar name={displayName || profile.display_name} src={avatarSrc} size="xl" />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="absolute right-0 bottom-0 flex size-9 items-center justify-center rounded-full bg-brand text-brand-fg shadow-md ring-4 ring-surface transition-transform hover:scale-105"
              aria-label="Upload a new photo"
            >
              <Camera className="size-4" />
            </button>
            <input ref={inputRef} type="file" accept={AVATAR_RULES.types.join(",")} className="hidden" onChange={onPick} />
          </div>
          <div className="text-center sm:text-left">
            <div className="flex items-center justify-center gap-2 sm:justify-start">
              <p className="text-lg font-semibold">{profile.display_name}</p>
              {profile.is_premium ? <PremiumBadge /> : null}
            </div>
            <p className="text-sm text-muted-fg">{email}</p>
            <p className="mt-1 text-xs text-muted-fg">JPG, PNG or WebP · max {formatBytes(AVATAR_RULES.maxBytes)}</p>
            {fileError ? (
              <p className="mt-1 text-xs text-danger" role="alert">
                {fileError}
              </p>
            ) : null}
            {(profile.avatar_url || file) && !removeAvatar ? (
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setRemoveAvatar(true);
                }}
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted-fg hover:text-danger"
              >
                <Trash2 className="size-3.5" /> Remove photo
              </button>
            ) : null}
          </div>
        </div>

        <Field label="Display name" htmlFor="displayName" error={displayName.length > 0 ? null : nameError}>
          <Input id="displayName" value={displayName} maxLength={NAME_MAX} onChange={(e) => setDisplayName(e.target.value)} />
        </Field>

        <Field label="About you" htmlFor="bio" hint={`${bio.length}/${BIO_MAX} — a short line others see in Explore.`}>
          <Textarea
            id="bio"
            value={bio}
            maxLength={BIO_MAX}
            rows={3}
            placeholder="Product designer in Lisbon · always up for coffee"
            onChange={(e) => setBio(e.target.value)}
          />
        </Field>

        <div className="flex justify-end">
          <Button type="submit" loading={update.isPending} disabled={!dirty || !!nameError}>
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}
