import { openDB, type IDBPDatabase } from 'idb';

import type { UiMessage } from '@/store/chat-store';
import type { ChatRole, ChatMessageStatus } from '@personal-profile/shared';

const DB_NAME = 'pp-ai-guest';
const STORE_NAME = 'conversations';
const CURRENT_KEY = 'guest-current';
const MAX_STORED_MESSAGES = 100;

interface StoredGuestMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
  status: ChatMessageStatus;
  /** 用户消息发送时间（毫秒）；旧记录可能缺失 */
  sentAt?: number | null;
  /** 助手消息回复时间（毫秒）；旧记录可能缺失 */
  repliedAt?: number | null;
}

interface StoredGuestConversation {
  messages: StoredGuestMessage[];
  updatedAt: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    });
  }
  return dbPromise;
}

/** 从 IndexedDB 读取游客本地历史；不可用时返回空数组 */
export async function loadGuestMessages(): Promise<UiMessage[]> {
  try {
    const db = await getDb();
    const record = (await db.get(STORE_NAME, CURRENT_KEY)) as StoredGuestConversation | undefined;
    if (!record || !Array.isArray(record.messages)) {
      return [];
    }
    return record.messages.slice(-MAX_STORED_MESSAGES).map((item) => ({
      id: item.id,
      role: item.role,
      status: item.status ?? 'completed',
      text: item.content,
      contentParts: item.content ? [{ type: 'text', text: item.content }] : [],
      attachments: [],
      createdAt: item.createdAt,
      sentAt: item.sentAt ?? undefined,
      repliedAt: item.repliedAt ?? undefined,
    }));
  } catch {
    return [];
  }
}

/** 保存游客本地历史（仅文本与最小字段，最多 100 条）；失败时静默降级为仅内存 */
export async function saveGuestMessages(messages: UiMessage[]): Promise<void> {
  try {
    const db = await getDb();
    const stored: StoredGuestMessage[] = messages
      .filter((message) => message.status !== 'pending')
      .slice(-MAX_STORED_MESSAGES)
      .map((message) => ({
        id: message.id,
        role: message.role,
        content: message.text,
        createdAt: message.createdAt,
        status: message.status === 'pending' ? 'completed' : message.status,
        sentAt: message.role === 'user' ? (message.sentAt ?? message.createdAt) : null,
        repliedAt: message.role === 'assistant' ? (message.repliedAt ?? null) : null,
      }));
    const record: StoredGuestConversation = { messages: stored, updatedAt: Date.now() };
    await db.put(STORE_NAME, record, CURRENT_KEY);
  } catch {
    // IndexedDB 不可用时保持内存态，不阻断对话
  }
}

/** 清空游客本地历史 */
export async function clearGuestMessages(): Promise<void> {
  try {
    const db = await getDb();
    await db.delete(STORE_NAME, CURRENT_KEY);
  } catch {
    // 忽略清理失败
  }
}
