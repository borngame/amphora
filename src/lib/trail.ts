import { useState } from 'react';
import type { Selection } from '../astro/interpret';

/**
 * The info card's trail, browser-style: opening something new cuts off anything ahead of you,
 * back/forward move along it, and closing the card (null) clears it. Capped at 50 steps.
 */
export function useTrail() {
  const [nav, setNav] = useState<{ list: Selection[]; i: number }>({ list: [], i: -1 });
  const sel: Selection | null = nav.i >= 0 ? nav.list[nav.i] : null;
  const setSel = (s: Selection | null) => setNav((n) => {
    if (!s) return n.i < 0 ? n : { list: [], i: -1 };
    const cur = n.i >= 0 ? n.list[n.i] : null;
    if (cur && JSON.stringify(cur) === JSON.stringify(s)) return n;
    const list = [...n.list.slice(0, n.i + 1), s].slice(-50);
    return { list, i: list.length - 1 };
  });
  const goBack = () => setNav((n) => (n.i > 0 ? { ...n, i: n.i - 1 } : n));
  const goForward = () => setNav((n) => (n.i < n.list.length - 1 ? { ...n, i: n.i + 1 } : n));
  const navProps = nav.list.length > 1 ? { onBack: goBack, onForward: goForward, canBack: nav.i > 0, canForward: nav.i < nav.list.length - 1 } : undefined;
  return { sel, setSel, goBack, goForward, navProps };
}
