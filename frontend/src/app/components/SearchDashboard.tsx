import { useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { Search, Mic, ChevronDown, ExternalLink, Loader2, Languages } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Checkbox } from './ui/checkbox';
import { apiUrl, readError } from '../api';
import type { SearchResult, SourceType } from '../types';

interface SearchDashboardProps {
  onViewSource: (result: SearchResult) => void;
}

const DEFAULT_SOURCE_TYPES: SourceType[] = ['quran', 'hadith', 'tafsir', 'fatwa', 'book'];
const EXAMPLE_QUERIES = [
  'ما حكم صلاة الجماعة؟',
  'ما شروط الزكاة؟',
  'حكم صلاة الجمعة للمسافر',
  'فضل قيام الليل',
  'شروط صحة الصوم',
  'آداب قراءة القرآن',
  'حكم الجمع بين الصلاتين',
  'من هم أهل الزكاة؟',
  'أحكام سجود السهو',
  'أحكام صلاة الوتر',
];

export function SearchDashboard({ onViewSource }: SearchDashboardProps) {
  const { t, language } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(true);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [translatedQuery, setTranslatedQuery] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [translations, setTranslations] = useState<Record<string, { text: string; visible: boolean; loading: boolean; error?: string | null }>>({});
  const [showingSample, setShowingSample] = useState(false);
  const [filters, setFilters] = useState({
    sourceTypes: DEFAULT_SOURCE_TYPES,
  });

  const sourceTypeBadgeStyle = (type: SourceType) => {
    const styles = {
      quran: 'bg-[var(--quran-bg)] text-[var(--quran-text)] border-[var(--quran-text)]',
      hadith: 'bg-[var(--hadith-bg)] text-[var(--hadith-text)] border-[var(--hadith-text)]',
      tafsir: 'bg-[var(--tafsir-bg)] text-[var(--tafsir-text)] border-[var(--tafsir-text)]',
      fatwa: 'bg-[var(--fatwa-bg)] text-[var(--fatwa-text)] border-[var(--fatwa-text)]',
      book: 'bg-[var(--tafsir-bg)] text-[var(--tafsir-text)] border-[var(--tafsir-text)]',
      unknown: 'bg-[var(--pale-beige)] text-[var(--secondary-text)] border-[var(--secondary-text)]',
    };
    return styles[type as keyof typeof styles] || styles.unknown;
  };

  const normalizeType = (value: string): SourceType => {
    if (value === 'quran' || value === 'hadith' || value === 'tafsir' || value === 'fatwa' || value === 'book') {
      return value;
    }
    return 'unknown';
  };

  const sourceTypeLabel = (type: SourceType) => {
    if (type === 'book') return 'Book';
    if (type === 'unknown') return 'Source';
    return t(`source.${type}`);
  };

  const filteredResults = useMemo(() => {
    return results.filter((result) =>
      result.type === 'unknown' ? true : filters.sourceTypes.includes(result.type)
    );
  }, [results, filters.sourceTypes]);

  const scoreToPercent = (score: number) => {
    return Math.max(0, Math.min(100, score <= 1 ? Math.round(score * 100) : Math.round(score)));
  };

  const toggleSourceType = (type: SourceType, checked: boolean) => {
    setFilters((prev) => {
      const next = new Set(prev.sourceTypes);
      if (checked) {
        next.add(type);
      } else {
        next.delete(type);
      }
      return { ...prev, sourceTypes: Array.from(next) };
    });
  };

  const handleSearch = async (queryOverride?: string) => {
    const query = (queryOverride ?? searchQuery).trim();
    if (!query) return;
    setIsLoading(true);
    setError(null);
    setTranslatedQuery(null);
    setHasSearched(true);
    setShowingSample(false);
    try {
      const response = await fetch(apiUrl('/api/query'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          top_k: 10,
          strict: false,
        }),
      });

      if (!response.ok) {
        const message = await readError(response);
        throw new Error(message || 'Search failed');
      }

      const data = await response.json();
      const mappedResults: SearchResult[] = (data.sources || []).map((source: any) => ({
        id: source.chunk_id,
        type: normalizeType(source.type),
        title: source.title ?? null,
        author: source.author ?? null,
        scholar: source.scholar ?? null,
        sourceName: source.source_name ?? null,
        contentPreview: source.content_preview,
        linkedFrom: source.linked_from ?? null,
        reference: source.reference ?? null,
        fullContent: source.full_content,
        score: source.score ?? 0,
      }));

      setResults(mappedResults);
      setTranslatedQuery(data.translated_query ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
      setResults([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTranscribe = async (file: File) => {
    setIsTranscribing(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('language', language === 'ar' ? 'ar' : 'en');

      const response = await fetch(apiUrl('/api/transcribe'), {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const message = await readError(response);
        throw new Error(message || 'Transcription failed');
      }

      const data = await response.json();
      const transcript = (data.text || '').trim();
      if (transcript) {
        setSearchQuery(transcript);
        await handleSearch(transcript);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transcription failed');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleReset = () => {
    setSearchQuery('');
    setResults([]);
    setTranslatedQuery(null);
    setError(null);
    setHasSearched(false);
    setFilters({ sourceTypes: DEFAULT_SOURCE_TYPES });
    setTranslations({});
    setShowingSample(false);
    void loadRandomSources();
  };

  const loadRandomSources = async () => {
    setIsLoading(true);
    setError(null);
    setHasSearched(true);
    setShowingSample(true);
    try {
      const response = await fetch(apiUrl('/api/sources/random?limit=10'));
      if (!response.ok) {
        const message = await readError(response);
        throw new Error(message || 'Failed to load sources');
      }
      const data = await response.json();
      const mappedResults: SearchResult[] = (data.sources || []).map((source: any) => ({
        id: source.chunk_id,
        type: normalizeType(source.type),
        title: source.title ?? null,
        author: source.author ?? null,
        scholar: source.scholar ?? null,
        sourceName: source.source_name ?? null,
        contentPreview: source.content_preview,
        linkedFrom: source.linked_from ?? null,
        reference: source.reference ?? null,
        fullContent: source.full_content,
        score: source.score ?? 0,
      }));
      setResults(mappedResults);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sources');
      setResults([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRandomSources();
  }, []);

  const handleTranslate = async (result: SearchResult) => {
    const existing = translations[result.id];
    if (existing?.text) {
      setTranslations((prev) => ({
        ...prev,
        [result.id]: { ...existing, visible: !existing.visible },
      }));
      return;
    }

    setTranslations((prev) => ({
      ...prev,
      [result.id]: { text: '', visible: true, loading: true, error: null },
    }));

    try {
      const response = await fetch(apiUrl('/api/translate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: result.contentPreview }),
      });

      if (!response.ok) {
        const message = await readError(response);
        throw new Error(message || 'Translation failed');
      }

      const data = await response.json();
      setTranslations((prev) => ({
        ...prev,
        [result.id]: { text: data.translated_text || '', visible: true, loading: false, error: null },
      }));
    } catch (err) {
      setTranslations((prev) => ({
        ...prev,
        [result.id]: {
          text: '',
          visible: true,
          loading: false,
          error: err instanceof Error ? err.message : 'Translation failed',
        },
      }));
    }
  };

  return (
    <div className="min-h-[calc(100vh-80px)] bg-[var(--warm-off-white)]">
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Page Title */}
        <h2 className="text-3xl mb-8 text-[var(--deep-scholarly-green)]">
          {t('search.title')}
        </h2>

        {/* Search Bar */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <div className="flex gap-3">
            <div className="flex-1 relative">
              <Search className="absolute top-1/2 -translate-y-1/2 start-4 w-5 h-5 text-[var(--secondary-text)]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSearch();
                  }
                }}
                placeholder={t('search.placeholder')}
                className="ps-12 pe-12 py-6 border-[var(--soft-sage-green)] focus:ring-[var(--soft-sage-green)]"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="absolute top-1/2 -translate-y-1/2 end-4 text-[var(--secondary-text)] hover:text-[var(--deep-scholarly-green)]"
                aria-label="Transcribe audio"
                type="button"
              >
                {isTranscribing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Mic className="w-5 h-5" />}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) {
                    void handleTranscribe(file);
                  }
                }}
              />
            </div>
            <Button
              onClick={() => handleSearch()}
              className="bg-[var(--deep-scholarly-green)] hover:bg-[var(--deep-scholarly-green)]/90 px-8"
              disabled={isLoading}
            >
              {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
            </Button>
          </div>
          {!hasSearched && (
            <div className="mt-4">
              <p className="text-sm text-[var(--secondary-text)] ui-text mb-2">
                {language === 'ar' ? 'أمثلة للبحث:' : 'Example queries:'}
              </p>
              <div className="flex flex-wrap gap-2">
                {EXAMPLE_QUERIES.map((example) => (
                  <button
                    key={example}
                    className="px-3 py-1 rounded-full text-xs border border-[var(--soft-sage-green)] text-[var(--deep-scholarly-green)] hover:bg-[var(--light-mint-green)] ui-text"
                    onClick={() => {
                      setSearchQuery(example);
                      void handleSearch(example);
                    }}
                    type="button"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          )}
          {translatedQuery && (
            <p className="mt-3 text-sm text-[var(--secondary-text)] ui-text">
              {language === 'ar' ? 'Translated query used:' : 'Translated query used:'} {translatedQuery}
            </p>
          )}
          {error && (
            <p className="mt-3 text-sm text-[var(--error-refusal)] ui-text">{error}</p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Filters Panel */}
          <div className="lg:col-span-1">
            <div className="bg-[var(--pale-beige)] rounded-lg shadow-sm p-6 sticky top-24">
              <button
                onClick={() => setShowFilters(!showFilters)}
                className="w-full flex items-center justify-between mb-4"
              >
                <h3 className="text-xl text-[var(--deep-scholarly-green)]">
                  {t('search.filters')}
                </h3>
                <ChevronDown
                  className={`w-5 h-5 transition-transform ${showFilters ? 'rotate-180' : ''}`}
                />
              </button>

              {showFilters && (
                <div className="space-y-6">
                  {/* Source Type Filter */}
                  <div>
                    <h4 className="mb-3 text-[var(--primary-text)]">
                      {t('search.sourceType')}
                    </h4>
                    <div className="space-y-2">
                      {DEFAULT_SOURCE_TYPES.map((type) => (
                        <div key={type} className="flex items-center gap-2">
                          <Checkbox
                            id={`source-${type}`}
                            checked={filters.sourceTypes.includes(type)}
                            onCheckedChange={(checked) => toggleSourceType(type, checked === true)}
                          />
                          <label htmlFor={`source-${type}`} className="text-sm">
                            {sourceTypeLabel(type)}
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>

                  <Button
                    variant="outline"
                    className="w-full border-[var(--soft-sage-green)] text-[var(--deep-scholarly-green)] hover:bg-[var(--light-mint-green)]"
                    onClick={handleReset}
                  >
                    {t('common.reset')}
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Results Panel */}
          <div className="lg:col-span-3">
            <div className="mb-4 text-[var(--secondary-text)] ui-text">
              {showingSample
                ? language === 'ar'
                  ? 'مصادر مختارة'
                  : 'Featured Sources'
                : `${filteredResults.length} ${t('search.results')}`}
            </div>

            <div className="space-y-4">
              {filteredResults.map((result) => (
                <div
                  key={result.id}
                  className="bg-[var(--light-mint-green)] border border-[var(--soft-sage-green)]/30 rounded-lg p-6 hover:shadow-md transition-shadow"
                >
                  {/* Source Type Badge */}
                  <div className="flex items-start justify-between gap-4 mb-4">
                    <span
                      className={`inline-block px-3 py-1 rounded-full text-xs border ui-text ${sourceTypeBadgeStyle(
                        result.type
                      )}`}
                    >
                      {sourceTypeLabel(result.type)}
                    </span>
                    <div className="flex gap-3 text-sm text-[var(--secondary-text)] ui-text">
                      <span>
                        {t('search.relevance')}: {scoreToPercent(result.score)}%
                      </span>
                    </div>
                  </div>

                  {/* Text Content */}
                  <div className="space-y-3 mb-4">
                    <p className="text-lg arabic-text text-[var(--primary-text)] leading-loose">
                      {result.contentPreview}
                    </p>
                    {translations[result.id]?.visible && (
                      <div className="bg-white border border-[var(--soft-sage-green)]/40 rounded-lg px-4 py-3">
                        <div className="text-xs text-[var(--muted-academic-gold)] mb-2 ui-text">
                          English Translation
                        </div>
                        {translations[result.id]?.loading ? (
                          <div className="flex items-center gap-2 text-[var(--secondary-text)] text-sm">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Translating...
                          </div>
                        ) : translations[result.id]?.error ? (
                          <div className="text-sm text-[var(--error-refusal)]">
                            {translations[result.id]?.error}
                          </div>
                        ) : (
                          <div className="english-text text-sm text-[var(--primary-text)] whitespace-pre-wrap">
                            {translations[result.id]?.text}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Metadata */}
                  <div className="flex items-center justify-between pt-4 border-t border-[var(--muted-academic-gold)]/30">
                    <div className="text-sm text-[var(--secondary-text)]">
                      {result.title || result.sourceName ? (
                        <span className="text-[var(--muted-academic-gold)] ui-text">
                          {result.title || result.sourceName}
                        </span>
                      ) : null}
                      {result.author || result.scholar ? (
                        <>
                          {' • '}
                          <span>{result.author || result.scholar}</span>
                        </>
                      ) : null}
                    </div>
                    <Button
                      onClick={() => handleTranslate(result)}
                      variant="ghost"
                      className="text-[var(--deep-scholarly-green)] hover:text-[var(--soft-sage-green)] ui-text"
                    >
                      <Languages className="w-4 h-4 me-2" />
                      {translations[result.id]?.text
                        ? translations[result.id]?.visible
                          ? 'Hide Translation'
                          : 'Show Translation'
                        : 'Translate'}
                    </Button>
                    <Button
                      onClick={() => onViewSource(result)}
                      variant="ghost"
                      className="text-[var(--deep-scholarly-green)] hover:text-[var(--soft-sage-green)] ui-text"
                    >
                      {language === 'ar' ? 'View Source' : 'View Source'}
                      <ExternalLink className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
              {!isLoading && hasSearched && filteredResults.length === 0 && (
                <div className="bg-white border border-[var(--soft-sage-green)]/30 rounded-lg p-6 text-[var(--secondary-text)]">
                  {language === 'ar' ? 'No results yet. Try a new query.' : 'No results yet. Try a new query.'}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
