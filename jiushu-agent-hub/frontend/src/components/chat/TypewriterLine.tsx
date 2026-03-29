import { useEffect, useState } from 'react';

type Props = {
  text: string;
  msPerChar?: number;
  onComplete?: () => void;
  className?: string;
};

export function TypewriterLine({ text, msPerChar = 16, onComplete, className }: Props) {
  const [len, setLen] = useState(0);
  const [fired, setFired] = useState(false);

  useEffect(() => {
    setLen(0);
    setFired(false);
  }, [text]);

  useEffect(() => {
    if (len >= text.length) {
      if (!fired && onComplete) {
        setFired(true);
        onComplete();
      }
      return;
    }
    const t = window.setTimeout(() => setLen((n) => n + 1), msPerChar);
    return () => window.clearTimeout(t);
  }, [len, text.length, text, onComplete, fired]);

  return <p className={className}>{text.slice(0, len)}</p>;
}
