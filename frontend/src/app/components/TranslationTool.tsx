import { useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { Languages, ArrowRight, Loader2 } from 'lucide-react';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { apiUrl, readError } from '../api';

export function TranslationTool() {
  const { t, language, direction } = useLanguage();
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [provider, setProvider] = useState<string | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleTranslate = async () => {
    const trimmed = sourceText.trim();
    if (!trimmed) return;
    setIsTranslating(true);
    setError(null);
    try {
      const response = await fetch(apiUrl('/api/translate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: trimmed }),
      });

      if (!response.ok) {
        const message = await readError(response);
        throw new Error(message || 'Translation failed');
      }

      const data = await response.json();
      setTranslatedText(data.translated_text || '');
      setProvider(data.provider || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed');
    } finally {
      setIsTranslating(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-80px)] bg-[var(--warm-off-white)]">
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Page Title */}
        <div className="mb-8">
          <h2 className="text-3xl mb-2 text-[var(--deep-scholarly-green)]">
            {t('nav.translation')}
          </h2>
          <p className="text-[var(--secondary-text)]">
            {language === 'ar'
              ? 'Machine-assisted translation with scholarly review.'
              : 'Machine-assisted translation with scholarly review.'}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Source Text (Arabic) */}
          <div className="bg-[var(--light-mint-green)] border border-[var(--soft-sage-green)]/30 rounded-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl text-[var(--deep-scholarly-green)]">
                {language === 'ar' ? 'Arabic Text' : 'Arabic Text'}
              </h3>
              <span className="px-3 py-1 bg-[var(--soft-sage-green)]/20 text-[var(--deep-scholarly-green)] rounded-full text-sm ui-text">
                {language === 'ar' ? 'Arabic' : 'Arabic'}
              </span>
            </div>
            <Textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              className="min-h-[400px] arabic-text text-lg border-[var(--soft-sage-green)] focus:ring-[var(--soft-sage-green)] resize-none"
              dir="rtl"
            />
            <div className="mt-4 flex justify-between items-center">
              <span className="text-sm text-[var(--secondary-text)] ui-text">
                {sourceText.length} {language === 'ar' ? 'characters' : 'characters'}
              </span>
              <Button
                onClick={handleTranslate}
                className="bg-[var(--deep-scholarly-green)] hover:bg-[var(--deep-scholarly-green)]/90"
                disabled={isTranslating}
              >
                {isTranslating ? <Loader2 className="w-4 h-4 me-2 animate-spin" /> : <Languages className="w-4 h-4 me-2" />}
                {language === 'ar' ? 'Translate' : 'Translate'}
              </Button>
            </div>
            {error && (
              <p className="mt-3 text-sm text-[var(--error-refusal)] ui-text">{error}</p>
            )}
          </div>

          {/* Translation Arrow */}
          <div className="hidden lg:flex items-center justify-center absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
            <div className="w-12 h-12 bg-[var(--muted-academic-gold)] rounded-full flex items-center justify-center shadow-lg">
              <ArrowRight className={`w-6 h-6 text-white ${direction === 'rtl' ? 'rotate-180' : ''}`} />
            </div>
          </div>

          {/* Target Text (English) */}
          <div className="bg-white border border-[var(--soft-sage-green)]/30 rounded-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl text-[var(--deep-scholarly-green)]">
                {language === 'ar' ? 'English Translation' : 'English Translation'}
              </h3>
              <span className="px-3 py-1 bg-[var(--soft-sage-green)]/20 text-[var(--deep-scholarly-green)] rounded-full text-sm ui-text">
                {language === 'ar' ? 'English' : 'English'}
              </span>
            </div>
            <Textarea
              value={translatedText}
              onChange={(e) => setTranslatedText(e.target.value)}
              className="min-h-[400px] english-text text-lg border-[var(--soft-sage-green)]/50 focus:ring-[var(--soft-sage-green)] resize-none bg-[var(--pale-beige)]"
              dir="ltr"
              readOnly
            />
            <div className="mt-4 flex justify-between items-center">
              <span className="text-sm text-[var(--secondary-text)] ui-text">
                {translatedText.length} {language === 'ar' ? 'characters' : 'characters'}
              </span>
              {provider && (
                <div className="text-sm text-[var(--secondary-text)] ui-text">
                  Provider: {provider}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Translation Notes */}
        <div className="mt-8 bg-[var(--soft-sand-gold)] border border-[var(--muted-academic-gold)] rounded-lg p-6">
          <h3 className="text-lg text-[var(--muted-academic-gold)] mb-4">
            {language === 'ar' ? 'Translation Notes' : 'Translation Notes'}
          </h3>
          <ul className="space-y-2 text-[var(--primary-text)]">
            <li className="flex items-start gap-2">
              <span className="text-[var(--muted-academic-gold)]">•</span>
              <span>Machine output requires scholarly review before citation.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-[var(--muted-academic-gold)]">•</span>
              <span>For Quranic or Hadith quotations, prefer official translations.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-[var(--muted-academic-gold)]">•</span>
              <span>Translation preserves meaning but may not capture stylistic nuance.</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
