'use client';
import { useEffect } from 'react';
import { startHeroEngine } from '@/lib/hero-engine';

export default function ScrollEngine() {
  useEffect(() => startHeroEngine(), []);
  return null;
}
