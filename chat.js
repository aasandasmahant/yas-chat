"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const MAX_MESSAGE_LENGTH = 4000;
const MAX_CONVERSATIONS_PER_USER = 500;
const MAX_MESSAGES_PER_CONVERSATION = 5000;

function createChatService(options = {}) {
  const storeFile = options.storeFile || path.join(__dirname, "data", "private", "chat-store.json");
  let queue = Promise.resolve();
  async function readStore() {
    try {
      const value = JSON.parse(await fs.promises.readFile(storeFile, "utf8"));
      if (value.version !== 1 || !Array.isArray(value.conversations) || !Array.isArray(value.messages)) throw new Error("CHAT_STORE_INVALID");
      return value;
    } catch (error) {
      if (error.code === "ENOENT") return { version: 1, conversations: [], messages: [] };
      throw new Error("CHAT_STORE_UNAVAILABLE");
    }
  }
  async function writeStore(value) {
    await fs.promises.mkdir(path.dirname(storeFile), { recursive: true, mode: 0o700 });
    const temp = storeFile + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
    try {
      await fs.promises.writeFile(temp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
      await fs.promises.rename(temp, storeFile);
    } finally { await fs.promises.rm(temp, { force: true }).catch(() => {}); }
  }
  function serial(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }
  function member(conversation, userId) { return conversation.participantIds.includes(userId); }
  async function list(userId) {
    const store = await readStore();
    return store.conversations.filter(c => member(c, userId)).map(c => {
      const messages = store.messages.filter(m => m.conversationId === c.id);
      const unreadCount = messages.filter(m => m.senderId !== userId && !m.readBy.includes(userId)).length;
      const last = messages[messages.length - 1];
      return { id: c.id, participantIds: c.participantIds, createdAt: c.createdAt, updatedAt: c.updatedAt, unreadCount,
        lastMessage: last ? { text: last.text, senderId: last.senderId, createdAt: last.createdAt } : null };
    }).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async function create(userId, recipientId) {
    return serial(async () => {
      if (typeof recipientId !== "string" || recipientId.length > 80 || recipientId === userId) return { status: 400, code: "INVALID_RECIPIENT" };
      const store = await readStore();
      const existing = store.conversations.find(c => c.participantIds.length === 2 && c.participantIds.includes(userId) && c.participantIds.includes(recipientId));
      if (existing) return { status: 200, conversation: { id: existing.id, participantIds: existing.participantIds, createdAt: existing.createdAt, updatedAt: existing.updatedAt }, duplicate: true };
      const count = store.conversations.filter(c => member(c,userId)).length;
      if (count >= MAX_CONVERSATIONS_PER_USER) return { status: 409, code: "CONVERSATION_LIMIT_REACHED" };
      const now = new Date().toISOString();
      const conversation = { id: crypto.randomUUID(), participantIds: [userId,recipientId], createdAt: now, updatedAt: now };
      store.conversations.push(conversation);
      await writeStore(store);
      return { status: 201, conversation, duplicate: false };
    });
  }
  async function messages(userId, conversationId, limit = 50, before = "") {
    const store = await readStore();
    const conversation = store.conversations.find(c => c.id === conversationId);
    if (!conversation || !member(conversation,userId)) return { status: 404, code: "CONVERSATION_NOT_FOUND" };
    let rows = store.messages.filter(m => m.conversationId === conversationId);
    if (before) rows = rows.filter(m => m.createdAt < before);
    const selected = rows.slice(-limit);
    return { status: 200, messages: selected.map(m => ({ id:m.id, conversationId:m.conversationId, senderId:m.senderId, text:m.text, createdAt:m.createdAt, readBy:m.readBy })) };
  }
  async function send(userId, conversationId, text) {
    return serial(async () => {
      if (typeof text !== "string" || !text.trim() || text.length > MAX_MESSAGE_LENGTH) return { status: 400, code: "INVALID_MESSAGE" };
      const store = await readStore();
      const conversation = store.conversations.find(c => c.id === conversationId);
      if (!conversation || !member(conversation,userId)) return { status: 404, code: "CONVERSATION_NOT_FOUND" };
      if (store.messages.filter(m => m.conversationId === conversationId).length >= MAX_MESSAGES_PER_CONVERSATION) return { status: 409, code: "MESSAGE_LIMIT_REACHED" };
      const message = { id:crypto.randomUUID(), conversationId, senderId:userId, text:text.trim(), createdAt:new Date().toISOString(), readBy:[userId] };
      store.messages.push(message); conversation.updatedAt = message.createdAt;
      await writeStore(store);
      return { status:201, message };
    });
  }
  async function markRead(userId, conversationId) {
    return serial(async () => {
      const store = await readStore();
      const conversation = store.conversations.find(c => c.id === conversationId);
      if (!conversation || !member(conversation,userId)) return { status:404, code:"CONVERSATION_NOT_FOUND" };
      let changed = false;
      for (const message of store.messages) if (message.conversationId === conversationId && message.senderId !== userId && !message.readBy.includes(userId)) { message.readBy.push(userId); changed = true; }
      if (changed) await writeStore(store);
      return { status:200, ok:true };
    });
  }
  return { list, create, messages, send, markRead, storeFile };
}
module.exports = { createChatService, MAX_MESSAGE_LENGTH };
