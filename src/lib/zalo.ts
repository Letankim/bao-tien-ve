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

export async function getZaloWebhookInfo(botToken: string): Promise<ZaloApiResult> {
  return callZaloBotApi(botToken, 'getWebhookInfo', {});
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function parseZaloWebhookUpdate(body: unknown): ZaloWebhookUpdate | null {
  const obj = asObject(body);
  if (!obj) {
    return null;
  }

  // Unwrap optional result/data envelope when top-level message/recipient are absent
  const hasTopLevelPayload = Boolean(asObject(obj.message) || asObject(obj.recipient));
  const root = hasTopLevelPayload
    ? obj
    : (asObject(obj.result) ?? asObject(obj.data) ?? obj);

  const eventName =
    asNonEmptyString(root.event_name) ?? asNonEmptyString(root.event) ?? '';

  const message = asObject(root.message);
  const messageChat = asObject(message?.chat);
  const rootChat = asObject(root.chat);
  const recipient = asObject(root.recipient);
  const from = asObject(message?.from);
  const sender = asObject(root.sender);

  const chatId =
    asNonEmptyString(messageChat?.id) ??
    asNonEmptyString(message?.chat_id) ??
    asNonEmptyString(rootChat?.id) ??
    asNonEmptyString(recipient?.id) ??
    asNonEmptyString(root.group_id);

  const chatType =
    asNonEmptyString(messageChat?.chat_type) ??
    asNonEmptyString(rootChat?.chat_type) ??
    asNonEmptyString(root.chat_type);

  const text =
    asNonEmptyString(message?.text) ??
    asNonEmptyString(message?.content) ??
    asNonEmptyString(root.text);

  const senderName =
    asNonEmptyString(from?.display_name) ??
    asNonEmptyString(from?.name) ??
    asNonEmptyString(sender?.name);

  return {
    eventName,
    chatId,
    chatType,
    text,
    senderName,
  };
}
