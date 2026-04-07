import { memo } from 'react';
import { Session, Message } from '../types';
import ChatArea from '../components/ChatArea';
import ChatInput from '../components/ChatInput';
import { HelpCircle, User } from 'lucide-react';

interface ChatPageProps {
  session: Session | null;
  messages: Message[];
  isLoading: boolean;
  errorMessage?: string | null;
  onSend: (message: string) => void;
}

const SUGGESTED_QUESTIONS = [
  'How do I sign in to Epic Vendor Services?',
  'What is the Sherlock platform?',
  'How does a teammate request access?',
  'Where do I find Epic open APIs?',
];

const ChatPage = memo(function ChatPage({
  session,
  messages,
  isLoading,
  errorMessage,
  onSend,
}: ChatPageProps) {
  if (!session) {
    return (
      <div className="flex-1 flex flex-col h-screen bg-white">
        <header className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <div className="w-7" />
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-orange-600" />
            <h1 className="text-sm font-medium text-gray-800">
              Epic Vendor Services FAQ Copilot
            </h1>
          </div>
          <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center">
            <User className="w-3.5 h-3.5 text-gray-500" />
          </div>
        </header>

        <div className="flex-1 flex flex-col items-center justify-center px-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-red-500 via-orange-500 to-yellow-500 flex items-center justify-center mb-4 shadow-lg">
            <HelpCircle className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-xl font-medium text-gray-800 mb-1">
            Ask anything about Epic Vendor Services
          </h2>
          <p className="text-xs text-gray-400 mb-6 max-w-md text-center">
            Internal support copilot. Answers are grounded in the curated FAQ knowledge
            base and cite the source entry for every claim.
          </p>

          <div className="w-full max-w-xl mb-6">
            <ChatInput onSend={onSend} disabled={false} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-xl">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                onClick={() => onSend(q)}
                className="text-left px-4 py-3 bg-white border border-gray-200 rounded-xl text-xs text-gray-700 hover:border-orange-300 hover:bg-orange-50 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-screen bg-white">
      <header className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
        <div className="w-7" />
        <div className="flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-orange-600" />
          <h1 className="text-sm font-medium text-gray-800">
            Epic Vendor Services FAQ Copilot
          </h1>
        </div>
        <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center">
          <User className="w-3.5 h-3.5 text-gray-500" />
        </div>
      </header>

      {messages.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-4">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 via-orange-500 to-yellow-500 flex items-center justify-center mb-3 shadow-md">
            <HelpCircle className="w-5 h-5 text-white" />
          </div>
          <h2 className="text-lg font-medium text-gray-700 mb-1">
            What does the vendor need help with?
          </h2>
          <p className="text-xs text-gray-400">
            Type a question below to start.
          </p>
        </div>
      ) : (
        <ChatArea messages={messages} isLoading={isLoading} />
      )}

      {errorMessage && (
        <div className="px-4 py-2 text-center text-sm font-medium bg-red-50 text-red-700 border-t border-red-100">
          {errorMessage}
        </div>
      )}

      <ChatInput onSend={onSend} disabled={isLoading} />
    </div>
  );
});

export default ChatPage;
