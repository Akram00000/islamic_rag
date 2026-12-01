import { useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { CheckCircle, AlertCircle, Clock, User, MessageSquare } from 'lucide-react';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

interface ReviewItem {
  id: string;
  type: 'search-result' | 'chatbot-response' | 'translation';
  content: string;
  contentEn: string;
  aiConfidence: number;
  status: 'pending' | 'validated' | 'needs-work';
  submittedBy: string;
  submittedAt: string;
  reviewNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

const mockReviewItems: ReviewItem[] = [
  {
    id: '1',
    type: 'chatbot-response',
    content: 'العدل من أعظم المبادئ في الإسلام، كما ورد في القرآن الكريم...',
    contentEn: 'Justice is among the greatest principles in Islam, as mentioned in the Quran...',
    aiConfidence: 95,
    status: 'pending',
    submittedBy: 'AI System',
    submittedAt: '2025-12-28 10:30',
  },
  {
    id: '2',
    type: 'translation',
    content: 'الترجمة الأكاديمية للنص الفقهي من كتاب الأم للإمام الشافعي',
    contentEn: 'Academic translation of jurisprudential text from Kitab al-Umm by Imam al-Shafii',
    aiConfidence: 88,
    status: 'needs-work',
    submittedBy: 'AI System',
    submittedAt: '2025-12-27 15:45',
    reviewNotes: 'يحتاج إلى مراجعة المصطلحات الفقهية المتخصصة',
    reviewedBy: 'د. أحمد الفقيه',
    reviewedAt: '2025-12-28 09:15',
  },
  {
    id: '3',
    type: 'search-result',
    content: 'نتيجة بحث عن الزكاة في المذهب الحنفي',
    contentEn: 'Search result about Zakat in Hanafi school',
    aiConfidence: 92,
    status: 'validated',
    submittedBy: 'AI System',
    submittedAt: '2025-12-26 14:20',
    reviewNotes: 'المصادر موثقة بشكل صحيح',
    reviewedBy: 'د. فاطمة العالمة',
    reviewedAt: '2025-12-27 11:30',
  },
];

export function ScholarReview() {
  const { t, language } = useLanguage();
  const [selectedTab, setSelectedTab] = useState('pending');
  const [selectedItem, setSelectedItem] = useState<ReviewItem | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  const filteredItems = mockReviewItems.filter((item) => item.status === selectedTab);

  const getStatusConfig = (status: string) => {
    const configs = {
      pending: {
        icon: Clock,
        color: 'var(--warning-review)',
        bg: 'bg-[var(--warning-review)]/10',
        text: 'text-[var(--warning-review)]',
        label: language === 'ar' ? 'قيد المراجعة' : 'Pending Review',
      },
      validated: {
        icon: CheckCircle,
        color: 'var(--success-validated)',
        bg: 'bg-[var(--success-validated)]/10',
        text: 'text-[var(--success-validated)]',
        label: language === 'ar' ? 'تم التحقق' : 'Validated',
      },
      'needs-work': {
        icon: AlertCircle,
        color: 'var(--error-refusal)',
        bg: 'bg-[var(--error-refusal)]/10',
        text: 'text-[var(--error-refusal)]',
        label: language === 'ar' ? 'يحتاج تعديل' : 'Needs Revision',
      },
    };
    return configs[status as keyof typeof configs];
  };

  const handleApprove = (item: ReviewItem) => {
    console.log('Approved:', item.id);
    setSelectedItem(null);
  };

  const handleReject = (item: ReviewItem) => {
    console.log('Rejected:', item.id, 'Note:', reviewNote);
    setReviewNote('');
    setSelectedItem(null);
  };

  return (
    <div className="min-h-[calc(100vh-80px)] bg-[var(--warm-off-white)]">
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Page Title */}
        <div className="mb-8">
          <h2 className="text-3xl mb-2 text-[var(--deep-scholarly-green)]">
            {t('review.title')}
          </h2>
          <p className="text-[var(--secondary-text)]">
            {language === 'ar'
              ? 'مراجعة والتحقق من نتائج الذكاء الاصطناعي لضمان الدقة الأكاديمية'
              : 'Review and validate AI outputs to ensure academic accuracy'}
          </p>
        </div>

        {/* Tabs */}
        <Tabs value={selectedTab} onValueChange={setSelectedTab} className="mb-6">
          <TabsList className="bg-[var(--pale-beige)] p-1">
            <TabsTrigger
              value="pending"
              className="data-[state=active]:bg-[var(--warning-review)] data-[state=active]:text-white"
            >
              <Clock className="w-4 h-4 me-2" />
              {t('review.pending')}
              <span className="ms-2 px-2 py-0.5 rounded-full bg-white/20 text-xs">
                {mockReviewItems.filter((i) => i.status === 'pending').length}
              </span>
            </TabsTrigger>
            <TabsTrigger
              value="validated"
              className="data-[state=active]:bg-[var(--success-validated)] data-[state=active]:text-white"
            >
              <CheckCircle className="w-4 h-4 me-2" />
              {t('review.validated')}
              <span className="ms-2 px-2 py-0.5 rounded-full bg-white/20 text-xs">
                {mockReviewItems.filter((i) => i.status === 'validated').length}
              </span>
            </TabsTrigger>
            <TabsTrigger
              value="needs-work"
              className="data-[state=active]:bg-[var(--error-refusal)] data-[state=active]:text-white"
            >
              <AlertCircle className="w-4 h-4 me-2" />
              {t('review.needs-work')}
              <span className="ms-2 px-2 py-0.5 rounded-full bg-white/20 text-xs">
                {mockReviewItems.filter((i) => i.status === 'needs-work').length}
              </span>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Review Items */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Items List */}
          <div className="space-y-4">
            {filteredItems.map((item) => {
              const statusConfig = getStatusConfig(item.status);
              const StatusIcon = statusConfig.icon;

              return (
                <div
                  key={item.id}
                  className={`bg-white border rounded-lg p-6 cursor-pointer transition-all ${
                    selectedItem?.id === item.id
                      ? 'border-[var(--soft-sage-green)] border-2 shadow-md'
                      : 'border-[var(--soft-sage-green)]/30 hover:border-[var(--soft-sage-green)]/60'
                  }`}
                  onClick={() => setSelectedItem(item)}
                >
                  {/* Header */}
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-center gap-2">
                      <div className={`w-8 h-8 ${statusConfig.bg} rounded-lg flex items-center justify-center`}>
                        <StatusIcon className={`w-4 h-4 ${statusConfig.text}`} />
                      </div>
                      <span className={`text-sm ui-text ${statusConfig.text}`}>
                        {statusConfig.label}
                      </span>
                    </div>
                    <span className="text-xs text-[var(--secondary-text)] ui-text">
                      {item.submittedAt}
                    </span>
                  </div>

                  {/* Content Preview */}
                  <p className="text-[var(--primary-text)] mb-3 line-clamp-2">
                    {language === 'ar' ? item.content : item.contentEn}
                  </p>

                  {/* Metadata */}
                  <div className="flex items-center justify-between text-xs text-[var(--secondary-text)] pt-3 border-t border-[var(--border)]">
                    <span className="ui-text">
                      {language === 'ar' ? 'ثقة الذكاء الاصطناعي' : 'AI Confidence'}: {item.aiConfidence}%
                    </span>
                    <span className="ui-text">
                      {language === 'ar'
                        ? item.type === 'chatbot-response'
                          ? 'رد المساعد'
                          : item.type === 'translation'
                          ? 'ترجمة'
                          : 'نتيجة بحث'
                        : item.type === 'chatbot-response'
                        ? 'Chatbot Response'
                        : item.type === 'translation'
                        ? 'Translation'
                        : 'Search Result'}
                    </span>
                  </div>
                </div>
              );
            })}

            {filteredItems.length === 0 && (
              <div className="bg-[var(--light-mint-green)] rounded-lg p-12 text-center">
                <p className="text-[var(--secondary-text)]">
                  {language === 'ar' ? 'لا توجد عناصر في هذه الفئة' : 'No items in this category'}
                </p>
              </div>
            )}
          </div>

          {/* Review Panel */}
          <div className="lg:sticky lg:top-24 lg:h-fit">
            {selectedItem ? (
              <div className="bg-[var(--light-mint-green)] border border-[var(--soft-sage-green)]/30 rounded-lg p-6">
                <h3 className="text-xl mb-6 text-[var(--deep-scholarly-green)]">
                  {language === 'ar' ? 'تفاصيل المراجعة' : 'Review Details'}
                </h3>

                {/* Full Content */}
                <div className="bg-white rounded-lg p-4 mb-6">
                  <p className="text-[var(--primary-text)] leading-relaxed">
                    {language === 'ar' ? selectedItem.content : selectedItem.contentEn}
                  </p>
                </div>

                {/* AI Confidence */}
                <div className="mb-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-[var(--secondary-text)]">
                      {language === 'ar' ? 'درجة ثقة الذكاء الاصطناعي' : 'AI Confidence Score'}
                    </span>
                    <span className="text-[var(--deep-scholarly-green)] ui-text">
                      {selectedItem.aiConfidence}%
                    </span>
                  </div>
                  <div className="w-full bg-[var(--pale-beige)] rounded-full h-2">
                    <div
                      className="bg-[var(--soft-sage-green)] h-2 rounded-full transition-all"
                      style={{ width: `${selectedItem.aiConfidence}%` }}
                    />
                  </div>
                </div>

                {/* Previous Review Notes */}
                {selectedItem.reviewNotes && (
                  <div className="bg-[var(--soft-sand-gold)] border border-[var(--muted-academic-gold)] rounded-lg p-4 mb-6">
                    <div className="flex items-start gap-2 mb-2">
                      <MessageSquare className="w-4 h-4 text-[var(--muted-academic-gold)] flex-shrink-0 mt-1" />
                      <div className="flex-1">
                        <p className="text-sm text-[var(--muted-academic-gold)] mb-1">
                          {language === 'ar' ? 'ملاحظات المراجعة' : 'Review Notes'}
                        </p>
                        <p className="text-[var(--primary-text)]">{selectedItem.reviewNotes}</p>
                        {selectedItem.reviewedBy && (
                          <p className="text-xs text-[var(--secondary-text)] mt-2">
                            — {selectedItem.reviewedBy} · {selectedItem.reviewedAt}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Review Actions */}
                {selectedItem.status === 'pending' && (
                  <>
                    <div className="mb-4">
                      <label className="block text-sm text-[var(--secondary-text)] mb-2">
                        {language === 'ar' ? 'ملاحظات المراجعة (اختياري)' : 'Review Notes (optional)'}
                      </label>
                      <Textarea
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        placeholder={
                          language === 'ar'
                            ? 'أضف ملاحظاتك هنا...'
                            : 'Add your notes here...'
                        }
                        className="min-h-[100px] border-[var(--soft-sage-green)] focus:ring-[var(--soft-sage-green)]"
                      />
                    </div>

                    <div className="flex gap-3">
                      <Button
                        onClick={() => handleApprove(selectedItem)}
                        className="flex-1 bg-[var(--success-validated)] hover:bg-[var(--success-validated)]/90"
                      >
                        <CheckCircle className="w-4 h-4 me-2" />
                        {language === 'ar' ? 'موافقة' : 'Approve'}
                      </Button>
                      <Button
                        onClick={() => handleReject(selectedItem)}
                        variant="outline"
                        className="flex-1 border-[var(--error-refusal)] text-[var(--error-refusal)] hover:bg-[var(--error-refusal)]/10"
                      >
                        <AlertCircle className="w-4 h-4 me-2" />
                        {language === 'ar' ? 'يحتاج تعديل' : 'Needs Work'}
                      </Button>
                    </div>
                  </>
                )}

                {/* Submission Info */}
                <div className="mt-6 pt-6 border-t border-[var(--muted-academic-gold)]/30">
                  <div className="flex items-center gap-2 text-sm text-[var(--secondary-text)]">
                    <User className="w-4 h-4" />
                    <span>
                      {selectedItem.submittedBy} · {selectedItem.submittedAt}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-[var(--light-mint-green)] rounded-lg p-12 text-center">
                <p className="text-[var(--secondary-text)]">
                  {language === 'ar'
                    ? 'اختر عنصراً من القائمة للمراجعة'
                    : 'Select an item from the list to review'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
