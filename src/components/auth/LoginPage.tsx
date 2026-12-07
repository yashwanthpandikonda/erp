import React, { useState, useEffect } from 'react';

const DevQuickLogins = import.meta.env.DEV
  ? React.lazy(() => import('./DevQuickLogins'))
  : null;
import { Eye, EyeOff, Loader2, ShieldCheck, ArrowLeft, RefreshCw, KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';

interface LoginPageProps {
  onLoginSuccess: () => void;
  sessionExpiredNotice?: string | null;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  sessionExpiredNotice,
}) => {
  const { loginWithCredentials, verifyOtp } = useAuth();

  const [step, setStep] = useState<'CREDENTIALS' | 'OTP'>('CREDENTIALS');
  const [challengeId, setChallengeId] = useState<string>('');
  const [maskedPhone, setMaskedPhone] = useState<string>('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [otp, setOtp] = useState<string>('');
  const [cooldown, setCooldown] = useState<number>(0);

  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showForgotNote, setShowForgotNote] = useState(false);

  // Cooldown countdown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = setInterval(() => {
      setCooldown((c) => (c > 1 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldown]);

  const handleMobileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    let cleaned = e.target.value.replace(/\D/g, '');
    if (cleaned.length === 12 && cleaned.startsWith('91')) {
      cleaned = cleaned.slice(2);
    } else if (cleaned.length === 11 && cleaned.startsWith('0')) {
      cleaned = cleaned.slice(1);
    }
    cleaned = cleaned.slice(0, 10);

    if (cleaned.length > 0 && !['6', '7', '8', '9'].includes(cleaned[0])) {
      setErrorMessage('Mobile number must start with 9, 8, 7, or 6.');
      return;
    }
    setMobile(cleaned);
  };

  const mapAuthError = (rawError: string): string => {
    const err = (rawError || '').toLowerCase();
    if (err.includes('locked') || err.includes('too many') || err.includes('429')) {
      return 'Too many attempts. Try again in 15 minutes.';
    }
    if (err.includes('start with') || err.includes('9, 8, 7') || err.includes('6, 7, 8') || err.includes('digit mobile') || err.includes('valid 10-digit')) {
      return 'Mobile number must start with 9, 8, 7, or 6.';
    }
    if (err.includes('inactive')) {
      return 'Your account is inactive. Contact your Branch Admin.';
    }
    if (err.includes('network') || err.includes('fetch') || err.includes('failed to fetch') || err.includes('connection')) {
      return "Can't connect. Check your internet and try again.";
    }
    if (err.includes('incorrect') || err.includes('invalid') || err.includes('401')) {
      return 'Mobile number or password is incorrect.';
    }
    return rawError || 'Mobile number or password is incorrect.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const clean = mobile.replace(/\D/g, '');
    if (clean.length > 0 && !['6', '7', '8', '9'].includes(clean[0])) {
      setErrorMessage('Mobile number must start with 9, 8, 7, or 6.');
      return;
    }
    if (clean.length !== 10) {
      setErrorMessage('Please enter a valid 10-digit mobile number starting with 9, 8, 7, or 6.');
      return;
    }
    if (!password) {
      setErrorMessage('Mobile number or password is incorrect.');
      return;
    }

    setLoading(true);
    try {
      const res = await loginWithCredentials(clean, password);
      if (res.requires_otp) {
        setChallengeId(res.challenge_id || '');
        setMaskedPhone(res.masked_phone || `+91 ******${clean.slice(-4)}`);
        setDevOtp(res.dev_otp || null);
        setStep('OTP');
        setCooldown(30);
      } else if (res.success) {
        onLoginSuccess();
      } else {
        setErrorMessage(mapAuthError(res.error || ''));
      }
    } catch (err: any) {
      setErrorMessage(mapAuthError(err.message || ''));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanOtp = otp.replace(/\D/g, '');
    if (cleanOtp.length < 6) {
      setErrorMessage('Please enter the complete 6-digit verification code.');
      return;
    }

    setLoading(true);
    try {
      const res = await verifyOtp(challengeId, cleanOtp);
      if (res.success) {
        onLoginSuccess();
      } else {
        setErrorMessage(res.error || 'Incorrect verification code. Please check and try again.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Incorrect verification code. Please check and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0) return;
    setErrorMessage(null);
    setLoading(true);
    try {
      const res = await apiClient.resendOtp(challengeId);
      if (res.challenge_id) {
        setChallengeId(res.challenge_id);
        if (res.dev_otp) setDevOtp(res.dev_otp);
        setCooldown(30);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to resend code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F4F1] flex flex-col justify-center items-center py-10 px-4 sm:px-6">
      <div className="w-full max-w-[400px]">
        {/* Header: Company logo + "Dreams and Degrees" + small "Callers ERP" */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-[10px] bg-[#13283A] text-[#C98A24] font-bold text-lg mb-2.5 shadow-sm border border-[#C98A24]/30">
            DD
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[#17202A]">Dreams and Degrees</h1>
          <p className="text-xs text-[#5C6670] font-medium mt-0.5">Callers ERP</p>
        </div>

        {/* Login Surface Card */}
        <div className="bg-white rounded-[10px] border border-[#E3E5E0] p-6 sm:p-7 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          {sessionExpiredNotice && (
            <div className="mb-4 p-3 bg-[#FBF1E1] border border-[#FBF1E1] rounded-md text-xs text-[#9A5B00] leading-relaxed">
              {sessionExpiredNotice}
            </div>
          )}

          {step === 'CREDENTIALS' ? (
            /* STEP 1: Phone + Password Form */
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="mobile-input" className="block text-xs font-semibold text-[#17202A] mb-1.5">
                  Mobile number
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-sm font-medium text-[#5C6670] select-none pointer-events-none">
                    +91
                  </span>
                  <input
                    id="mobile-input"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="username"
                    maxLength={10}
                    value={mobile}
                    onChange={handleMobileChange}
                    placeholder="10-digit number (starts with 9, 8, 7, 6)"
                    className="w-full pl-12 pr-3 py-2 text-sm border border-[#E3E5E0] rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#1F3A56] focus:border-[#1F3A56] text-[#17202A] font-mono tabular-nums bg-white transition-colors"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="password-input" className="block text-xs font-semibold text-[#17202A]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowForgotNote(true)}
                    className="text-xs text-[#C98A24] hover:underline font-medium cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative flex items-center">
                  <input
                    id="password-input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full pl-3 pr-10 py-2 text-sm border border-[#E3E5E0] rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#1F3A56] focus:border-[#1F3A56] text-[#17202A] bg-white transition-colors"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 text-[#5C6670] hover:text-[#17202A] cursor-pointer"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-md text-sm font-semibold text-white bg-[#1F3A56] hover:bg-[#13283A] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs mt-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loading ? 'Verifying credentials...' : 'Log in'}</span>
              </button>

              {errorMessage && (
                <div className="pt-2 text-center">
                  <p className="text-xs text-[#A8271F] font-medium leading-relaxed">
                    {errorMessage}
                  </p>
                </div>
              )}
            </form>
          ) : (
            /* STEP 2: SMS OTP 2FA Form */
            <form onSubmit={handleVerifyOtp} className="space-y-4 animate-in fade-in-50">
              <div className="text-center space-y-1 mb-2">
                <div className="w-10 h-10 rounded-full bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center mx-auto mb-2">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-bold text-[#17202A]">Two-Factor Authentication</h2>
                <p className="text-xs text-[#5C6670]">
                  Enter the 6-digit code sent to <strong className="text-[#17202A] font-mono">{maskedPhone}</strong>
                </p>
              </div>

              {devOtp && (
                <div className="p-2.5 bg-[#FBF1E1] border border-[#C98A24]/30 rounded-lg text-xs text-[#9A5B00] text-center">
                  <span>Demo Mode OTP: </span>
                  <strong className="font-mono text-[#17202A] font-bold text-sm tracking-widest">{devOtp}</strong>
                </div>
              )}

              <div>
                <label htmlFor="otp-input" className="block text-xs font-semibold text-[#17202A] mb-1.5">
                  6-Digit Verification Code
                </label>
                <div className="relative">
                  <input
                    id="otp-input"
                    type="tel"
                    inputMode="numeric"
                    autoFocus
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="• • • • • •"
                    className="w-full text-center tracking-[0.4em] py-2.5 text-lg font-mono font-bold border border-[#E3E5E0] rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#1F3A56] focus:border-[#1F3A56] text-[#17202A] bg-white transition-colors"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || otp.length < 6}
                className="w-full py-2.5 px-4 rounded-md text-sm font-semibold text-white bg-[#1F3A56] hover:bg-[#13283A] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs mt-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loading ? 'Verifying OTP...' : 'Verify & Continue'}</span>
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStep('CREDENTIALS');
                    setOtp('');
                    setErrorMessage(null);
                  }}
                  className="text-[#5C6670] hover:text-[#17202A] flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Use different mobile</span>
                </button>

                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={cooldown > 0 || loading}
                  className="text-[#C98A24] font-semibold hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer"
                >
                  {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend OTP'}
                </button>
              </div>

              {errorMessage && (
                <div className="pt-2 text-center">
                  <p className="text-xs text-[#A8271F] font-medium leading-relaxed">
                    {errorMessage}
                  </p>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Forgot Password Note Modal */}
        {showForgotNote && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-[10px] border border-[#E3E5E0] p-5 max-w-sm w-full shadow-lg space-y-3">
              <h3 className="text-sm font-bold text-[#17202A]">Reset your password</h3>
              <p className="text-xs text-[#5C6670] leading-relaxed">
                Ask your Branch Admin to reset your password. You'll get a temporary password to log in.
              </p>
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowForgotNote(false)}
                  className="px-3.5 py-1.5 bg-[#1F3A56] text-white text-xs font-semibold rounded-md hover:bg-[#13283A] cursor-pointer"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Development Quick Logins: Lazy-loaded exclusively in local development */}
        {import.meta.env.DEV && DevQuickLogins && (
          <React.Suspense fallback={null}>
            <DevQuickLogins onSelect={(p, pw) => { setMobile(p); setPassword(pw); setStep('CREDENTIALS'); }} />
          </React.Suspense>
        )}
      </div>
    </div>
  );
};
