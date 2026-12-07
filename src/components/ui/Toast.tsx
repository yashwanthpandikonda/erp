import React from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastProps {
  type?: 'success' | 'error' | 'info';
  message: string;
  onClose?: () => void;
  className?: string;
}

export const Toast: React.FC<ToastProps> = ({
  type = 'info',
  message,
  onClose,
  className = '',
}) => {
  const styles = {
    success: 'bg-[#E7F3EC] border-[#E7F3EC] text-[#1E7344]',
    error: 'bg-[#FBEBEA] border-[#FBEBEA] text-[#A8271F]',
    info: 'bg-[#F3F4F1] border-[#E3E5E0] text-[#17202A]',
  };

  const Icon = type === 'success' ? CheckCircle2 : AlertCircle;

  return (
    <div
      className={`rounded-[8px] border p-3 flex items-center justify-between gap-3 text-xs font-medium ${styles[type]} ${className}`}
    >
      <div className="flex items-center gap-2">
        <Icon className="w-4 h-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="text-current opacity-60 hover:opacity-100 p-0.5 rounded transition-opacity"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
