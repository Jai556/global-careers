"use client";

import { useState, useRef, useEffect } from 'react';
import { Bot, User, Send, Trash2, X, MessageSquare, Loader2 } from 'lucide-react';
import styles from './AIBot.module.css';
import { Job } from '../../types/job';

interface Message {
  role: 'user' | 'model';
  content: string;
}

export default function AIBot({ job }: { job: Job }) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', content: `Hi! I'm the AI Assistant for ${job.company_name}. What would you like to know about this ${job.job_title} role?` }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setIsLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [...messages.filter(m => m.content !== `Hi! I'm the AI Assistant for ${job.company_name}. What would you like to know about this ${job.job_title} role?`), { role: 'user', content: userMessage }],
          jobContext: job
        })
      });

      const data = await response.json();
      
      if (response.ok) {
        setMessages(prev => [...prev, { role: 'model', content: data.content }]);
      } else {
        setMessages(prev => [...prev, { role: 'model', content: "Sorry, I encountered an error. Please try again later." }]);
      }
    } catch (error) {
      setMessages(prev => [...prev, { role: 'model', content: "Network error. Please check your connection." }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClear = () => {
    setMessages([
      { role: 'model', content: `Hi! I'm the AI Assistant for ${job.company_name}. What would you like to know about this ${job.job_title} role?` }
    ]);
  };

  if (!isOpen) {
    return (
      <div className={styles.inlineLauncher}>
        <div className={styles.launcherIcon}><Bot size={24} /></div>
        <div className={styles.launcherContent}>
          <h4>Ask {job.company_name} AI</h4>
          <p>Get instant answers about salary, tech stack, and more.</p>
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
          <span>{job.company_name} AI</span>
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
        <input 
          type="text" 
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          placeholder="Ask about salary, remote policy..."
          className={styles.input}
          disabled={isLoading}
        />
        <button onClick={handleSend} disabled={!input.trim() || isLoading} className={styles.sendBtn}>
          <Send size={18} />
        </button>
      </div>
    </div>
  );
}
