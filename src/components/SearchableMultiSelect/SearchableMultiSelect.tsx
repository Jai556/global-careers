"use client";

import React, { useState, useRef, useEffect, useId, useMemo } from 'react';
import { ChevronDown, X, Plus, Check } from 'lucide-react';
import type { SelectOption } from '../../data/preferencesCatalog';
import styles from './SearchableMultiSelect.module.css';

interface SearchableMultiSelectProps {
  id?: string;
  options: SelectOption[];
  selected: string[];
  onChange: (nextSelected: string[]) => void;
  placeholder?: string;
  allowCustom?: boolean;
  emptyText?: string;
  ariaLabel?: string;
}

export default function SearchableMultiSelect({
  id,
  options,
  selected,
  onChange,
  placeholder = 'Type to search and select...',
  allowCustom = true,
  emptyText = 'No matching options found.',
  ariaLabel
}: SearchableMultiSelectProps) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const listId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  const selectedLower = useMemo(() => new Set(selected.map(s => s.trim().toLowerCase())), [selected]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 40);

    return options
      .filter(opt => {
        if (opt.label.toLowerCase().includes(q)) return true;
        if (opt.value.toLowerCase().includes(q)) return true;
        if (opt.meta && opt.meta.toLowerCase().includes(q)) return true;
        return Boolean(opt.keywords?.some(k => k.toLowerCase().includes(q)));
      })
      .slice(0, 45);
  }, [options, query]);

  const trimmedQuery = query.trim();
  const hasExactMatch = useMemo(() => {
    if (!trimmedQuery) return true;
    const q = trimmedQuery.toLowerCase();
    return (
      selectedLower.has(q) ||
      options.some(opt => opt.value.toLowerCase() === q || opt.label.toLowerCase() === q)
    );
  }, [trimmedQuery, selectedLower, options]);
  const showCustomOption = allowCustom && Boolean(trimmedQuery) && !hasExactMatch;
  const optionCount = filteredOptions.length + Number(showCustomOption);

  const toggleValue = (value: string) => {
    const clean = value.trim();
    if (!clean) return;
    const lower = clean.toLowerCase();
    if (selectedLower.has(lower)) {
      onChange(selected.filter(item => item.toLowerCase() !== lower));
    } else {
      onChange([...selected, clean]);
    }
    setQuery('');
    setHighlightIndex(0);
    inputRef.current?.focus();
  };

  const removeValue = (value: string) => {
    onChange(selected.filter(item => item !== value));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      return;
    }
    if (e.key === 'Backspace' && !query && selected.length > 0) {
      onChange(selected.slice(0, -1));
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIsOpen(true);
      setHighlightIndex(prev => isOpen ? Math.min(prev + 1, Math.max(0, optionCount - 1)) : 0);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex(prev => Math.max(0, prev - 1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (isOpen && filteredOptions[highlightIndex]) {
        toggleValue(filteredOptions[highlightIndex].value);
      } else if (showCustomOption) {
        toggleValue(trimmedQuery);
      }
    }
  };

  return (
    <div className={styles.wrapper} ref={containerRef}>
      <div
        className={`${styles.controlBox} ${isOpen ? styles.controlBoxOpen : ''}`}
        onClick={() => {
          setIsOpen(true);
          inputRef.current?.focus();
        }}
      >
        {selected.map(item => (
          <span key={item} className={styles.chip}>
            <span>{item}</span>
            <button
              type="button"
              className={styles.chipRemoveBtn}
              aria-label={`Remove ${item}`}
              onClick={e => {
                e.stopPropagation();
                removeValue(item);
              }}
            >
              <X size={13} />
            </button>
          </span>
        ))}

        <div className={styles.inputRow}>
          <input
            id={id}
            ref={inputRef}
            type="text"
            className={styles.input}
            value={query}
            placeholder={selected.length === 0 ? placeholder : 'Add more...'}
            aria-label={ariaLabel || placeholder}
            aria-expanded={isOpen}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={isOpen && highlightIndex < optionCount ? `${listId}-${highlightIndex}` : undefined}
            role="combobox"
            onFocus={() => setIsOpen(true)}
            onChange={e => {
              setQuery(e.target.value);
              setIsOpen(true);
              setHighlightIndex(0);
            }}
            onKeyDown={handleKeyDown}
          />
          <button
            type="button"
            className={styles.toggleBtn}
            aria-label="Toggle options dropdown"
            onClick={e => {
              e.stopPropagation();
              setIsOpen(prev => !prev);
            }}
          >
            <ChevronDown size={16} />
          </button>
        </div>
      </div>

      <div id={listId} className={styles.dropdown} role="listbox" aria-multiselectable="true" hidden={!isOpen}>
        {isOpen && <>
          {optionCount === 0 ? (
            <div className={styles.emptyNotice}>{emptyText}</div>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isSelected = selectedLower.has(opt.value.toLowerCase());
              return (
                <button
                  key={`${opt.value}-${opt.label}`}
                  id={`${listId}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`${styles.optionItem} ${idx === highlightIndex ? styles.optionItemActive : ''} ${
                    isSelected ? styles.optionItemSelected : ''
                  }`}
                  onMouseDown={e => {
                    e.preventDefault();
                    toggleValue(opt.value);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                    {isSelected && <Check size={14} />}
                    <span>{opt.label}</span>
                  </span>
                  {opt.meta && <span className={styles.optionMeta}>{opt.meta}</span>}
                </button>
              );
            })
          )}

          {showCustomOption && (
            <button
              id={`${listId}-${filteredOptions.length}`}
              type="button"
              role="option"
              aria-selected="false"
              className={`${styles.optionItem} ${styles.customAddItem} ${highlightIndex === filteredOptions.length ? styles.optionItemActive : ''}`}
              onMouseDown={e => {
                e.preventDefault();
                toggleValue(trimmedQuery);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <Plus size={14} /> Add &ldquo;{trimmedQuery}&rdquo;
              </span>
            </button>
          )}
        </>}
      </div>
    </div>
  );
}
