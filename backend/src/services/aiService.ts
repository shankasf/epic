import axios from 'axios';

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8084';

export interface AiChatRequest {
  session_id: string;
  message: string;
  history: Array<{ role: string; content: string }>;
}

export interface AiCitation {
  faq_id: string;
  title: string;
  section: string;
  url: string;
  score: number;
  rank: number;
}

export interface AiChatResponse {
  response: string;
  citations: AiCitation[];
  memory_used: boolean;
  clarifying: boolean;
  retrieval_miss: boolean;
}

export async function callAiService(request: AiChatRequest): Promise<AiChatResponse> {
  try {
    const { data } = await axios.post<AiChatResponse>(
      `${AI_SERVICE_URL}/ai/chat`,
      request,
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: 120000,
      }
    );
    return data;
  } catch (err) {
    if (axios.isAxiosError(err)) {
      console.error('AI service error:', err.response?.data || err.message);
      throw new Error(err.response?.data?.detail || 'AI service unavailable');
    }
    throw err;
  }
}

export async function checkAiServiceHealth(): Promise<boolean> {
  try {
    const res = await axios.get(`${AI_SERVICE_URL}/ai/health`, { timeout: 3000 });
    return res.status === 200;
  } catch {
    return false;
  }
}
