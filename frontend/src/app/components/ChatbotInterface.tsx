import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { MessageSquare, Send, BookOpen, AlertCircle, CheckCircle, Mic, Loader2, Languages, Pencil, Check, X } from 'lucide-react';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { apiUrl, readError } from '../api';
import type { SearchResult, SourceType } from '../types';
import { renderMarkdown } from '../markdown';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  sources?: SearchResult[];
  disclaimer?: string | null;
  edited?: boolean;
  approved?: boolean;
  approvedId?: string | null;
  approvalStatus?: 'idle' | 'saving' | 'error' | 'done';
  approvalError?: string | null;
}

interface TranslationState {
  text: string;
  visible: boolean;
  loading: boolean;
  error?: string | null;
  cached?: boolean;
}

interface ChatbotInterfaceProps {
  onViewSource?: (source: SearchResult) => void;
}

const CHAT_SESSION_KEY = 'rag_chat_session_v1';

const normalizeSourceType = (value: string): SourceType => {
  if (value === 'quran' || value === 'hadith' || value === 'tafsir' || value === 'fatwa' || value === 'book') {
    return value;
  }
  return 'unknown';
};

const normalizeStoredSources = (sources: any): SearchResult[] | undefined => {
  if (!Array.isArray(sources)) return undefined;
  return sources.map((source) => ({
    id: String(source.id ?? source.chunk_id ?? ''),
    type: normalizeSourceType(String(source.type ?? 'unknown')),
    title: source.title ?? null,
    author: source.author ?? null,
    scholar: source.scholar ?? null,
    sourceName: source.sourceName ?? source.source_name ?? null,
    contentPreview: source.contentPreview ?? source.content_preview ?? '',
    fullContent: source.fullContent ?? source.full_content ?? '',
    score: typeof source.score === 'number' ? source.score : 0,
    reference: source.reference ?? null,
    linkedFrom: source.linkedFrom ?? source.linked_from ?? null,
  }));
};

const loadStoredMessages = (): ChatMessage[] => {
  if (typeof window === 'undefined') return [];
  const stored = sessionStorage.getItem(CHAT_SESSION_KEY);
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        if (!item.id || !item.role) return null;
        return {
          id: String(item.id),
          role: item.role === 'user' || item.role === 'assistant' || item.role === 'error' ? item.role : 'user',
          content: String(item.content ?? ''),
          sources: normalizeStoredSources(item.sources),
          disclaimer: typeof item.disclaimer === 'string' ? item.disclaimer : null,
          edited: Boolean(item.edited),
          approved: Boolean(item.approved),
          approvedId: item.approvedId ?? null,
          approvalStatus: item.approved ? 'done' : 'idle',
          approvalError: null,
        };
      })
      .filter((item): item is ChatMessage => Boolean(item));
  } catch (err) {
    return [];
  }
};

export function ChatbotInterface({ onViewSource }: ChatbotInterfaceProps) {
  const { t, language } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const translationCacheRef = useRef<Map<string, string>>(new Map());
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadStoredMessages());
  const [inputText, setInputText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Record<string, TranslationState>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem(CHAT_SESSION_KEY, JSON.stringify(messages));
  }, [messages]);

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

  const sourceTypeLabel = (type: SourceType) => {
    if (type === 'book') return 'Book';
    if (type === 'unknown') return 'Source';
    return t(`source.${type}`);
  };

  const scoreToPercent = (score: number) => {
    return Math.max(0, Math.min(100, score <= 1 ? Math.round(score * 100) : Math.round(score)));
  };

  const stripHtml = (html: string) => {
    return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  };

  const stripHtmlForEdit = (input: string) => {
    if (!input.includes('<')) {
      return input.replace(/\r\n/g, '\n').trim();
    }
    let text = input
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<\/li>/gi, '\n')
      .replace(/<\/(div|section|article|blockquote|h[1-6]|ul|ol)>/gi, '\n')
      .replace(/<[^>]*>/g, '');

    text = text
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");

    return text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  };

  const sanitizeAnswerHtml = (html: string) => {
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '');
  };

  const updateMessage = (id: string, update: Partial<ChatMessage>) => {
    setMessages((prev) => prev.map((message) => (message.id === id ? { ...message, ...update } : message)));
  };

  const clearTranslation = (id: string) => {
    setTranslations((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const startEditing = (message: ChatMessage) => {
    setEditingId(message.id);
    setEditDraft(stripHtmlForEdit(message.content));
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditDraft('');
  };

  const saveEditing = () => {
    if (!editingId) return;
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    updateMessage(editingId, {
      content: trimmed,
      edited: true,
      approved: false,
      approvedId: null,
      approvalStatus: 'idle',
      approvalError: null,
    });
    clearTranslation(editingId);
    setEditingId(null);
    setEditDraft('');
  };

  const findQuestionForAnswer = (assistantId: string) => {
    const index = messages.findIndex((message) => message.id === assistantId);
    if (index <= 0) return null;
    for (let i = index - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        return messages[i].content;
      }
    }
    return null;
  };

  const buildSourcesPayload = (sources?: SearchResult[]) => {
    if (!sources || sources.length === 0) return null;
    return sources.map((source) => ({
      chunk_id: source.id,
      type: source.type,
      title: source.title ?? null,
      author: source.author ?? null,
      scholar: source.scholar ?? null,
      source_name: source.sourceName ?? null,
      content_preview: source.contentPreview,
      full_content: source.fullContent,
      score: source.score,
    }));
  };

  const handleApprove = async (message: ChatMessage) => {
    if (message.approvalStatus === 'saving' || message.approved) return;
    if (!message.content.trim()) return;

    const question = findQuestionForAnswer(message.id);
    if (!question) {
      updateMessage(message.id, {
        approvalStatus: 'error',
        approvalError: 'Unable to locate the related question for approval.',
      });
      return;
    }

    updateMessage(message.id, { approvalStatus: 'saving', approvalError: null });

    try {
      const response = await fetch(apiUrl('/api/approved'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          answer: stripHtml(message.content),
          sources: buildSourcesPayload(message.sources),
        }),
      });

      if (!response.ok) {
        const messageText = await readError(response);
        throw new Error(messageText || 'Approval failed');
      }

      const data = await response.json();
      updateMessage(message.id, {
        approved: true,
        approvedId: data.id ?? null,
        approvalStatus: 'done',
        approvalError: null,
      });
    } catch (err) {
      updateMessage(message.id, {
        approvalStatus: 'error',
        approvalError: err instanceof Error ? err.message : 'Approval failed',
      });
    }
  };

  const handleSend = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || isStreaming) return;

    const history = messages
      .filter((message) => (message.role === 'user' || message.role === 'assistant') && message.content.trim())
      .map((message) => ({
        role: message.role,
        content: message.role === 'assistant' ? stripHtml(message.content) : message.content,
      }));

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    const assistantId = `assistant-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      userMessage,
      {
        id: assistantId,
        role: 'assistant',
        content: '',
        sources: [],
        disclaimer: null,
        edited: false,
        approved: false,
        approvedId: null,
        approvalStatus: 'idle',
        approvalError: null,
      },
    ]);
    setInputText('');
    setIsStreaming(true);
    setStatusText(null);
    setError(null);

    try {
      const response = await fetch(apiUrl('/api/query/stream'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream',
        },
        body: JSON.stringify({
          query: trimmed,
          history,
        }),
      });

      if (!response.ok || !response.body) {
        const message = await readError(response);
        throw new Error(message || 'Request failed');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let fullAnswer = '';
      let sources: SearchResult[] = [];
      let disclaimer: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split(/\n\n/);
        buffer = events.pop() || '';

        for (const event of events) {
          const trimmedEvent = event.trim();
          if (!trimmedEvent.startsWith('data:')) continue;
          const dataString = trimmedEvent.replace(/^data:\s*/, '');
          if (!dataString) continue;

          let payload: any;
          try {
            payload = JSON.parse(dataString);
          } catch (parseError) {
            continue;
          }
          if (payload.type === 'status') {
            setStatusText(payload.message || null);
          }
          if (payload.type === 'meta') {
            if (payload.translated_query) {
              setStatusText(`Translated query used: ${payload.translated_query}`);
            }
          }
          if (payload.type === 'sources') {
            sources = (payload.sources || []).map((source: any) => ({
              id: source.chunk_id,
              type: normalizeSourceType(String(source.type ?? 'unknown')),
              title: source.title ?? null,
              author: source.author ?? null,
              scholar: source.scholar ?? null,
              sourceName: source.source_name ?? null,
              contentPreview: source.content_preview,
              fullContent: source.full_content,
              score: source.score ?? 0,
              reference: source.reference ?? null,
              linkedFrom: source.linked_from ?? null,
            }));
            updateMessage(assistantId, { sources });
          }
          if (payload.type === 'token') {
            fullAnswer += payload.content || '';
            updateMessage(assistantId, { content: fullAnswer });
          }
          if (payload.type === 'done') {
            fullAnswer = payload.answer || fullAnswer;
            disclaimer = payload.disclaimer ?? null;
            updateMessage(assistantId, { content: fullAnswer, sources, disclaimer });
            setStatusText(null);
          }
          if (payload.type === 'error') {
            throw new Error(payload.message || 'Generation failed');
          }
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Request failed';
      setError(message);
      updateMessage(assistantId, {
        role: 'error',
        content: message,
      });
    } finally {
      setIsStreaming(false);
      setStatusText(null);
    }
  };

  const handleTranscribe = async (file: File) => {
    setIsTranscribing(true);
    setError(null);
    setStatusText(language === 'ar' ? 'Processing audio...' : 'Processing audio...');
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
        setInputText(transcript);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transcription failed');
    } finally {
      setIsTranscribing(false);
      setStatusText(null);
    }
  };

  const startRecording = async () => {
    if (isRecording || isTranscribing) return;
    setError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };
      recorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        audioChunksRef.current = [];
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
        }
        if (blob.size > 0) {
          const file = new File([blob], 'recording.webm', { type: blob.type });
          await handleTranscribe(file);
        } else {
          setStatusText(null);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setStatusText(language === 'ar' ? 'Recording...' : 'Recording...');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Microphone access failed');
      setStatusText(null);
      setIsRecording(false);
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
    setIsRecording(false);
    setStatusText(language === 'ar' ? 'Processing audio...' : 'Processing audio...');
  };

  const handleTranslate = async (message: ChatMessage) => {
    const content = message.content.trim();
    if (!content) return;
    const existing = translations[message.id];

    setTranslations((prev) => {
      const current = prev[message.id];
      if (current?.text) {
        return {
          ...prev,
          [message.id]: { ...current, visible: !current.visible },
        };
      }
      return {
        ...prev,
        [message.id]: { text: '', visible: true, loading: true, error: null },
      };
    });

    if (existing?.text) {
      return;
    }

    try {
      const plainText = stripHtml(content);
      const cacheKey = plainText || content;
      const cached = translationCacheRef.current.get(cacheKey);
      if (cached) {
        setTranslations((prev) => ({
          ...prev,
          [message.id]: { text: cached, visible: true, loading: false, error: null, cached: true },
        }));
        return;
      }

      const sourcesPayload = message.sources?.map((source) => ({
        text: source.fullContent,
        source_type: source.type,
        metadata: {
          title: source.title,
          source: source.sourceName,
          author: source.author,
          scholar: source.scholar,
        },
      })) || null;

      const response = await fetch(apiUrl('/api/translate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: plainText || content, sources: sourcesPayload }),
      });

      if (!response.ok) {
        const messageText = await readError(response);
        throw new Error(messageText || 'Translation failed');
      }

      const data = await response.json();
      const translatedText = data.translated_text || '';
      if (translatedText) {
        translationCacheRef.current.set(cacheKey, translatedText);
      }
      setTranslations((prev) => ({
        ...prev,
        [message.id]: { text: translatedText, visible: true, loading: false, error: null },
      }));
    } catch (err) {
      setTranslations((prev) => ({
        ...prev,
        [message.id]: {
          text: '',
          visible: true,
          loading: false,
          error: err instanceof Error ? err.message : 'Translation failed',
        },
      }));
    }
  };

  const handleSourceClick = (event: MouseEvent<HTMLDivElement>, sources?: SearchResult[]) => {
    const target = event.target as HTMLElement;
    if (target?.tagName?.toLowerCase() !== 'a') return;
    const sourceId = target.getAttribute('data-source-id');
    if (!sourceId || !sources) return;
    const source = sources.find((item) => item.id === sourceId);
    if (source && onViewSource) {
      event.preventDefault();
      onViewSource(source);
    }
  };

  return (
    <div className="min-h-[calc(100vh-80px)] bg-[var(--warm-off-white)]">
      <div className="max-w-6xl mx-auto px-6 py-8 h-[calc(100vh-80px)] flex flex-col">
        {/* Page Title */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <h2 className="text-3xl text-[var(--deep-scholarly-green)]">
            {t('chatbot.title')}
          </h2>
        </div>

        {/* Chat Messages Area */}
        <div className="flex-1 bg-white rounded-lg shadow-md p-6 mb-6 overflow-y-auto space-y-6">
          {messages.map((message) => {
            const isEditing = editingId === message.id;
            const approvalStatus = message.approvalStatus ?? (message.approved ? 'done' : 'idle');
            return (
              <div key={message.id}>
                {message.role === 'user' ? (
                  <div className="flex justify-end">
                    <div className="bg-[var(--deep-scholarly-green)] text-white rounded-lg px-6 py-4 max-w-2xl">
                      <p className="whitespace-pre-wrap">{message.content}</p>
                    </div>
                  </div>
                ) : message.role === 'error' ? (
                  <div className="flex justify-start">
                    <div className="bg-[var(--error-refusal)]/10 border-2 border-[var(--error-refusal)] rounded-lg px-6 py-4 max-w-2xl">
                      <div className="flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-[var(--error-refusal)] flex-shrink-0 mt-1" />
                        <p className="text-[var(--error-refusal)] whitespace-pre-wrap">{message.content}</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-start">
                    <div className="bg-[var(--light-mint-green)] rounded-lg px-6 py-4 max-w-4xl w-full">
                      <div className="flex items-start gap-3 mb-4">
                        <div className="w-8 h-8 bg-[var(--soft-sage-green)] rounded-full flex items-center justify-center flex-shrink-0">
                          <MessageSquare className="w-4 h-4 text-white" />
                        </div>
                        <div className="flex-1">
                          {isEditing ? (
                            <Textarea
                              value={editDraft}
                              onChange={(event) => setEditDraft(event.target.value)}
                              className="min-h-[160px] border-[var(--soft-sage-green)] focus:ring-[var(--soft-sage-green)]"
                            />
                          ) : (
                            <div
                              className="text-[var(--primary-text)] whitespace-pre-wrap"
                              onClick={(event) => handleSourceClick(event, message.sources)}
                              dangerouslySetInnerHTML={{
                                __html: sanitizeAnswerHtml(renderMarkdown(message.content)),
                              }}
                            />
                          )}
                          {(message.edited || approvalStatus !== 'idle' || message.approvalError) && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs ui-text text-[var(--secondary-text)]">
                              {message.edited && <span className="text-[var(--muted-academic-gold)]">Edited</span>}
                              {approvalStatus === 'saving' && (
                                <span className="flex items-center gap-2">
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  Saving to knowledge base...
                                </span>
                              )}
                              {approvalStatus === 'done' && (
                                <span className="flex items-center gap-1 text-[var(--deep-scholarly-green)]">
                                  <CheckCircle className="w-3 h-3" />
                                  Approved
                                </span>
                              )}
                              {approvalStatus === 'error' && message.approvalError && (
                                <span className="text-[var(--error-refusal)]">
                                  {message.approvalError}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          {!isEditing && (
                            <Button
                              onClick={() => handleTranslate(message)}
                              variant="ghost"
                              className="text-[var(--deep-scholarly-green)] hover:text-[var(--soft-sage-green)] ui-text"
                              disabled={!message.content.trim()}
                            >
                              <Languages className="w-4 h-4 me-2" />
                              {translations[message.id]?.text
                                ? translations[message.id]?.visible
                                  ? 'Hide Translation'
                                  : 'Show Translation'
                                : 'Translate'}
                            </Button>
                          )}
                          {isEditing ? (
                            <>
                              <Button
                                onClick={saveEditing}
                                variant="ghost"
                                className="text-[var(--deep-scholarly-green)] hover:text-[var(--soft-sage-green)] ui-text"
                                disabled={!editDraft.trim()}
                              >
                                <Check className="w-4 h-4 me-2" />
                                Save
                              </Button>
                              <Button
                                onClick={cancelEditing}
                                variant="ghost"
                                className="text-[var(--secondary-text)] hover:text-[var(--deep-scholarly-green)] ui-text"
                              >
                                <X className="w-4 h-4 me-2" />
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                onClick={() => startEditing(message)}
                                variant="ghost"
                                className="text-[var(--deep-scholarly-green)] hover:text-[var(--soft-sage-green)] ui-text"
                                disabled={!message.content.trim() || approvalStatus === 'saving'}
                              >
                                <Pencil className="w-4 h-4 me-2" />
                                Edit
                              </Button>
                              <Button
                                onClick={() => void handleApprove(message)}
                                variant="ghost"
                                className="text-[var(--deep-scholarly-green)] hover:text-[var(--soft-sage-green)] ui-text"
                                disabled={!message.content.trim() || approvalStatus === 'saving' || message.approved}
                              >
                                {approvalStatus === 'saving' ? (
                                  <Loader2 className="w-4 h-4 animate-spin me-2" />
                                ) : (
                                  <Check className="w-4 h-4 me-2" />
                                )}
                                {message.approved ? 'Approved' : 'Approve'}
                              </Button>
                            </>
                          )}
                        </div>
                      </div>

                    {message.disclaimer && (
                      <div className="bg-[var(--pale-beige)] border border-[var(--muted-academic-gold)]/40 rounded-lg px-4 py-3 text-sm text-[var(--secondary-text)]">
                        {message.disclaimer}
                      </div>
                    )}

                    {translations[message.id]?.visible && (
                      <div className="mt-4 bg-white border border-[var(--soft-sage-green)]/40 rounded-lg px-4 py-3">
                        <div className="text-xs text-[var(--muted-academic-gold)] mb-2 ui-text">
                          English Translation {translations[message.id]?.cached ? '(cached)' : ''}
                        </div>
                        {translations[message.id]?.loading ? (
                          <div className="flex items-center gap-2 text-[var(--secondary-text)] text-sm">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Translating...
                          </div>
                        ) : translations[message.id]?.error ? (
                          <div className="text-sm text-[var(--error-refusal)]">
                            {translations[message.id]?.error}
                          </div>
                        ) : (
                          <div
                            className="english-text text-sm text-[var(--primary-text)] whitespace-pre-wrap"
                            dangerouslySetInnerHTML={{
                              __html: sanitizeAnswerHtml(renderMarkdown(translations[message.id]?.text || '')),
                            }}
                          />
                        )}
                      </div>
                    )}

                    {/* Sources Section */}
                    {message.sources && message.sources.length > 0 && (
                      <div className="mt-6 pt-6 border-t border-[var(--muted-academic-gold)]/30">
                        <h4 className="mb-4 text-[var(--muted-academic-gold)] flex items-center gap-2">
                          <BookOpen className="w-4 h-4" />
                          {t('chatbot.sources')}
                        </h4>
                        <div className="space-y-4">
                          {message.sources.map((source) => (
                            <div
                              key={source.id}
                              className="bg-white rounded-lg p-4 border border-[var(--soft-sage-green)]/30"
                            >
                              <div className="flex items-start justify-between gap-3 mb-3">
                                <span
                                  className={`inline-block px-2 py-1 rounded text-xs border ui-text ${sourceTypeBadgeStyle(
                                    source.type
                                  )}`}
                                >
                                  {sourceTypeLabel(source.type)}
                                </span>
                                <span className="text-xs text-[var(--secondary-text)] ui-text flex items-center gap-1">
                                  <CheckCircle className="w-3 h-3" />
                                  {scoreToPercent(source.score)}%
                                </span>
                              </div>
                              <p className="arabic-text text-[var(--primary-text)] mb-2">
                                {source.contentPreview}
                              </p>
                              {(source.title || source.sourceName) && (
                                <p className="text-xs text-[var(--muted-academic-gold)] mb-3">
                                  {source.title || source.sourceName}
                                </p>
                              )}
                              {source.linkedFrom && (
                                <p className="text-xs text-[var(--secondary-text)] ui-text mb-3">
                                  ↳ {language === 'ar' ? 'مرتبط بـ' : 'Linked from'} {source.linkedFrom}
                                </p>
                              )}
                              {onViewSource && (
                                <Button
                                  onClick={() => onViewSource(source)}
                                  variant="ghost"
                                  className="text-[var(--deep-scholarly-green)] hover:text-[var(--soft-sage-green)] ui-text"
                                >
                                  View Source
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                )}
              </div>
            );
          })}
          {statusText && (
            <div className="text-sm text-[var(--secondary-text)] ui-text">{statusText}</div>
          )}
          {error && (
            <div className="text-sm text-[var(--error-refusal)] ui-text">{error}</div>
          )}
        </div>

        {/* Input Area */}
        <div className="bg-white rounded-lg shadow-md p-4">
          <div className="flex gap-3">
            <div className="flex-1 relative">
              <Textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={t('chatbot.placeholder')}
                className="min-h-[60px] resize-none border-[var(--soft-sage-green)] focus:ring-[var(--soft-sage-green)]"
              />
              <div className="absolute bottom-3 end-3 flex items-center gap-2">
                <button
                  onClick={() => {
                    if (isRecording) {
                      stopRecording();
                    } else {
                      void startRecording();
                    }
                  }}
                  className={`text-[var(--secondary-text)] hover:text-[var(--deep-scholarly-green)] ${isRecording ? 'text-red-500' : ''}`}
                  aria-label={isRecording ? 'Stop recording' : 'Start recording'}
                  type="button"
                >
                  {isRecording ? <Mic className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[var(--secondary-text)] hover:text-[var(--deep-scholarly-green)]"
                  aria-label="Upload audio"
                  type="button"
                >
                  <Loader2 className={`w-5 h-5 ${isTranscribing ? 'animate-spin' : 'hidden'}`} />
                  {!isTranscribing && <span className="text-xs ui-text">Upload</span>}
                </button>
              </div>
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
              onClick={() => handleSend()}
              className="bg-[var(--deep-scholarly-green)] hover:bg-[var(--deep-scholarly-green)]/90 px-6"
              disabled={isStreaming}
            >
              {isStreaming ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
