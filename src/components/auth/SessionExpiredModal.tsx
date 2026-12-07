import React from 'react';
import { Clock, ArrowRight } from 'lucide-react';

interface SessionExpiredModalProps {
  isOpen: boolean;
  onClose: () => void;
  onReLogin: () => void;
}

export const SessionExpiredModal: React.FC<SessionExpiredModalProps> = ({
  isOpen,
  onClose,
  onReLogin,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#13283A]/70 flex items-center justify-center p-4">
      <div className="bg-white rounded-[10px] max-w-sm w-full p-6 text-center shadow-lg border border-[#E3E5E0] space-y-4">
        <div className="w-12 h-12 bg-[#FBF1E1] text-[#9A5B00] rounded-full flex items-center justify-center mx-auto border border-[#FBF1E1]">
          <Clock className="w-6 h-6" />
        </div>

        <div>
          <h2 className="text-base font-bold text-[#17202A]">Session expired</h2>
          <p className="text-xs text-[#5C6670] mt-1 leading-relaxed">
            Your session expired after 30 minutes of inactivity. Please log in again to continue.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onReLogin();
          }}
          className="w-full py-2.5 bg-[#1F3A56] hover:bg-[#13283A] text-white font-semibold rounded-md text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <span>Log in again</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
