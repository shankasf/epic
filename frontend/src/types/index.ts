export interface Session {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  messages?: Message[];
  _count?: { messages: number };
}

export interface Citation {
  id: string;
  faqEntryId: string;
  score: number;
  rank: number;
  faqEntry: {
    id: string;
    title: string;
    section: string;
    url: string;
  };
}

export interface MessageMetadata {
  memory_used?: boolean;
  clarifying?: boolean;
  retrieval_miss?: boolean;
  error?: boolean;
}

export interface Message {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  metadata?: MessageMetadata | null;
  citations?: Citation[];
  createdAt: string;
}

export interface ChatResponse {
  userMessage: Message;
  assistantMessage: Message;
  updatedSession?: { id: string; name: string; updatedAt: string };
}

export interface FaqEntry {
  id: string;
  section: string;
  title: string;
  url: string;
  question: string;
  answer: string;
}
