import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  className = '',
}) => {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#17202A]/40 transition-opacity duration-150"
        onClick={onClose}
      />

      {/* Sheet Content */}
      <div
        className={`relative w-full max-h-[92vh] bg-white rounded-t-[12px] border-t border-[#E3E5E0] shadow-xl flex flex-col z-50 transform transition-transform duration-150 ease-out ${className}`}
      >
        {/* Grab Handle */}
        <div className="pt-2 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-[#E3E5E0]" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#E3E5E0]">
          <div>
            {title && <h3 className="text-base font-semibold text-[#17202A]">{title}</h3>}
            {subtitle && <p className="text-xs text-[#5C6670] mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-[6px] flex items-center justify-center text-[#5C6670] hover:text-[#17202A] hover:bg-[#F3F4F1] transition-colors"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 flex-1 space-y-4">
          {children}
        </div>

        {/* Sticky Footer */}
        {footer && (
          <div className="p-4 border-t border-[#E3E5E0] bg-white sticky bottom-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
