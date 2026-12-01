import { useState } from 'react';
import { LanguageProvider } from './contexts/LanguageContext';
import { Header } from './components/Header';
import { LandingPage } from './components/LandingPage';
import { SearchDashboard } from './components/SearchDashboard';
import { ChatbotInterface } from './components/ChatbotInterface';
import { WordAnalysis } from './components/WordAnalysis';
import { SourceViewer } from './components/SourceViewer';
import type { SearchResult } from './types';

type Page =
  | 'landing'
  | 'search'
  | 'chatbot'
  | 'word-analysis'
  | 'source-viewer';

export default function App() {
  const [currentPage, setCurrentPage] = useState<Page>('landing');
  const [previousPage, setPreviousPage] = useState<Page>('landing');
  const [selectedSource, setSelectedSource] = useState<SearchResult | null>(null);

  const handleNavigate = (page: string) => {
    setCurrentPage(page as Page);
  };

  const handleViewSource = (source: SearchResult) => {
    setPreviousPage(currentPage);
    setSelectedSource(source);
    setCurrentPage('source-viewer');
  };

  const handleCloseSource = () => {
    setCurrentPage(previousPage);
    setSelectedSource(null);
  };

  return (
    <LanguageProvider>
      <div className="min-h-screen bg-[var(--warm-off-white)]">
        <Header currentPage={currentPage} onNavigate={handleNavigate} />
        
        <div className="animate-fadeIn">
          {currentPage === 'landing' && <LandingPage onNavigate={handleNavigate} />}
          {currentPage === 'search' && <SearchDashboard onViewSource={handleViewSource} />}
          {currentPage === 'chatbot' && <ChatbotInterface onViewSource={handleViewSource} />}
          {currentPage === 'word-analysis' && <WordAnalysis />}
          {currentPage === 'source-viewer' && selectedSource && (
            <SourceViewer source={selectedSource} onClose={handleCloseSource} />
          )}
        </div>
      </div>
    </LanguageProvider>
  );
}

