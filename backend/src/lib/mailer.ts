import nodemailer from "nodemailer";

/**
 * Newsletter campaign mail via SMTP (nodemailer).
 * Configured only when SMTP_HOST + SMTP_USER + SMTP_PASS are set.
 * When not configured the campaign is stored as "queued" — never
 * reported as sent. See README-production.md for env checklist.
 */
export function smtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function transporter() {
  const port = Number(process.env.SMTP_PORT ?? 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number.isFinite(port) ? port : 587,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

const escapeHtml = (v: string): string =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface CampaignSendResult {
  sent: number;
  failed: number;
  firstError: string | null;
}

/** Send one campaign to all recipients, one message each (no CC leak). */
export async function sendCampaignMail(
  subject: string,
  body: string,
  recipients: string[],
): Promise<CampaignSendResult> {
  const from = process.env.MAIL_FROM || process.env.SMTP_USER || "Fabriklo";
  const tx = transporter();
  const html = body
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  let sent = 0;
  let failed = 0;
  let firstError: string | null = null;
  for (const to of recipients) {
    try {
      await tx.sendMail({ from, to, subject, text: body, html });
      sent += 1;
    } catch (err) {
      failed += 1;
      if (!firstError) firstError = err instanceof Error ? err.message : String(err);
    }
  }
  return { sent, failed, firstError };
}
