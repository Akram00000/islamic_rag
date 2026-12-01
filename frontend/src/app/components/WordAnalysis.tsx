import { useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { Search, Loader2 } from 'lucide-react';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { apiUrl, readError } from '../api';
import { renderMarkdown } from '../markdown';

interface WordAnalysisProps {}

const FEATURED_WORDS = [
  {
    term: 'التوحيد',
    descriptionAr: 'إفراد الله بالعبادة وتنزيهه عن الشرك.',
    descriptionEn: 'Affirming God’s oneness and rejecting associating partners.',
  },
  {
    term: 'الإيمان',
    descriptionAr: 'التصديق القلبي مع القول والعمل.',
    descriptionEn: 'Faith as belief with speech and practice.',
  },
  {
    term: 'التقوى',
    descriptionAr: 'امتثال الأوامر واجتناب النواهي.',
    descriptionEn: 'God-consciousness through obedience and avoidance of sin.',
  },
  {
    term: 'الإحسان',
    descriptionAr: 'إتقان العبادة ومراقبة الله.',
    descriptionEn: 'Excellence in worship and awareness of God.',
  },
  {
    term: 'الشريعة',
    descriptionAr: 'منظومة الأحكام والتشريعات الإسلامية.',
    descriptionEn: 'The Islamic legal and ethical framework.',
  },
  {
    term: 'الفقه',
    descriptionAr: 'فهم الأحكام العملية من أدلتها.',
    descriptionEn: 'Understanding practical rulings from their evidence.',
  },
  {
    term: 'الزكاة',
    descriptionAr: 'حق مالي واجب لتطهير المال.',
    descriptionEn: 'Obligatory almsgiving that purifies wealth.',
  },
  {
    term: 'الصلاة',
    descriptionAr: 'عبادة يومية بأركان محددة.',
    descriptionEn: 'Daily ritual prayer with defined pillars.',
  },
  {
    term: 'الصبر',
    descriptionAr: 'الثبات على الطاعة والابتلاء.',
    descriptionEn: 'Steadfastness in obedience and trials.',
  },
  {
    term: 'النية',
    descriptionAr: 'قصد القلب للعمل.',
    descriptionEn: 'The heart’s intention behind an act.',
  },
];

export function WordAnalysis({}: WordAnalysisProps) {
  const { t, language } = useLanguage();
  const [searchTerm, setSearchTerm] = useState('');
  const [analysis, setAnalysis] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sanitizeAnswerHtml = (html: string) => {
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '');
  };

  const handleSearch = async (override?: string) => {
    const term = (override ?? searchTerm).trim();
    if (!term) return;
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(apiUrl('/api/word-analysis'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          term,
          language,
        }),
      });

      if (!response.ok) {
        const message = await readError(response);
        throw new Error(message || 'Request failed');
      }

      const data = await response.json();
      setAnalysis(data.analysis || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-80px)] bg-[var(--warm-off-white)]">
      <div className="max-w-7xl mx-auto px-6 py-8">
        <h2 className="text-3xl mb-8 text-[var(--deep-scholarly-green)]">
          {t('word.title')}
        </h2>

        <div className="bg-white rounded-lg shadow-md p-6 mb-8">
          <div className="flex gap-3">
            <div className="flex-1 relative">
              <Search className="absolute top-1/2 -translate-y-1/2 start-4 w-5 h-5 text-[var(--secondary-text)]" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSearch();
                  }
                }}
                placeholder={language === 'ar' ? 'ابحث عن كلمة عربية...' : 'Search for an Arabic word...'}
                className="ps-12 py-6 border-[var(--soft-sage-green)] focus:ring-[var(--soft-sage-green)]"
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
          {error && (
            <p className="mt-3 text-sm text-[var(--error-refusal)] ui-text">{error}</p>
          )}
        </div>

        <div className="mb-8">
          <h3 className="text-xl text-[var(--deep-scholarly-green)] mb-4">
            {language === 'ar' ? 'مصطلحات مشهورة' : 'Famous Terms'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {FEATURED_WORDS.map((item) => (
              <button
                key={item.term}
                onClick={() => {
                  setSearchTerm(item.term);
                  void handleSearch(item.term);
                }}
                className="bg-[var(--light-mint-green)] border border-[var(--soft-sage-green)]/30 rounded-lg p-4 text-start hover:shadow-md transition-shadow"
                type="button"
              >
                <div className="flex items-center justify-between gap-3 mb-2">
                  <span className="text-lg arabic-text text-[var(--deep-scholarly-green)]">
                    {item.term}
                  </span>
                  <span className="text-xs text-[var(--secondary-text)] ui-text">
                    {language === 'ar' ? 'اضغط للتحليل' : 'Click to analyze'}
                  </span>
                </div>
                <p className="text-sm text-[var(--secondary-text)]">
                  {language === 'ar' ? item.descriptionAr : item.descriptionEn}
                </p>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-[var(--light-mint-green)] border border-[var(--soft-sage-green)]/30 rounded-lg p-6">
              <h3 className="text-xl text-[var(--deep-scholarly-green)] mb-4">
                {t('word.meanings')}
              </h3>
              {analysis ? (
                <div
                  className="text-[var(--primary-text)] leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: sanitizeAnswerHtml(renderMarkdown(analysis)) }}
                />
              ) : (
                <p className="text-[var(--secondary-text)]">
                  {language === 'ar'
                    ? 'أدخل كلمة لعرض معانيها مع الاستشهاد.'
                    : 'Enter a term to see meanings with citations.'}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="bg-white border border-[var(--soft-sage-green)]/30 rounded-lg p-6 sticky top-24">
              <h3 className="text-lg text-[var(--deep-scholarly-green)] mb-4">
                {t('word.sources')}
              </h3>
              <p className="text-sm text-[var(--secondary-text)]">
                {language === 'ar'
                  ? 'يعرض التحليل من النموذج مباشرة دون قائمة مصادر.'
                  : 'Analysis is generated directly by the model without a source list.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
