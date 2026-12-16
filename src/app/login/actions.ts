"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { signIn } from "@/lib/auth";

export interface LoginState {
  error?: string;
}

function safeCallback(url: FormDataEntryValue | null): string {
  const s = typeof url === "string" ? url : "";
  // only same-site relative paths
  return s.startsWith("/") && !s.startsWith("//") ? s : "/";
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  try {
    await signIn("credentials", {
      username: formData.get("username"),
      password: formData.get("password"),
      redirectTo: safeCallback(formData.get("callbackUrl")),
    });
    return {};
  } catch (e) {
    if (e instanceof CredentialsSignin && e.code === "locked")
      return { error: "This account is locked after too many failed attempts. Ask the Admin to unlock it." };
    if (e instanceof AuthError) return { error: "Wrong username or password." };
    throw e; // includes the redirect on success
  }
}
