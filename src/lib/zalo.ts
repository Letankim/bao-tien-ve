const ZALO_BOT_API_BASE = 'https://bot-api.zaloplatforms.com';

export interface ZaloApiResult {
  ok: boolean;
  status: number;
  body: string;
}

export interface ZaloWebhookUpdate {
  eventName: string;
  chatId: string | null;
  chatType: string | null;
  text: string | null;
  senderName: string | null;
}

async function callZaloBotApi(
  botToken: string,
  method: string,
  payload: Record<string, unknown> = {},
): Promise<ZaloApiResult> {
  const url = `${ZALO_BOT_API_BASE}/bot${botToken}/${method}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    let apiOk = res.ok;
    try {
      const parsed = JSON.parse(text) as { ok?: boolean; error_code?: number };
      if (typeof parsed.ok === 'boolean') {
        apiOk = res.ok && parsed.ok;
      }
    } catch {
      // non-JSON response
    }
    return {
      ok: apiOk,
      status: res.status,
      body: text.slice(0, 1000),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    return {
      ok: false,
      status: 0,
      body: msg.replaceAll(botToken, '***'),
    };
  }
}

export async function sendZaloMessage(
  botToken: string,
  chatId: string,
  text: string,
): Promise<ZaloApiResult> {
  return callZaloBotApi(botToken, 'sendMessage', {
    chat_id: chatId,
    text: text.slice(0, 2000),
  });
}

export async function setZaloWebhook(
  botToken: string,
  webhookUrl: string,
  secretToken: string,
): Promise<ZaloApiResult> {
  return callZaloBotApi(botToken, 'setWebhook', {
    url: webhookUrl,
    secret_token: secretToken,
  });
}

export async function getZaloBotMe(botToken: string): Promise<ZaloApiResult> {
  return callZaloBotApi(botToken, 'getMe', {});
}

export function parseZaloWebhookUpdate(body: unknown): ZaloWebhookUpdate | null {
  if (!body || typeof body !== 'object') {
    return null;
  }
  const obj = body as Record<string, unknown>;
  const eventName = typeof obj.event_name === 'string' ? obj.event_name : '';
  const message =
    obj.message && typeof obj.message === 'object'
      ? (obj.message as Record<string, unknown>)
      : null;

  if (!message) {
    return {
      eventName,
      chatId: null,
      chatType: null,
      text: null,
      senderName: null,
    };
  }

  const chat =
    message.chat && typeof message.chat === 'object'
      ? (message.chat as Record<string, unknown>)
      : null;
  const from =
    message.from && typeof message.from === 'object'
      ? (message.from as Record<string, unknown>)
      : null;

  const chatId = chat && typeof chat.id === 'string' ? chat.id : null;
  const chatType = chat && typeof chat.chat_type === 'string' ? chat.chat_type : null;
  const text = typeof message.text === 'string' ? message.text : null;
  const senderName = from && typeof from.display_name === 'string' ? from.display_name : null;

  return {
    eventName,
    chatId,
    chatType,
    text,
    senderName,
  };
}
