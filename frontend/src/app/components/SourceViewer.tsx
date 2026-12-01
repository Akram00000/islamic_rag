import { useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { BookOpen, User, GraduationCap, Loader2 } from 'lucide-react';
import { Button } from './ui/button';
import { apiUrl, readError } from '../api';
import type { SearchResult, SourceType } from '../types';

interface SourceViewerProps {
  source: SearchResult;
  onClose: () => void;
}

export function SourceViewer({ source, onClose }: SourceViewerProps) {
  const { t, language } = useLanguage();
  const [translatedText, setTranslatedText] = useState('');
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const scoreToPercent = (score: number) => {
    return Math.max(0, Math.min(100, score <= 1 ? Math.round(score * 100) : Math.round(score)));
  };

  const sourceTypeLabel = (type: SourceType) => {
    if (type === 'book') return 'Book';
    if (type === 'unknown') return 'Source';
    return t(`source.${type}`);
  };

  const handleTranslate = async () => {
    if (!source.fullContent.trim() || isTranslating) return;
    setIsTranslating(true);
    setError(null);
    try {
      const response = await fetch(apiUrl('/api/translate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: source.fullContent }),
      });

      if (!response.ok) {
        const message = await readError(response);
        throw new Error(message || 'Translation failed');
      }

      const data = await response.json();
      setTranslatedText(data.translated_text || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed');
    } finally {
      setIsTranslating(false);
    }
  };

  const headerTitle = source.title || source.sourceName || source.id;

  return (
    <div className="min-h-[calc(100vh-80px)] bg-[var(--warm-off-white)]">
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-[var(--deep-scholarly-green)] rounded-lg flex items-center justify-center">
              <BookOpen className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-3xl text-[var(--deep-scholarly-green)]">
                {headerTitle}
              </h2>
              <span
                className={`inline-block px-3 py-1 rounded-full text-xs border ui-text mt-2 ${sourceTypeBadgeStyle(
                  source.type
                )}`}
              >
                {sourceTypeLabel(source.type)}
              </span>
            </div>
          </div>
          <Button
            onClick={onClose}
            variant="outline"
            className="border-[var(--soft-sage-green)] text-[var(--deep-scholarly-green)] hover:bg-[var(--light-mint-green)]"
          >
            {t('common.close')}
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Original Text */}
            <div className="bg-[var(--light-mint-green)] border border-[var(--soft-sage-green)]/30 rounded-lg p-8">
              <h3 className="text-xl mb-6 text-[var(--deep-scholarly-green)] pb-4 border-b-2 border-[var(--muted-academic-gold)]">
                {t('source.original')}
              </h3>
              <p className="arabic-text text-xl text-[var(--primary-text)] leading-loose whitespace-pre-wrap">
                {source.fullContent}
              </p>
            </div>

            {/* Translation */}
            <div className="bg-white border border-[var(--soft-sage-green)]/30 rounded-lg p-8">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl text-[var(--deep-scholarly-green)] pb-4 border-b-2 border-[var(--muted-academic-gold)]">
                  {t('source.translation')}
                </h3>
                <Button
                  onClick={handleTranslate}
                  variant="outline"
                  className="border-[var(--soft-sage-green)] text-[var(--deep-scholarly-green)] hover:bg-[var(--light-mint-green)]"
                  disabled={isTranslating}
                >
                  {isTranslating ? <Loader2 className="w-4 h-4 me-2 animate-spin" /> : null}
                  Translate
                </Button>
              </div>
              {translatedText ? (
                <p className="english-text text-lg text-[var(--primary-text)] leading-relaxed whitespace-pre-wrap">
                  {translatedText}
                </p>
              ) : (
                <p className="text-[var(--secondary-text)]">
                  {language === 'ar'
                    ? 'Translation is available on request.'
                    : 'Translation is available on request.'}
                </p>
              )}
              {error && (
                <p className="mt-3 text-sm text-[var(--error-refusal)] ui-text">{error}</p>
              )}
            </div>
          </div>

          {/* Metadata Sidebar */}
          <div className="lg:col-span-1">
            <div className="bg-[var(--light-mint-green)] border border-[var(--soft-sage-green)]/30 rounded-lg p-6 sticky top-24">
              <h3 className="text-xl mb-6 text-[var(--deep-scholarly-green)] pb-4 border-b-2 border-[var(--muted-academic-gold)]">
                {t('source.metadata')}
              </h3>

              <div className="space-y-6">
                {(source.author || source.scholar) && (
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 bg-[var(--soft-sage-green)] rounded-lg flex items-center justify-center flex-shrink-0">
                      <User className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <p className="text-sm text-[var(--secondary-text)] mb-1">
                        {t('source.author')}
                      </p>
                      <p className="text-[var(--primary-text)]">
                        {source.author || source.scholar}
                      </p>
                    </div>
                  </div>
                )}

                {source.sourceName && (
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 bg-[var(--soft-sage-green)] rounded-lg flex items-center justify-center flex-shrink-0">
                      <GraduationCap className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <p className="text-sm text-[var(--secondary-text)] mb-1">
                        Source
                      </p>
                      <p className="text-[var(--primary-text)]">{source.sourceName}</p>
                    </div>
                  </div>
                )}

                {/* Confidence Score */}
                <div className="pt-6 border-t border-[var(--muted-academic-gold)]/30">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-[var(--secondary-text)]">
                      {language === 'ar' ? 'Confidence Score' : 'Confidence Score'}
                    </span>
                    <span className="text-[var(--success-validated)] ui-text">
                      {scoreToPercent(source.score)}%
                    </span>
                  </div>
                  <div className="w-full bg-[var(--pale-beige)] rounded-full h-2">
                    <div
                      className="bg-[var(--success-validated)] h-2 rounded-full transition-all"
                      style={{ width: `${scoreToPercent(source.score)}%` }}
                    />
                  </div>
                </div>

                <div className="pt-6 border-t border-[var(--muted-academic-gold)]/30">
                  <h4 className="text-sm text-[var(--muted-academic-gold)] mb-3">
                    {language === 'ar' ? 'Provenance Notes' : 'Provenance Notes'}
                  </h4>
                  <div className="space-y-2 text-xs text-[var(--secondary-text)]">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 bg-[var(--success-validated)] rounded-full" />
                      <span>Retrieved from the curated corpus index.</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 bg-[var(--success-validated)] rounded-full" />
                      <span>Use citations when quoting this passage.</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 bg-[var(--success-validated)] rounded-full" />
                      <span>Verify with scholars for legal rulings.</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
