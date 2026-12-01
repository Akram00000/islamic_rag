import { useLanguage } from '../contexts/LanguageContext';
import { Search, MessageSquare, BookOpen, BookText } from 'lucide-react';
import { Button } from './ui/button';

interface HeaderProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

export function Header({ currentPage, onNavigate }: HeaderProps) {
  const { language, toggleLanguage, t } = useLanguage();

  const navItems = [
    { id: 'search', label: t('nav.search'), icon: Search },
    { id: 'chatbot', label: t('nav.chatbot'), icon: MessageSquare },
    { id: 'word-analysis', label: t('nav.analysis'), icon: BookText },
  ];

  const isActive = (pageId: string) => {
    if (currentPage === 'source-viewer' && pageId === 'search') return true;
    return currentPage === pageId;
  };

  return (
    <header className="bg-[var(--deep-scholarly-green)] text-white shadow-md sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-6 py-4">
        <div className="flex items-center justify-between gap-6">
          {/* Logo and Platform Name */}
          <button
            onClick={() => onNavigate('landing')}
            className="flex items-center gap-3 hover:opacity-80 transition-opacity"
          >
            <div className="w-10 h-10 bg-[var(--soft-sage-green)] rounded-lg flex items-center justify-center">
              <BookOpen className="w-6 h-6 text-[var(--deep-scholarly-green)]" />
            </div>
            <h1 className="text-xl ui-text">{t('platform.name')}</h1>
          </button>

          {/* Navigation */}
          <nav className="flex-1 flex items-center justify-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActivePage = isActive(item.id);
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`px-4 py-2 rounded-lg flex items-center gap-2 transition-all ui-text ${
                    isActivePage
                      ? 'bg-[var(--soft-sage-green)] text-[var(--deep-scholarly-green)]'
                      : 'hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="hidden lg:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Language Toggle */}
          <Button
            onClick={toggleLanguage}
            variant="outline"
            className="bg-white/10 border-white/20 text-white hover:bg-white/20 hover:text-white ui-text"
          >
            {language === 'ar' ? 'EN' : 'AR'}
          </Button>
        </div>
      </div>
    </header>
  );
}
