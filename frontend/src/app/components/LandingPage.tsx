import { useLanguage } from '../contexts/LanguageContext';
import { Search, MessageSquare, BookOpen, AlertCircle, ArrowRight } from 'lucide-react';
import { Button } from './ui/button';

interface LandingPageProps {
  onNavigate: (page: string) => void;
}

export function LandingPage({ onNavigate }: LandingPageProps) {
  const { t, direction } = useLanguage();

  const features = [
    {
      id: 'search',
      title: t('landing.search.title'),
      description: t('landing.search.desc'),
      icon: Search,
      color: 'var(--deep-scholarly-green)',
    },
    {
      id: 'chatbot',
      title: t('landing.chatbot.title'),
      description: t('landing.chatbot.desc'),
      icon: MessageSquare,
      color: 'var(--soft-sage-green)',
    },
    {
      id: 'word-analysis',
      title: t('landing.analysis.title'),
      description: t('landing.analysis.desc'),
      icon: BookOpen,
      color: 'var(--muted-academic-gold)',
    },
  ];

  return (
    <div className="min-h-[calc(100vh-80px)] bg-[var(--warm-off-white)]">
      {/* Hero Section */}
      <section className="bg-gradient-to-b from-[var(--light-mint-green)] to-transparent py-20 px-6">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-4xl mb-6 text-[var(--deep-scholarly-green)]">
            {t('landing.mission')}
          </h2>

          {/* Disclaimer */}
          <div className="bg-[var(--soft-sand-gold)] border-2 border-[var(--muted-academic-gold)] rounded-lg p-6 mb-10 flex items-start gap-4">
            <AlertCircle className="w-6 h-6 text-[var(--muted-academic-gold)] flex-shrink-0 mt-1" />
            <p className="text-[var(--primary-text)] text-start">
              {t('landing.disclaimer')}
            </p>
          </div>

          <Button
            onClick={() => onNavigate('search')}
            className="bg-[var(--deep-scholarly-green)] hover:bg-[var(--deep-scholarly-green)]/90 text-white px-8 py-6 rounded-lg shadow-lg ui-text"
          >
            {t('landing.cta')}
            <ArrowRight className={`w-5 h-5 ${direction === 'rtl' ? 'rotate-180' : ''}`} />
          </Button>
        </div>
      </section>

      {/* Features Grid */}
      <section className="max-w-7xl mx-auto px-6 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <button
                key={feature.id}
                onClick={() => onNavigate(feature.id)}
                className="bg-[var(--light-mint-green)] border border-[var(--soft-sage-green)]/30 rounded-lg p-8 text-start hover:shadow-lg transition-all group hover:scale-[1.02] hover:border-[var(--soft-sage-green)]"
              >
                <div
                  className="w-14 h-14 rounded-lg flex items-center justify-center mb-4 group-hover:scale-110 transition-transform"
                  style={{ backgroundColor: feature.color }}
                >
                  <Icon className="w-8 h-8 text-white" />
                </div>
                <h3 className="text-2xl mb-3 text-[var(--deep-scholarly-green)] group-hover:text-[var(--soft-sage-green)] transition-colors">
                  {feature.title}
                </h3>
                <p className="text-[var(--secondary-text)]">
                  {feature.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[var(--pale-beige)] py-8 px-6 mt-20">
        <div className="max-w-7xl mx-auto text-center text-[var(--secondary-text)]">
          <p className="ui-text">
            © 2025 Islamic Studies Research Platform · Powered by NLP & RAG Technology
          </p>
        </div>
      </footer>
    </div>
  );
}
