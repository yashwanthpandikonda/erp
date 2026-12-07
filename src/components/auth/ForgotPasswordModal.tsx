import React from 'react';
import { X } from 'lucide-react';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAdminResetDemo?: () => void;
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg border border-[#E3E5E0] max-w-sm w-full p-5 shadow-lg space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-[#E3E5E0]">
          <h2 className="text-sm font-bold text-[#17202A]">Reset your password</h2>
          <button onClick={onClose} className="text-[#5C6670] hover:text-[#17202A] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#5C6670] leading-relaxed">
          Ask your Branch Admin to reset your password. You'll get a temporary password to log in.
        </p>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 bg-[#1F3A56] text-white text-xs font-semibold rounded-md hover:bg-[#13283A] cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
