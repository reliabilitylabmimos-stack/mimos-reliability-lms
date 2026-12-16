import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { callbackUrl } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">MIMOS Internal Use Only</p>
        <h1 className="mb-6 text-xl font-semibold">Reliability Lab – LMS</h1>
        <LoginForm callbackUrl={callbackUrl ?? "/"} />
      </Card>
    </main>
  );
}
