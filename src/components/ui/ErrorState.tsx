import React from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from './Button';

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Something went wrong',
  message,
  onRetry,
  className = '',
}) => {
  return (
    <div
      className={`bg-[#FBEBEA] rounded-[8px] border border-[#FBEBEA] p-4 text-left flex items-start gap-3 ${className}`}
    >
      <AlertCircle className="w-5 h-5 text-[#A8271F] shrink-0 mt-0.5" />
      <div className="flex-1 space-y-1">
        <h4 className="text-xs font-semibold text-[#A8271F]">{title}</h4>
        <p className="text-xs text-[#A8271F]/90 leading-relaxed">{message}</p>
        {onRetry && (
          <div className="pt-2">
            <Button size="sm" variant="danger" onClick={onRetry}>
              Try again
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
