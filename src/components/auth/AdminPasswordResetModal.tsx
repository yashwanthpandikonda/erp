import React, { useState } from 'react';
import { X, Copy, Check, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { apiClient } from '../../services/apiClient';

interface AdminPasswordResetModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetUserId?: string;
  targetUserName?: string;
}

export const AdminPasswordResetModal: React.FC<AdminPasswordResetModalProps> = ({
  isOpen,
  onClose,
  targetUserId,
  targetUserName,
}) => {
  const { user, isBranchAdmin } = useAuth();
  const { employees } = useApp();

  const userPool = employees;
  const eligibleUsers = userPool.filter((u) => {
    if (u.role === 'SUPER_ADMIN') return false;
    if (isBranchAdmin) {
      return u.branchId === user.branchId;
    }
    return true;
  });

  const [selectedUserId, setSelectedUserId] = useState(
    targetUserId || (eligibleUsers[0]?.id || '')
  );
  const [confirmed, setConfirmed] = useState(false);
  const [tempPassword, setTempPassword] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const selectedUser = eligibleUsers.find((u) => u.id === selectedUserId);
  const displayName = targetUserName || selectedUser?.name || 'this employee';

  const handleResetPassword = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiClient.reissueTemporaryPassword(
        selectedUserId,
        'Administrative password reset'
      );
      setTempPassword(res.temporary_password);
      setConfirmed(true);
    } catch (err: any) {
      setError(err.message || 'Failed to reset password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (tempPassword) {
      navigator.clipboard.writeText(tempPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg border border-[#E3E5E0] max-w-sm w-full p-6 shadow-lg space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-[#E3E5E0]">
          <h2 className="text-sm font-bold text-[#17202A]">Reset password</h2>
          <button onClick={onClose} className="text-[#5C6670] hover:text-[#17202A] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-2.5 bg-[#FBEBEA] border border-[#FBEBEA] rounded-md text-xs text-[#A8271F]">
            {error}
          </div>
        )}

        {!confirmed ? (
          /* Step 1: Confirmation Dialog */
          <div className="space-y-3 text-xs text-[#17202A]">
            {!targetUserId && (
              <div>
                <label className="block font-semibold mb-1">Employee</label>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full p-2 border border-[#E3E5E0] rounded-md bg-white text-xs"
                >
                  {eligibleUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role.replace('_', ' ')})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <p className="text-xs text-[#5C6670] leading-relaxed">
              Are you sure you want to reset the password for <strong>{displayName}</strong>?
            </p>
            <p className="text-xs text-[#5C6670]">
              A temporary password will be generated. They must change it on next login.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E3E5E0]">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs text-[#5C6670] hover:bg-[#F3F4F1] border border-[#E3E5E0] rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetPassword}
                disabled={loading || !selectedUserId}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Reset password</span>
              </button>
            </div>
          </div>
        ) : (
          /* Step 2: Show Temporary Password Once with Copy Button */
          <div className="space-y-3 text-xs">
            <p className="text-xs text-[#17202A]">
              New temporary password for <strong>{displayName}</strong>:
            </p>

            <div className="flex items-center gap-2">
              <div className="flex-1 font-mono text-sm font-bold text-[#17202A] bg-[#F3F4F1] px-3 py-2 rounded-md border border-[#E3E5E0] select-all tracking-wider text-center">
                {tempPassword}
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="px-3 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="p-2.5 bg-[#F3F4F1] border border-[#E3E5E0] rounded-md text-[11px] text-[#5C6670]">
              Share this privately. It's shown only once.
            </div>

            <div className="flex justify-end pt-2 border-t border-[#E3E5E0]">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#1F3A56] text-white rounded-md hover:bg-[#13283A] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
