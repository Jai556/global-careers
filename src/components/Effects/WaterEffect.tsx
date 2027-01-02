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
  // The home page is dragged and clicked constantly, so it stays still.
  const isHome = usePathname() === '/';
  const [ripples, setRipples] = useState<Ripple[]>([]);

  useEffect(() => {
    if (isHome || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const handleClick = (e: MouseEvent) => {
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
