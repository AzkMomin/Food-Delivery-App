// Sends the login OTP by SMS. Choose the company with environment variables:
//   SMS_PROVIDER   msg91, fast2sms or 2factor
//   SMS_API_KEY    the key from that company's website
//   SMS_TEMPLATE_ID  the DLT-approved template (msg91: template id, fast2sms: message id, 2factor: template name)
//   SMS_SENDER_ID  the DLT-approved sender name (fast2sms only)
// Without them no SMS is sent, and the owner sees the codes under Owner > Login codes.
import { HttpError } from '../lib/errors.ts';

export const SMS_PROVIDERS = ['msg91', 'fast2sms', '2factor'] as const;
export interface SmsConfig {
  provider: (typeof SMS_PROVIDERS)[number];
  apiKey: string;
  templateId: string;
  senderId: string;
}

/** The request each company expects. `phone` is 10 digits. */
export function smsRequest(sms: SmsConfig, phone: string, code: string): { url: string; init: RequestInit } {
  const url = (base: string, query: Record<string, string>) => `${base}?${new URLSearchParams(query)}`;
  switch (sms.provider) {
    case 'msg91':
      return {
        url: url('https://control.msg91.com/api/v5/otp', { template_id: sms.templateId, mobile: `91${phone}`, otp: code, otp_length: '4', otp_expiry: '3' }),
        init: { method: 'POST', headers: { authkey: sms.apiKey, 'Content-Type': 'application/json' }, body: '{}' },
      };
    case 'fast2sms':
      return {
        url: 'https://www.fast2sms.com/dev/bulkV2',
        init: {
          method: 'POST',
          headers: { authorization: sms.apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ route: 'dlt', sender_id: sms.senderId, message: sms.templateId, variables_values: code, numbers: phone, flash: 0 }),
        },
      };
    case '2factor':
      return {
        url: `https://2factor.in/API/V1/${encodeURIComponent(sms.apiKey)}/SMS/${phone}/${code}/${encodeURIComponent(sms.templateId)}`,
        init: { method: 'GET' },
      };
  }
}

export async function sendOtpSms(sms: SmsConfig, phone: string, code: string, send: typeof fetch = fetch): Promise<void> {
  let problem: string;
  try {
    const { url, init } = smsRequest(sms, phone, code);
    const response = await send(url, { ...init, signal: AbortSignal.timeout(10_000) });
    const text = await response.text();
    const data = JSON.parse(text || '{}') as { type?: string; return?: boolean; Status?: string };
    if (response.ok && (data.type === 'success' || data.return === true || data.Status === 'Success')) return;
    problem = `${response.status} ${text.slice(0, 200)}`;
  } catch (error) {
    problem = (error as Error).message;
  }
  // Never log the number or the code.
  console.error(`[sms] ${sms.provider} did not accept the OTP: ${problem.replaceAll(phone, '**********').replaceAll(sms.apiKey, '***')}`);
  throw new HttpError(502, 'sms_failed', 'We could not send the OTP. Please try again in a minute.');
}
