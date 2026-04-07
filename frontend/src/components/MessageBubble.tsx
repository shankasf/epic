import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import { HelpCircle } from 'lucide-react';
import { Message } from '../types';
import CitationChips from './CitationChips';
import MetadataChips from './MetadataChips';

interface MessageBubbleProps {
  message: Message;
}

const MessageBubble = memo(function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'user';

  if (isUser) {
    return (
      <div className="flex justify-end mb-6">
        <div className="max-w-[70%]">
          <div className="bg-gray-100 rounded-3xl px-5 py-3 text-[15px] text-gray-900">
            <p className="whitespace-pre-wrap">{message.content}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-8">
      <div className="flex items-start gap-4">
        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-red-500 via-orange-500 to-yellow-500 flex items-center justify-center flex-shrink-0">
          <HelpCircle className="w-4 h-4 text-white" />
        </div>
        <div className="flex-1 min-w-0 pt-1">
          <div className="prose prose-gray max-w-none">
            <ReactMarkdown
              components={{
                p: ({ children }) => (
                  <p className="text-[15px] leading-7 text-gray-800 mb-4 last:mb-0">{children}</p>
                ),
                ul: ({ children }) => <ul className="my-3 space-y-1.5 list-disc pl-5">{children}</ul>,
                ol: ({ children }) => <ol className="my-3 space-y-1.5 list-decimal pl-5">{children}</ol>,
                li: ({ children }) => (
                  <li className="text-[15px] leading-7 text-gray-800">{children}</li>
                ),
                strong: ({ children }) => (
                  <strong className="font-semibold text-gray-900">{children}</strong>
                ),
                em: ({ children }) => <em className="italic text-gray-700">{children}</em>,
                a: ({ href, children }) => (
                  <a
                    href={href}
                    className="text-orange-600 hover:text-orange-700 underline underline-offset-2"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {children}
                  </a>
                ),
                code: ({ children }) => (
                  <code className="bg-gray-100 text-gray-800 px-1.5 py-0.5 rounded text-[13px] font-mono">
                    {children}
                  </code>
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        </div>
      </div>
      <MetadataChips metadata={message.metadata} />
      <CitationChips citations={message.citations || []} />
    </div>
  );
});

export default MessageBubble;
