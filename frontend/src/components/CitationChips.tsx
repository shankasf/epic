import { ExternalLink, BookOpen } from 'lucide-react';
import { Citation } from '../types';

interface CitationChipsProps {
  citations: Citation[];
}

/**
 * Renders the FAQ entries that grounded an assistant message as a row of
 * pill-shaped chips. Each chip shows the entry title and section, links
 * out to the original Epic Vendor Services page, and shows the cosine
 * similarity score on hover.
 */
export default function CitationChips({ citations }: CitationChipsProps) {
  if (!citations || citations.length === 0) return null;

  return (
    <div className="mt-3 ml-12">
      <div className="flex items-center gap-1.5 mb-2 text-[11px] font-medium text-gray-500 uppercase tracking-wide">
        <BookOpen className="w-3 h-3" />
        Sources
      </div>
      <div className="flex flex-wrap gap-2">
        {citations.map((c) => (
          <a
            key={c.id}
            href={c.faqEntry.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-2 px-3 py-1.5 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-full text-xs text-orange-900 transition-colors"
            title={`${c.faqEntry.section} • similarity ${(c.score * 100).toFixed(0)}%`}
          >
            <span className="font-medium">{c.faqEntry.title}</span>
            <span className="text-orange-500 text-[10px] uppercase tracking-wide">
              {c.faqEntry.section}
            </span>
            <ExternalLink className="w-3 h-3 text-orange-400 group-hover:text-orange-600" />
          </a>
        ))}
      </div>
    </div>
  );
}
