export type SourceType = 'fatwa' | 'hadith' | 'book' | 'quran' | 'tafsir' | 'unknown';

export interface SearchResult {
  id: string;
  type: SourceType;
  title?: string | null;
  author?: string | null;
  scholar?: string | null;
  sourceName?: string | null;
  contentPreview: string;
  fullContent: string;
  score: number;
  reference?: string | null;
  linkedFrom?: string | null;
}
