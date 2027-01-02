"use client";

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import styles from './WaterEffect.module.css';

interface Ripple {
  id: number;
  x: number;
  y: number;
}

export default function WaterEffect() {
  // The home page is dragged and clicked constantly, so it stays silent.
  const isHome = usePathname() === '/';
  const [ripples, setRipples] = useState<Ripple[]>([]);
  
  // Play droplet sound using Web Audio API
  const playDropletSound = () => {
    try {
      const AudioContext = window.AudioContext || (window as Window & { webkitAudioContext?: typeof window.AudioContext }).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      // "Plop" sound design
      const now = ctx.currentTime;
      osc.frequency.setValueAtTime(400, now);
      osc.frequency.exponentialRampToValueAtTime(600, now + 0.1);
      
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.3, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      
      osc.start(now);
      osc.stop(now + 0.15);
    } catch {
      // Ignore if blocked by browser
    }
  };

  useEffect(() => {
    if (isHome) return;
    const handleClick = (e: MouseEvent) => {
      playDropletSound();
      
      const newRipple = {
        id: Date.now(),
        x: e.clientX,
        y: e.clientY
      };
      
      setRipples(prev => [...prev, newRipple]);
      
      // Remove ripple after animation completes (1s)
      setTimeout(() => {
        setRipples(prev => prev.filter(r => r.id !== newRipple.id));
      }, 1000);
    };

    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [isHome]);

  return (
    <div className={styles.rippleContainer}>
      {ripples.map(r => (
        <div 
          key={r.id} 
          className={styles.ripple} 
          style={{ left: r.x, top: r.y }} 
        />
      ))}
    </div>
  );
}
