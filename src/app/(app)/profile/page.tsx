import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { ProfileForm } from "@/features/profile/components/profile-form";
import { BlockedUsers } from "@/features/moderation/components/blocked-users";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
        <PageHeader title="Your profile" description="This is how other people see you on Parley." />
        <ProfileForm />
        <BlockedUsers />
      </div>
    </div>
  );
}
