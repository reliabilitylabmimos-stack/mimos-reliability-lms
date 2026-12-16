import { signOut } from "@/lib/auth";

// Used when a session is no longer valid (user deactivated/locked) and by the Sign out link.
export async function GET() {
  await signOut({ redirectTo: "/login" });
}
