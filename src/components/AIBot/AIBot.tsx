"use client";

import { createPortal } from 'react-dom';
import { useState, useRef, useEffect } from 'react';
import { Bot, User, Send, Trash2, X, MessageSquare, Loader2 } from 'lucide-react';
import styles from './AIBot.module.css';
import { Job } from '../../types/job';

interface Message {
  role: 'user' | 'model';
  content: string;
  /** Shown in the chat only, never sent to the AI: the greeting and error notes. */
  local?: boolean;
}

/** The chat API accepts 10 messages and always needs the new one. */
const MAX_HISTORY = 8;

interface ResumeMatchMeta {
  hasResume: boolean;
  llmConsentGranted: boolean;
  matchScore?: number;
  matchedSkills?: string[];
  fitReason?: string;
}

const QUICK_PROMPTS = [
  'Does my resume fit this job?',
  'Which job preferences suit me best?',
  'Should I apply to this role?'
];

export default function AIBot({ job }: { job: Job }) {
  const greeting: Message = {
    role: 'model',
    local: true,
    content: `Ask me anything about the ${job.job_title} role at ${job.company_name}. I am an AI assistant from Global Careers, not the employer, so check important details with them.`
  };
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([greeting]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [resumeMatch, setResumeMatch] = useState<ResumeMatchMeta | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, isLoading]);

  const sendPrompt = async (promptText: string) => {
    const userMessage = promptText.trim();
    if (!userMessage || isLoading) return;

    const history = messages
      .filter(m => !m.local)
      .slice(-MAX_HISTORY)
      .map(({ role, content }) => ({ role, content }));
    setInput('');
    inputRef.current?.focus();
    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setIsLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: job.job_id,
          messages: [...history, { role: 'user', content: userMessage }],
          jobContext: job
        })
      });

      const data = await response.json();

      if (response.ok) {
        if (data.resumeMatch) {
          setResumeMatch(data.resumeMatch);
        }
        setMessages(prev => [...prev, { role: 'model', content: data.content }]);
      } else {
        setMessages(prev => [
          ...prev,
          { role: 'model', local: true, content: data.error || 'I could not answer that. Please try again in a minute.' }
        ]);
      }
    } catch {
      setMessages(prev => [...prev, { role: 'model', local: true, content: 'I could not connect. Check your internet connection and try again.' }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClear = () => {
    setMessages([greeting]);
  };

  const allowResume = async () => {
    const res = await fetch('/api/user/consent', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ llmConsent: true })
    }).catch(() => null);
    if (res?.ok) setResumeMatch(prev => prev && { ...prev, llmConsentGranted: true });
  };

  if (!isOpen) {
    return (
      <div className={styles.inlineLauncher}>
        <div className={styles.launcherIcon}><Bot size={24} /></div>
        <div className={styles.launcherContent}>
          <h2>Ask AI about this job</h2>
          <p>See how your resume fits and what to check before you apply.</p>
          <p className={styles.disclaimer}>Not run by the employer.</p>
        </div>
        <button className={styles.launcherBtn} onClick={() => setIsOpen(true)}>
          <MessageSquare size={16} /> Ask a question
        </button>
      </div>
    );
  }

  // Rendered on <body>: inside the page it would sit under the sticky site header.
  return createPortal(
    <section className={styles.chatWindow} aria-label="Chat about this job" onKeyDown={e => e.key === 'Escape' && setIsOpen(false)}>
      <div className={styles.header}>
        <div className={styles.headerTitle}>
          <Bot size={20} />
          <span>
            Ask about this job
            {resumeMatch?.hasResume && typeof resumeMatch.matchScore === 'number'
              ? ` · ${resumeMatch.matchScore}% match`
              : ''}
          </span>
        </div>
        <div className={styles.headerActions}>
          <button onClick={handleClear} className={styles.actionBtn} aria-label="Clear chat" title="Clear chat">
            <Trash2 size={16} />
          </button>
          <button onClick={() => setIsOpen(false)} className={styles.actionBtn} aria-label="Close chat" title="Close chat">
            <X size={18} />
          </button>
        </div>
      </div>

      <div className={styles.messagesContainer} role="log" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`${styles.messageWrapper} ${m.role === 'user' ? styles.userWrapper : styles.modelWrapper}`}>
            <div className={styles.avatar}>
              {m.role === 'user' ? <User size={14} /> : <Bot size={14} />}
            </div>
            <div className={`${styles.message} ${m.role === 'user' ? styles.userMessage : styles.modelMessage}`}>
              {m.content}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className={`${styles.messageWrapper} ${styles.modelWrapper}`}>
            <div className={styles.avatar}><Bot size={14} /></div>
            <div className={`${styles.message} ${styles.modelMessage} ${styles.loadingMessage}`}>
              <Loader2 size={16} className={styles.spinner} /> Thinking…
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className={styles.inputArea}>
        {resumeMatch?.hasResume && !resumeMatch.llmConsentGranted && (
          <p className={styles.consentNotice}>
            The AI cannot see your resume because you turned that off.
            <button type="button" className="text-btn" onClick={() => void allowResume()}>Turn it on</button>
          </p>
        )}
        <div className={styles.quickPrompts}>
          {QUICK_PROMPTS.map(prompt => (
            <button
              key={prompt}
              type="button"
              className={styles.quickPromptBtn}
              disabled={isLoading}
              onClick={() => void sendPrompt(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>
        <p className={styles.disclaimer}>This AI is not run by the employer. Check visa and pay with them.</p>
        <form className={styles.inputRow} onSubmit={e => { e.preventDefault(); void sendPrompt(input); }}>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            aria-label="Your question"
            autoFocus
            ref={inputRef}
            maxLength={1500}
            placeholder="Ask about fit, pay or visas"
            className={styles.input}
          />
          <button type="submit" aria-label="Send" disabled={!input.trim() || isLoading} className={styles.sendBtn}>
            <Send size={18} />
          </button>
        </form>
      </div>
    </section>,
    document.body
  );
}
