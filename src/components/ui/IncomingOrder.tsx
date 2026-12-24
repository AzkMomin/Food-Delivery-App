// Covers the screen like an incoming call when an order needs a rider or a restaurant.
import { BellRing } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './Button.tsx';

export function IncomingOrder({ title, children, action, onAnswer }: { title: string; children: ReactNode; action: string; onAnswer: () => void }) {
  return (
    <div className="incoming-order" role="alertdialog" aria-modal="true" aria-labelledby="incoming-title" aria-describedby="incoming-text">
      <div className="incoming-card">
        <span className="incoming-bell" aria-hidden="true">
          <BellRing size={40} />
        </span>
        <h2 id="incoming-title">{title}</h2>
        <div id="incoming-text">{children}</div>
        <Button size="lg" onClick={onAnswer} autoFocus>
          {action}
        </Button>
      </div>
    </div>
  );
}
