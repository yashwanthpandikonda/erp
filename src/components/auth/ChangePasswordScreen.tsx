import React, { useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';

interface ChangePasswordScreenProps {
  onPasswordChanged?: () => void;
  onLogout?: () => void;
}

export const ChangePasswordScreen: React.FC<ChangePasswordScreenProps> = ({
  onPasswordChanged,
  onLogout,
}) => {
  const { user, updatePasswordCompleted, logout } = useAuth();

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live password validation checklist
  const hasMinLength = newPassword.length >= 8;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasLower = /[a-z]/.test(newPassword);
  const hasDigit = /[0-9]/.test(newPassword);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{}|;:,.<>?/~`]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  const allRulesPassed =
    hasMinLength &&
    hasUpper &&
    hasLower &&
    hasDigit &&
    hasSpecial &&
    passwordsMatch &&
    oldPassword.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!oldPassword) {
      setError('Temporary password is required.');
      return;
    }

    if (!allRulesPassed) {
      setError('Please satisfy all password rules below.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.changePassword(oldPassword, newPassword, confirmPassword);
      const updatedUser = res.user
        ? {
            ...user,
            ...res.user,
            mustChangePassword: false,
          }
        : {
            ...user,
            mustChangePassword: false,
          };
      updatePasswordCompleted(updatedUser);
      if (onPasswordChanged) {
        onPasswordChanged();
      }
    } catch (err: any) {
      setError(err.message || 'Could not update password. Check your temporary password and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    logout();
    if (onLogout) {
      onLogout();
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F4F1] flex flex-col justify-center items-center py-10 px-4 sm:px-6">
      <div className="w-full max-w-[400px]">
        {/* Title and one-line subtitle */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-[10px] bg-[#13283A] text-[#C98A24] font-bold text-lg mb-2.5 shadow-sm border border-[#C98A24]/30">
            DD
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[#17202A]">Set your new password</h1>
          <p className="text-xs text-[#5C6670] mt-1">
            You're using a temporary password. Choose a new one to continue.
          </p>
        </div>

        {/* Change Password Surface Card */}
        <div className="bg-white rounded-[10px] border border-[#E3E5E0] p-6 sm:p-7 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Old / Temporary Password */}
            <div>
              <label htmlFor="old-pass" className="block text-xs font-semibold text-[#17202A] mb-1.5">
                Temporary password
              </label>
              <div className="relative flex items-center">
                <input
                  id="old-pass"
                  type={showOld ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Enter temporary password"
                  className="w-full pl-3 pr-10 py-2 text-sm border border-[#E3E5E0] rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#1F3A56] focus:border-[#1F3A56] text-[#17202A] bg-white transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowOld(!showOld)}
                  className="absolute right-3 text-[#5C6670] hover:text-[#17202A] cursor-pointer"
                  title={showOld ? 'Hide' : 'Show'}
                >
                  {showOld ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* New Password */}
            <div>
              <label htmlFor="new-pass" className="block text-xs font-semibold text-[#17202A] mb-1.5">
                New password
              </label>
              <div className="relative flex items-center">
                <input
                  id="new-pass"
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Choose strong password"
                  className="w-full pl-3 pr-10 py-2 text-sm border border-[#E3E5E0] rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#1F3A56] focus:border-[#1F3A56] text-[#17202A] bg-white transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNew(!showNew)}
                  className="absolute right-3 text-[#5C6670] hover:text-[#17202A] cursor-pointer"
                  title={showNew ? 'Hide' : 'Show'}
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div>
              <label htmlFor="confirm-pass" className="block text-xs font-semibold text-[#17202A] mb-1.5">
                Confirm new password
              </label>
              <div className="relative flex items-center">
                <input
                  id="confirm-pass"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full pl-3 pr-10 py-2 text-sm border border-[#E3E5E0] rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#1F3A56] focus:border-[#1F3A56] text-[#17202A] bg-white transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  className="absolute right-3 text-[#5C6670] hover:text-[#17202A] cursor-pointer"
                  title={showConfirm ? 'Hide' : 'Show'}
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Password Requirement Checklist */}
            <div className="p-3 bg-[#F3F4F1] border border-[#E3E5E0] rounded-md space-y-1.5 text-[11px] text-[#5C6670]">
              <div className="font-semibold text-[#17202A] mb-1">Password must have:</div>
              <div className={`flex items-center gap-1.5 ${hasMinLength ? 'text-[#1E7344] font-medium' : ''}`}>
                <span>{hasMinLength ? '✓' : '○'}</span> At least 8 characters
              </div>
              <div className={`flex items-center gap-1.5 ${hasUpper && hasLower ? 'text-[#1E7344] font-medium' : ''}`}>
                <span>{hasUpper && hasLower ? '✓' : '○'}</span> Uppercase and lowercase letters
              </div>
              <div className={`flex items-center gap-1.5 ${hasDigit ? 'text-[#1E7344] font-medium' : ''}`}>
                <span>{hasDigit ? '✓' : '○'}</span> At least one number
              </div>
              <div className={`flex items-center gap-1.5 ${hasSpecial ? 'text-[#1E7344] font-medium' : ''}`}>
                <span>{hasSpecial ? '✓' : '○'}</span> At least one special symbol
              </div>
              <div className={`flex items-center gap-1.5 ${passwordsMatch ? 'text-[#1E7344] font-medium' : ''}`}>
                <span>{passwordsMatch ? '✓' : '○'}</span> Passwords match
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading || !allRulesPassed}
              className="w-full py-2.5 px-4 rounded-md text-sm font-semibold text-white bg-[#1F3A56] hover:bg-[#13283A] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs mt-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loading ? 'Updating password...' : 'Update password'}</span>
            </button>

            {/* Error Message */}
            {error && (
              <div className="pt-2 text-center">
                <p className="text-xs text-[#A8271F] font-medium leading-relaxed">
                  {error}
                </p>
              </div>
            )}
          </form>

          {/* Cancel / Logout link */}
          <div className="mt-4 pt-3 border-t border-[#E3E5E0] text-center">
            <button
              type="button"
              onClick={handleLogout}
              className="text-xs text-[#5C6670] hover:text-[#17202A] font-medium cursor-pointer"
            >
              Log out and return later
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
