import React, { createContext, useContext, useState, useEffect } from 'react';

type Language = 'ar' | 'en';
type Direction = 'rtl' | 'ltr';

interface LanguageContextType {
  language: Language;
  direction: Direction;
  toggleLanguage: () => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const translations = {
  ar: {
    // Header
    'platform.name': 'منصة الدراسات الإسلامية',
    'nav.search': 'بحث',
    'nav.chatbot': 'المساعد الذكي',
    'nav.translation': 'الترجمة',
    'nav.analysis': 'تحليل الكلمات',
    'nav.review': 'مراجعة العلماء',
    
    // Landing Page
    'landing.mission': 'منصة بحثية أكاديمية مدعومة بالذكاء الاصطناعي للباحثين والطلاب المتقدمين في الدراسات الإسلامية',
    'landing.disclaimer': 'تنبيه: هذه المنصة أداة بحثية وتعليمية. لا تُعتبر مصدرًا نهائيًا للفتاوى الشرعية. استشر العلماء المؤهلين للمسائل الفقهية.',
    'landing.search.title': 'البحث المتقدم',
    'landing.search.desc': 'ابحث في النصوص الإسلامية الكلاسيكية مع تصفية حسب المصدر والمذهب والفترة الزمنية',
    'landing.chatbot.title': 'المساعد الذكي',
    'landing.chatbot.desc': 'احصل على إجابات موثقة من النصوص مع الإحالات الكاملة والمصادر',
    'landing.translation.title': 'الترجمة الأكاديمية',
    'landing.translation.desc': 'ترجمة دقيقة للنصوص العربية الكلاسيكية إلى الإنجليزية مع الحفاظ على المعنى',
    'landing.analysis.title': 'تحليل المعاني',
    'landing.analysis.desc': 'استكشف المعاني المتعددة للمصطلحات العربية في سياقاتها المختلفة',
    'landing.cta': 'ابدأ البحث',
    
    // Search Dashboard
    'search.title': 'لوحة البحث',
    'search.placeholder': 'ابحث في القرآن والحديث والتفسير...',
    'search.filters': 'التصفية',
    'search.sourceType': 'نوع المصدر',
    'search.madhhab': 'المذهب',
    'search.period': 'الفترة الزمنية',
    'search.language': 'اللغة',
    'search.results': 'النتائج',
    'search.relevance': 'الصلة',
    'search.confidence': 'الثقة',
    
    // Chatbot
    'chatbot.title': 'المساعد البحثي الذكي',
    'chatbot.placeholder': 'اطرح سؤالك البحثي هنا...',
    'chatbot.sources': 'المصادر',
    'chatbot.interpretations': 'التفسيرات',
    'chatbot.refusal': 'عذرًا، هذا السؤال يتطلب استشارة عالم مؤهل.',
    
    // Source Viewer
    'source.original': 'النص الأصلي',
    'source.translation': 'الترجمة',
    'source.metadata': 'بيانات المصدر',
    'source.author': 'المؤلف',
    'source.date': 'التاريخ',
    'source.school': 'المذهب',
    
    // Word Analysis
    'word.title': 'تحليل الكلمات',
    'word.meanings': 'المعاني',
    'word.examples': 'أمثلة سياقية',
    'word.sources': 'المصادر',
    
    // Review Dashboard
    'review.title': 'لوحة المراجعة العلمية',
    'review.pending': 'قيد المراجعة',
    'review.validated': 'تم التحقق',
    'review.needs-work': 'يحتاج تعديل',
    
    // Source Types
    'source.quran': 'قرآن',
    'source.hadith': 'حديث',
    'source.tafsir': 'تفسير',
    'source.fatwa': 'فتوى',
    
    // Common
    'common.close': 'إغلاق',
    'common.apply': 'تطبيق',
    'common.reset': 'إعادة تعيين',
    'common.loading': 'جاري التحميل...',
    'common.error': 'خطأ',
    'common.success': 'نجح',
  },
  en: {
    // Header
    'platform.name': 'Islamic Studies Research Platform',
    'nav.search': 'Search',
    'nav.chatbot': 'AI Assistant',
    'nav.translation': 'Translation',
    'nav.analysis': 'Word Analysis',
    'nav.review': 'Scholar Review',
    
    // Landing Page
    'landing.mission': 'AI-powered academic research platform for scholars and advanced students of Islamic studies',
    'landing.disclaimer': 'Disclaimer: This platform is a research and educational tool. It is not a source of definitive legal rulings (fatāwā). Consult qualified scholars for juridical matters.',
    'landing.search.title': 'Advanced Search',
    'landing.search.desc': 'Search classical Islamic texts with filters for source type, legal school, and time period',
    'landing.chatbot.title': 'AI Research Assistant',
    'landing.chatbot.desc': 'Get source-backed answers with full citations and provenance tracking',
    'landing.translation.title': 'Academic Translation',
    'landing.translation.desc': 'Precise translation of classical Arabic texts to English with meaning preservation',
    'landing.analysis.title': 'Word Sense Analysis',
    'landing.analysis.desc': 'Explore multiple meanings of Arabic terms in different contexts',
    'landing.cta': 'Start Research',
    
    // Search Dashboard
    'search.title': 'Research Dashboard',
    'search.placeholder': 'Search Quran, Hadith, Tafsir...',
    'search.filters': 'Filters',
    'search.sourceType': 'Source Type',
    'search.madhhab': 'Legal School',
    'search.period': 'Time Period',
    'search.language': 'Language',
    'search.results': 'Results',
    'search.relevance': 'Relevance',
    'search.confidence': 'Confidence',
    
    // Chatbot
    'chatbot.title': 'AI Research Assistant',
    'chatbot.placeholder': 'Ask your research question here...',
    'chatbot.sources': 'Sources',
    'chatbot.interpretations': 'Interpretations',
    'chatbot.refusal': 'This question requires consultation with a qualified scholar.',
    
    // Source Viewer
    'source.original': 'Original Text',
    'source.translation': 'Translation',
    'source.metadata': 'Source Metadata',
    'source.author': 'Author',
    'source.date': 'Date',
    'source.school': 'School',
    
    // Word Analysis
    'word.title': 'Word Analysis',
    'word.meanings': 'Meanings',
    'word.examples': 'Contextual Examples',
    'word.sources': 'Sources',
    
    // Review Dashboard
    'review.title': 'Scholarly Review Dashboard',
    'review.pending': 'Pending Review',
    'review.validated': 'Validated',
    'review.needs-work': 'Needs Revision',
    
    // Source Types
    'source.quran': 'Quran',
    'source.hadith': 'Hadith',
    'source.tafsir': 'Tafsir',
    'source.fatwa': 'Fatwa',
    
    // Common
    'common.close': 'Close',
    'common.apply': 'Apply',
    'common.reset': 'Reset',
    'common.loading': 'Loading...',
    'common.error': 'Error',
    'common.success': 'Success',
  }
};

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguage] = useState<Language>('ar');
  const direction: Direction = language === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.setAttribute('dir', direction);
    document.documentElement.setAttribute('lang', language);
    document.body.setAttribute('dir', direction);
  }, [direction, language]);

  const toggleLanguage = () => {
    setLanguage(prev => prev === 'ar' ? 'en' : 'ar');
  };

  const t = (key: string): string => {
    return translations[language][key as keyof typeof translations['ar']] || key;
  };

  return (
    <LanguageContext.Provider value={{ language, direction, toggleLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return context;
}
