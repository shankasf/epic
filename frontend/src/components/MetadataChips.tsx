import { Brain, HelpCircle, AlertTriangle } from 'lucide-react';
import { MessageMetadata } from '../types';

interface MetadataChipsProps {
  metadata?: MessageMetadata | null;
}

/**
 * Renders little badges on assistant messages so the support agent can
 * see at a glance whether the answer:
 *  - Used prior conversation memory
 *  - Was a clarifying question (rather than a definitive answer)
 *  - Came from a retrieval miss (no good FAQ match)
 */
export default function MetadataChips({ metadata }: MetadataChipsProps) {
  if (!metadata) return null;

  const chips: Array<{ label: string; icon: JSX.Element; cls: string; tip: string }> = [];

  if (metadata.memory_used) {
    chips.push({
      label: 'Memory used',
      icon: <Brain className="w-3 h-3" />,
      cls: 'bg-purple-50 border-purple-200 text-purple-700',
      tip: 'This answer used prior turns in this conversation as context.',
    });
  }
  if (metadata.clarifying) {
    chips.push({
      label: 'Clarifying question',
      icon: <HelpCircle className="w-3 h-3" />,
      cls: 'bg-blue-50 border-blue-200 text-blue-700',
      tip: 'Information was missing or ambiguous, so the copilot asked instead of guessing.',
    });
  }
  if (metadata.retrieval_miss) {
    chips.push({
      label: 'No strong match',
      icon: <AlertTriangle className="w-3 h-3" />,
      cls: 'bg-yellow-50 border-yellow-200 text-yellow-700',
      tip: 'No FAQ entry scored above the relevance threshold.',
    });
  }

  if (chips.length === 0) return null;

  return (
    <div className="mt-2 ml-12 flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <span
          key={c.label}
          title={c.tip}
          className={`inline-flex items-center gap-1 px-2 py-0.5 border rounded-full text-[10px] font-medium ${c.cls}`}
        >
          {c.icon}
          {c.label}
        </span>
      ))}
    </div>
  );
}
