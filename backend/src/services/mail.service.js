/**
 * Envío de mails. Si no hay servidor SMTP configurado (SMTP_HOST), no envía:
 * devuelve sent=false y deja el enlace en el log del servidor, para que el
 * propietario pueda compartirlo por otro medio.
 */
import nodemailer from "nodemailer";

let transport = null;
function getTransport() {
  if (!process.env.SMTP_HOST) return null;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
    });
  }
  return transport;
}

export const mailConfigured = () => Boolean(process.env.SMTP_HOST);

export async function sendMail({ to, subject, text }) {
  const t = getTransport();
  if (!t) {
    if (process.env.NODE_ENV !== "test") console.info(`[mail] SMTP sin configurar. Para ${to}: ${subject}\n${text}`);
    return { sent: false };
  }
  await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text });
  return { sent: true };
}
