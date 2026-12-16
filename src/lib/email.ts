// The one place that sends e-mail. Transport is chosen only by environment
// variables (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM), so it can
// move from Gmail to Resend SMTP or Microsoft 365 without code changes.
// Local development without SMTP settings uses a no-delivery transport.
import nodemailer, { type Transporter } from "nodemailer";

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SendResult {
  ok: boolean;
  response: string;
}

let cached: Transporter | null = null;
let cachedDev = false;

function transport(): { t: Transporter; dev: boolean } {
  if (cached) return { t: cached, dev: cachedDev };
  const host = process.env.SMTP_HOST;
  if (!host) {
    if (process.env.VERCEL) throw new Error("SMTP_HOST is not set");
    cached = nodemailer.createTransport({ jsonTransport: true });
    cachedDev = true;
  } else {
    const port = Number(process.env.SMTP_PORT || 465);
    cached = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 20_000,
    });
  }
  return { t: cached, dev: cachedDev };
}

export function emailConfigured(): boolean {
  return !!process.env.SMTP_HOST;
}

/** Sends one message to one recipient (their own address in To). No attachments. */
export async function sendEmail(msg: OutgoingEmail): Promise<SendResult> {
  try {
    const { t, dev } = transport();
    const from = process.env.EMAIL_FROM || process.env.SMTP_USER || "lms@localhost";
    const info = await t.sendMail({ from, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html });
    if (dev) return { ok: true, response: "DEV: SMTP not configured – message NOT delivered (jsonTransport)" };
    return { ok: true, response: String(info.response ?? info.messageId ?? "accepted") };
  } catch (e) {
    return { ok: false, response: e instanceof Error ? e.message : String(e) };
  }
}
