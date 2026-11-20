import { useState } from 'react';
import { Button } from '../../../components/ui/index.jsx';

export default function TrialVideoPlayer({ trial }) {
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (error) return <div role="alert" className="rounded-lg border border-border bg-surface-muted p-5 space-y-3">
    <p>Chưa thể phát video học thử. Hãy thử tải lại hoặc dùng trình duyệt khác.</p>
    <Button variant="secondary" onClick={() => { setError(false); setAttempt(value => value + 1); }}>Tải lại video học thử</Button>
  </div>;
  return <video key={attempt} aria-label={`Video học thử: ${trial.title}`} src={trial.url} controls playsInline preload="metadata" onError={() => setError(true)} className="w-full aspect-video max-h-[65dvh] rounded-lg bg-black" />;
}
