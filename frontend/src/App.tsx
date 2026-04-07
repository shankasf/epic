import { useState, useEffect, useCallback } from 'react';
import Sidebar from './components/Sidebar';
import ChatPage from './pages/ChatPage';
import { Session, Message } from './types';
import * as api from './services/api';

function App() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const data = await api.getSessions();
      setSessions(data.sessions);
    } catch (err) {
      console.error('Failed to load sessions:', err);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const loadSession = useCallback(async (sessionId: string) => {
    try {
      const session = await api.getSession(sessionId);
      setActiveSession(session);
      setMessages(session.messages || []);
    } catch (err) {
      console.error('Failed to load session:', err);
    }
  }, []);

  const createNewSession = useCallback(async (): Promise<Session | null> => {
    try {
      const session = await api.createSession();
      setSessions((prev) => [session, ...prev]);
      setActiveSession(session);
      setMessages([]);
      return session;
    } catch (err) {
      console.error('Failed to create session:', err);
      return null;
    }
  }, []);

  const deleteSession = useCallback(async (sessionId: string) => {
    try {
      await api.deleteSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setActiveSession((prev) => {
        if (prev?.id === sessionId) {
          setMessages([]);
          return null;
        }
        return prev;
      });
    } catch (err) {
      console.error('Failed to delete session:', err);
    }
  }, []);

  const selectSession = useCallback(
    (session: Session) => {
      loadSession(session.id);
    },
    [loadSession]
  );

  const handleSend = useCallback(
    async (message: string) => {
      // Make sure we have a session, creating one on the fly if needed.
      let session = activeSession;
      if (!session) {
        session = await createNewSession();
        if (!session) return;
      }

      // Optimistic user message — the real DB record replaces this when the
      // backend responds.
      const tempUserMessage: Message = {
        id: `temp-${Date.now()}`,
        sessionId: session.id,
        role: 'user',
        content: message,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, tempUserMessage]);
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await api.sendMessage(session.id, message);
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== tempUserMessage.id),
          response.userMessage,
          response.assistantMessage,
        ]);

        const updated = response.updatedSession;
        if (updated) {
          setSessions((prev) => {
            const next = prev.map((s) =>
              s.id === updated.id
                ? { ...s, name: updated.name, updatedAt: updated.updatedAt }
                : s
            );
            return next.sort(
              (a, b) =>
                new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
            );
          });
        }
      } catch (err) {
        console.error('Failed to send message:', err);
        setMessages((prev) => prev.filter((m) => m.id !== tempUserMessage.id));
        const msg = err instanceof Error ? err.message : 'Something went wrong';
        setErrorMessage(`Failed to get a response: ${msg}`);
        setTimeout(() => setErrorMessage(null), 8000);
      } finally {
        setIsLoading(false);
      }
    },
    [activeSession, createNewSession]
  );

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  return (
    <div className="flex h-screen bg-white">
      <Sidebar
        sessions={sessions}
        activeSession={activeSession}
        isOpen={sidebarOpen}
        onToggle={toggleSidebar}
        onNewChat={createNewSession}
        onSelectSession={selectSession}
        onDeleteSession={deleteSession}
      />
      <ChatPage
        session={activeSession}
        messages={messages}
        isLoading={isLoading}
        errorMessage={errorMessage}
        onSend={handleSend}
      />
    </div>
  );
}

export default App;
