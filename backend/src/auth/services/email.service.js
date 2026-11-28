import { Resend } from 'resend';
import { env } from '../env.js';
import { AppError } from '../errors.js';

/** Test-only in-memory outbox. Never populated outside NODE_ENV=test. */
export const outbox = [];

let client;
const resend = () => (client ??= new Resend(env.RESEND_API_KEY));

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function verificationTemplate({ code, minutes, appName = 'Your App' }) {
  const digits = esc(code).split('').join('&nbsp;');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Verify your email</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">Your verification code expires in ${minutes} minutes.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;overflow:hidden;">
        <tr><td style="background:#2563eb;padding:20px 32px;color:#ffffff;font-size:18px;font-weight:600;">${esc(appName)}</td></tr>
        <tr><td style="padding:32px;">
          <h1 style="margin:0 0 12px;font-size:22px;color:#111827;">Verify your email address</h1>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#4b5563;">Use the code below to finish creating your account.</p>
          <div style="text-align:center;margin:0 0 24px;">
            <span style="display:inline-block;background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:16px 28px;font-size:34px;font-weight:700;letter-spacing:6px;color:#1d4ed8;font-family:Menlo,Consolas,monospace;">${digits}</span>
          </div>
          <p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#4b5563;">This code expires in <strong>${minutes} minutes</strong> and can only be used once.</p>
          <p style="margin:0;font-size:14px;line-height:1.6;color:#4b5563;"><strong>Never share this code.</strong> We will never ask for it by phone, chat or email.</p>
        </td></tr>
        <tr><td style="padding:20px 32px;background:#f9fafb;font-size:12px;line-height:1.6;color:#9ca3af;">If you didn&rsquo;t create an account, you can safely ignore this email.</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  const text = `Your verification code is ${code}.\nIt expires in ${minutes} minutes and can only be used once.\nNever share this code. If you didn't create an account, ignore this email.`;
  return { html, text };
}

/** Turn a Resend SDK error into an AppError with a clear, non-leaky user message. */
function mapResendError(error) {
  const name = error?.name ?? 'unknown';
  const status = error?.statusCode ?? null;
  // Log classification + message for debugging (message may say "sandbox sender" etc.)
  // Never log the API key itself.
  console.error(`[auth] Resend error: name=${name} status=${status} message=${error?.message ?? 'none'}`);

  if (name === 'rate_limit_exceeded' || status === 429) {
    return new AppError(503, 'EMAIL_PROVIDER_BUSY', 'Our email service is busy. Please try again in a minute.');
  }
  if (name === 'invalid_to_address' || (name === 'validation_error' && status === 422 && /to/i.test(error?.message ?? ''))) {
    return new AppError(400, 'EMAIL_UNDELIVERABLE', 'We could not send a code to that email address. Please check it and try again.');
  }
  if (['missing_api_key', 'invalid_api_key', 'restricted_api_key', 'invalid_from_address'].includes(name) || status === 401 || status === 403) {
    // Misconfiguration (or unverified domain / sandbox sender). Operators fix it; users get a neutral message.
    return new AppError(502, 'EMAIL_SERVICE_UNAVAILABLE', 'Email delivery is temporarily unavailable. Please try again later.');
  }
  return new AppError(502, 'EMAIL_SEND_FAILED', 'We could not send the verification email. Please try again.');
}

export async function sendVerificationEmail({ to, code, minutes }) {
  if (env.NODE_ENV === 'test') {
    outbox.push({ to, code });
    return;
  }
  const { html, text } = verificationTemplate({ code, minutes });
  let result;
  try {
    const payload = {
      from: env.EMAIL_FROM,
      to: [to],
      subject: 'Your verification code',
      html,
      text,
    };
    console.log(`[auth] Sending verification email: from=${payload.from} to=${to}`);
    result = await resend().emails.send(payload);
  } catch (err) {
    // Network/SDK exception
    console.error('[auth] Resend request failed:', err?.name, err?.message);
    throw new AppError(502, 'EMAIL_SEND_FAILED', 'We could not reach our email service. Please try again.');
  }
  if (result.error) throw mapResendError(result.error);
  console.log(`[auth] Verification email sent successfully: id=${result.data?.id}`);
}
