import React from 'react';
import type { InteractionFeedback } from '../types';

interface FeedbackToastProps {
  feedback: InteractionFeedback | null;
}

export const FeedbackToast: React.FC<FeedbackToastProps> = ({ feedback }) => {
  if (!feedback) return null;
  return (
    <div
      key={feedback.id}
      className="liquid-glass feedback-toast"
      role="status"
      aria-live="polite"
    >
      {feedback.text}
    </div>
  );
};
