import type { Metadata } from "next";
import { ProfilePageClient } from "@/components/auth/ProfilePageClient";

export const metadata: Metadata = {
  title: "Profile — System Sketch",
  description: "Manage your System Sketch display name and account password.",
};

export default function ProfilePage() {
  return <ProfilePageClient />;
}
