import { marked } from 'marked';

marked.setOptions({
  gfm: true,
  breaks: true,
});

export const renderMarkdown = (text: string) => {
  const input = text || '';
  return marked.parse(input) as string;
};
