"use client";

import { useState, useRef, useEffect } from 'react';
import { Bot, User, Send, Trash2, X, MessageSquare, Loader2 } from 'lucide-react';
import styles from './AIBot.module.css';
import { Job } from '../../types/job';

interface Message {
  role: 'user' | 'model';
  content: string;
}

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
  const initialGreeting = `Hi! I'm the AI Career Assistant for ${job.company_name}. Ask me if your resume fits this ${job.job_title} role, which preferences suit you, or whether you should apply.`;
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', content: initialGreeting }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [resumeMatch, setResumeMatch] = useState<ResumeMatchMeta | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const sendPrompt = async (promptText: string) => {
    const userMessage = promptText.trim();
    if (!userMessage || isLoading) return;

    const history = messages.filter(m => m.content !== initialGreeting);
    setInput('');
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
          { role: 'model', content: data.error || 'Sorry, I encountered an error. Please try again later.' }
        ]);
      }
    } catch {
      setMessages(prev => [...prev, { role: 'model', content: 'Network error. Please check your connection.' }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClear = () => {
    setMessages([{ role: 'model', content: initialGreeting }]);
  };

  if (!isOpen) {
    return (
      <div className={styles.inlineLauncher}>
        <div className={styles.launcherIcon}><Bot size={24} /></div>
        <div className={styles.launcherContent}>
          <h4>Ask {job.company_name} AI</h4>
          <p>Check resume suitability, job preferences, salary, and whether you should apply.</p>
        </div>
        <button className={styles.launcherBtn} onClick={() => setIsOpen(true)} aria-label="Open AI Assistant">
          <MessageSquare size={16} /> Chat
        </button>
      </div>
    );
  }

  return (
    <div className={styles.chatWindow}>
      <div className={styles.header}>
        <div className={styles.headerTitle}>
          <Bot size={20} />
          <span>
            {job.company_name} AI
            {resumeMatch?.hasResume && typeof resumeMatch.matchScore === 'number'
              ? ` · ${resumeMatch.matchScore}% Match`
              : ''}
          </span>
        </div>
        <div className={styles.headerActions}>
          <button onClick={handleClear} className={styles.actionBtn} title="Ask Freshly (Clear History)">
            <Trash2 size={16} />
          </button>
          <button onClick={() => setIsOpen(false)} className={styles.actionBtn} title="Close">
            <X size={18} />
          </button>
        </div>
      </div>

      <div className={styles.messagesContainer}>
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
              <Loader2 size={16} className={styles.spinner} /> Thinking...
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className={styles.inputArea}>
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
        <div className={styles.inputRow}>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void sendPrompt(input)}
            placeholder="Ask about resume fit, roles, visa..."
            className={styles.input}
            disabled={isLoading}
          />
          <button onClick={() => void sendPrompt(input)} disabled={!input.trim() || isLoading} className={styles.sendBtn}>
            <Send size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
