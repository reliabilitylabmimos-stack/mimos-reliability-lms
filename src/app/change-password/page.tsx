import Link from "next/link";
import { Card } from "@/components/ui";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";
import { requireUser } from "@/lib/session";
import { ChangePasswordForm } from "./form";

export default async function ChangePasswordPage() {
  const me = await requireUser("TECHNICIAN", { allowPasswordChange: true });
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <h1 className="mb-2 text-xl font-semibold">Change password</h1>
        {me.mustChangePassword && (
          <p className="mb-4 text-sm text-muted-foreground">You must set your own password before using the LMS.</p>
        )}
        <p className="mb-4 text-sm text-muted-foreground">
          At least {MIN_PASSWORD_LENGTH} characters, with letters and numbers, not containing your username.
        </p>
        <ChangePasswordForm />
        {!me.mustChangePassword && (
          <Link href="/" className="mt-4 block text-sm text-primary">
            Cancel
          </Link>
        )}
      </Card>
    </main>
  );
}
