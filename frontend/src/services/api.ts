import axios from 'axios';
import { Session, Message, ChatResponse, FaqEntry } from '../types';

const api = axios.create({
  baseURL: '/api',
  timeout: 120000,
});

// Sessions
export async function getSessions(): Promise<{ sessions: Session[] }> {
  const res = await api.get('/sessions');
  return res.data;
}

export async function getSession(id: string): Promise<Session> {
  const res = await api.get(`/sessions/${id}`);
  return res.data;
}

export async function createSession(name?: string): Promise<Session> {
  const res = await api.post('/sessions', { name });
  return res.data;
}

export async function deleteSession(id: string): Promise<void> {
  await api.delete(`/sessions/${id}`);
}

// Chat
export async function getMessages(sessionId: string): Promise<Message[]> {
  const res = await api.get(`/chat/${sessionId}/messages`);
  return res.data;
}

export async function sendMessage(
  sessionId: string,
  message: string
): Promise<ChatResponse> {
  const res = await api.post(`/chat/${sessionId}/messages`, { message });
  return res.data;
}

// FAQ
export async function listFaq(): Promise<{ entries: FaqEntry[]; count: number }> {
  const res = await api.get('/faq');
  return res.data;
}

export async function healthCheck(): Promise<{ status: string }> {
  const res = await api.get('/health');
  return res.data;
}
