# Islamic Studies Scholarly Research Platform

## Overview
A comprehensive, production-ready web platform for Islamic Studies research powered by NLP and Retrieval-Augmented Generation (RAG). Built with React, TypeScript, and Tailwind CSS.

## Key Features

### 1. **Bilingual Support (Arabic/English)**
- Seamless language switching via AR/EN toggle in header
- Full RTL (Arabic) and LTR (English) layout support
- Proper typography with academic fonts:
  - **Arabic**: Noto Naskh Arabic (optimized for scholarly reading)
  - **English**: Crimson Pro (academic serif font)
  - **UI Elements**: Inter (modern sans-serif)

### 2. **Color System**
The platform uses a carefully crafted academic color palette:

**Primary Colors:**
- Deep Scholarly Green (#1F4D3A) - Headers, navigation, primary buttons
- Soft Sage Green (#6FAF9A) - Secondary buttons, highlights
- Light Mint Green (#E6F2EC) - Card backgrounds

**Accent Colors:**
- Muted Academic Gold (#C9A24D) - Citations, authority indicators
- Soft Sand Gold (#EFE3C2) - Subtle highlights

**Source Type Badges:**
- Qur'ān: Green tones
- Ḥadīth: Warm sand tones
- Tafsīr: Blue tones
- Fatwā: Rose tones

### 3. **Core Screens**

#### A. Landing Page (`/`)
- Mission statement
- Academic disclaimer
- Feature cards for each tool
- Call-to-action to start research

#### B. Research Dashboard (Search)
- Advanced search with speech input support
- Comprehensive filters:
  - Source type (Quran, Hadith, Tafsir, Fatwa)
  - Legal school (Madhhab)
  - Time period
  - Language
- Ranked results with relevance and confidence scores
- Metadata display with proper citations

#### C. RAG Chatbot Interface
- Conversational AI assistant
- Source-anchored responses with inline citations
- Multiple interpretations by different schools of thought
- Provenance tracking for each answer
- Clear refusal states for sensitive queries

#### D. Source Viewer
- Parallel text display:
  - Original Arabic text
  - English translation
- Comprehensive metadata sidebar:
  - Author information
  - Legal school affiliation
  - Historical period
  - Confidence scores
  - Provenance chain
- Historical context sections

#### E. Word Sense Disambiguation
- Multi-meaning analysis of Arabic terms
- Contextual examples from primary sources
- Root word information
- Usage statistics across different text types
- Academic context explanations

#### F. Academic Translation Tool
- Arabic to English translation
- Preservation of technical terminology
- Translation notes and context
- Confidence scoring
- Scholar verification indicators

#### G. Scholar Review Dashboard
- Three-stage workflow:
  - Pending Review
  - Validated
  - Needs Revision
- Review interface for AI outputs
- Annotation and correction capabilities
- Audit trail and provenance tracking
- Confidence scoring system

## File Structure

```
src/
├── app/
│   ├── components/
│   │   ├── Header.tsx              # Navigation with language toggle
│   │   ├── LandingPage.tsx         # Home page
│   │   ├── SearchDashboard.tsx     # Advanced search interface
│   │   ├── ChatbotInterface.tsx    # RAG chatbot
│   │   ├── SourceViewer.tsx        # Detailed source display
│   │   ├── WordAnalysis.tsx        # Word disambiguation
│   │   ├── TranslationTool.tsx     # Translation interface
│   │   ├── ScholarReview.tsx       # Review dashboard
│   │   └── ui/                     # Reusable UI components
│   ├── contexts/
│   │   └── LanguageContext.tsx     # Bilingual state management
│   └── App.tsx                     # Main application router
├── styles/
│   ├── fonts.css                   # Google Fonts imports
│   ├── theme.css                   # Color system & tokens
│   └── index.css                   # Global styles & animations
```

## Design Principles

### Visual Balance (60-30-10 Rule)
- 60% neutral backgrounds (warm off-white, pale beige)
- 30% green tones (mint, sage, deep green)
- 10% gold accents (used for citations and authority)

### Typography Hierarchy
- Headings: Medium weight, clear hierarchy
- Body text: Optimized for long-form reading
- Citations: Gold accent color
- Metadata: Muted secondary color

### User Experience
- **Scholarly**: Professional, academic aesthetic
- **Trustworthy**: Clear provenance and confidence indicators
- **Calm**: Gentle colors, soft shadows, rounded corners
- **Accessible**: High contrast, clear typography, semantic HTML

## Technology Stack
- **React 18.3** - UI framework
- **TypeScript** - Type safety
- **Tailwind CSS 4.x** - Styling system
- **Radix UI** - Accessible component primitives
- **Lucide React** - Icon system

## Mock Data
The platform includes comprehensive mock data to demonstrate:
- Search results from various source types
- Chatbot conversations with multiple interpretations
- Scholar review workflows
- Word analysis examples
- Translation samples

All mock data is academically appropriate and demonstrates the full functionality of each feature.

## Responsive Design
- Desktop-optimized (primary focus)
- Responsive breakpoints for tablets and mobile
- Sticky navigation and sidebars
- Optimized reading experience across devices

## Next Steps for Production
1. **Backend Integration**: Connect to actual NLP/RAG APIs
2. **Database**: Implement source text database
3. **Authentication**: Add scholar/researcher login system
4. **Real-time Collaboration**: Enable multi-scholar review
5. **Advanced Filters**: Expand search capabilities
6. **Export Features**: PDF/citation export
7. **Accessibility Audit**: WCAG 2.1 AA compliance
8. **Performance Optimization**: Code splitting, lazy loading
9. **Analytics**: Research usage tracking
10. **Testing**: Unit and integration tests

## Color Reference

```css
/* Primary Palette */
--deep-scholarly-green: #1F4D3A
--soft-sage-green: #6FAF9A
--light-mint-green: #E6F2EC
--muted-academic-gold: #C9A24D
--soft-sand-gold: #EFE3C2

/* Neutrals */
--warm-off-white: #FAF9F6
--pale-beige: #F3EFE6
--primary-text: #1E1E1E
--secondary-text: #5F6F66
--disabled-text: #9AA6A0

/* Source Types */
--quran-bg: #E1F0E8
--quran-text: #1F4D3A
--hadith-bg: #EFE7D2
--hadith-text: #7A5A1E
--tafsir-bg: #E8EEF5
--tafsir-text: #2F4A6D
--fatwa-bg: #F2E6E6
--fatwa-text: #7A2E2E

/* States */
--success-validated: #2E7D5B
--warning-review: #D4A72C
--error-refusal: #B94A48
```

## Disclaimer
This platform is designed for **research and educational purposes only**. It is not a source of definitive legal rulings (fatāwā). Users should consult qualified Islamic scholars for juridical matters.

---

**Built with academic rigor and respect for Islamic scholarly tradition.**
