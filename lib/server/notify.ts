// Sends a notification email about a request from a customer to the team (Abhishek and Vedant), plus any
// extra addresses in NOTIFY_EMAIL (comma-separated).
// Tries, in order: the Gmail mailbox set up for sign-in links (SMTP), Resend (RESEND_API_KEY), then FormSubmit
// (free, no key; it sends one "Activate form" email the first time, and after that click every request arrives).
import nodemailer from "nodemailer";
import { config } from "./config";

const TEAM = ["iamabhirathi@gmail.com", "cavedantsomani@gmail.com"];
const TO_LIST = [...new Set([...TEAM, ...(process.env.NOTIFY_EMAIL || "").split(",")].map((x) => x.trim().toLowerCase()).filter(Boolean))];
const TO = TO_LIST.join(", ");

export async function notify(opts: { subject: string; fields: Record<string, string>; replyTo?: string; origin: string }): Promise<boolean> {
  const lines = Object.entries(opts.fields).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
  // The sign-in mailbox (Gmail app password), when it is set up, sends it straight away.
  try {
    const c = await config();
    if (c.smtpUser && c.smtpPass) {
      const esc = (x: string) => x.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
      const rows = Object.entries(opts.fields).filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#78716c;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;color:#1c1917">${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("");
      // Time-boxed: a mailbox that doesn't answer must not hold up the request (the form showed "Could not send").
      const t = nodemailer.createTransport({ host: c.smtpHost, port: 465, secure: true, auth: { user: c.smtpUser, pass: c.smtpPass }, connectionTimeout: 6000, greetingTimeout: 6000, socketTimeout: 8000 });
      await t.sendMail({ from: c.smtpFrom || `Sankhya OS <${c.smtpUser}>`, to: TO, subject: opts.subject, text: lines.join("\n"), html: `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:560px;padding:24px;color:#1c1917"><div style="font-weight:700;font-size:18px">Sankhya OS</div><h1 style="font-size:20px;margin:20px 0 12px">${esc(opts.subject)}</h1><table style="border-collapse:collapse;font-size:14px">${rows}</table></div>`, ...(opts.replyTo ? { replyTo: opts.replyTo } : {}) });
      return true;
    }
  } catch (e) {
    console.error("notify smtp", e);
  }
  try {
    if (process.env.RESEND_API_KEY) {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify({ from: process.env.RESEND_FROM || "Sankhya OS <onboarding@resend.dev>", to: TO_LIST, subject: opts.subject, text: lines.join("\n"), ...(opts.replyTo ? { reply_to: opts.replyTo } : {}) }),
      });
      return r.ok;
    }
    const r = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(TO_LIST[0])}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Origin: opts.origin, Referer: `${opts.origin}/contact` },
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ _subject: opts.subject, ...(TO_LIST.length > 1 ? { _cc: TO_LIST.slice(1).join(",") } : {}), _template: "table", _captcha: "false", ...(opts.replyTo ? { _replyto: opts.replyTo } : {}), ...opts.fields }),
    });
    const j = await r.json().catch(() => ({}));
    return r.ok && String((j as { success?: unknown }).success) !== "false";
  } catch {
    return false;
  }
}
