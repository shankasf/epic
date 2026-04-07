import { useState, useRef, KeyboardEvent } from 'react';
import { ArrowUp } from 'lucide-react';

interface ChatInputProps {
  onSend: (message: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

export default function ChatInput({
  onSend,
  disabled = false,
  placeholder = 'Ask a question about Epic Vendor Services…',
}: ChatInputProps) {
  const [message, setMessage] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = () => {
    const trimmed = message.trim();
    if (!disabled && trimmed) {
      onSend(trimmed);
      setMessage('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setMessage(e.target.value);
    const t = e.target;
    t.style.height = 'auto';
    t.style.height = `${Math.min(t.scrollHeight, 200)}px`;
  };

  const canSend = message.trim().length > 0 && !disabled;

  return (
    <div className="bg-gradient-to-t from-gray-50 to-white px-4 py-3">
      <div className="max-w-3xl mx-auto">
        <div
          className={`relative flex items-end rounded-2xl border-2 transition-all duration-200 ${
            disabled
              ? 'bg-gray-100 border-gray-200 opacity-60'
              : isFocused
              ? 'bg-white border-orange-300 shadow-lg shadow-orange-100/50'
              : 'bg-white border-gray-200 shadow-md hover:border-gray-300'
          }`}
        >
          <textarea
            ref={textareaRef}
            value={message}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            placeholder={placeholder}
            disabled={disabled}
            rows={1}
            className="flex-1 bg-transparent border-none outline-none resize-none text-[15px] text-gray-800 placeholder-gray-400 py-3 px-4 min-h-[48px] max-h-[200px] leading-6"
          />
          <div className="flex items-center gap-1 p-1.5">
            <button
              onClick={handleSend}
              disabled={!canSend}
              className={`p-2 rounded-lg transition-all duration-200 ${
                canSend
                  ? 'bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-md hover:shadow-lg active:scale-95'
                  : 'bg-gray-100 text-gray-300 cursor-not-allowed'
              }`}
              title="Send message"
            >
              <ArrowUp className="w-5 h-5" strokeWidth={2.5} />
            </button>
          </div>
        </div>
        <p className="text-[11px] text-gray-400 text-center mt-3">
          Answers are grounded in the curated Epic Vendor Services FAQ knowledge base. Verify
          critical information against the source links before acting.
        </p>
      </div>
    </div>
  );
}
