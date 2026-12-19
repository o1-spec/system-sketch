import type { Metadata } from "next";
import { ProfilePageClient } from "@/components/auth/ProfilePageClient";

export const metadata: Metadata = {
  title: "Account Profile",
  description: "Manage your System Sketch display name and account password.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function ProfilePage() {
  return <ProfilePageClient />;
}
