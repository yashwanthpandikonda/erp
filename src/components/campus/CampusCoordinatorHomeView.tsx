import React, { useState, useEffect } from 'react';
import { 
  Users, CheckCircle2, AlertCircle, Clock, Calendar, 
  ArrowRight, Loader2, Sparkles, UserCheck 
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { getISTGreeting } from '../../utils/dateUtils';

interface CampusCoordinatorHomeViewProps {
  onNavigate: (route: string) => void;
}

export const CampusCoordinatorHomeView: React.FC<CampusCoordinatorHomeViewProps> = ({
  onNavigate,
}) => {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Form states
  const [expectedVisitors, setExpectedVisitors] = useState<string>('');
  const [actualVisitors, setActualVisitors] = useState<string>('');
  const [convertedAdmissions, setConvertedAdmissions] = useState<string>('');

  const fetchToday = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getTodayCampusUpdate();
      setData(res);
      if (res) {
        setExpectedVisitors(
          res.expected_visitors !== undefined && res.expected_visitors !== null
            ? String(res.expected_visitors)
            : ''
        );
        setActualVisitors(
          res.actual_visitors !== undefined && res.actual_visitors !== null
            ? String(res.actual_visitors)
            : ''
        );
        setConvertedAdmissions(
          res.converted_admissions !== undefined && res.converted_admissions !== null
            ? String(res.converted_admissions)
            : ''
        );
      }
    } catch (err: any) {
      console.error('Failed to load campus coordinator data:', err);
      setError(err.message || 'Unable to load today update.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchToday();
  }, []);

  // Helper to handle clean numeric typing, Backspace, Ctrl+A, select-all, and leading zeros
  const handleNumericChange = (setter: React.Dispatch<React.SetStateAction<string>>) => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 1 && val.startsWith('0')) {
      val = val.replace(/^0+/, '');
    }
    setter(val);
    setError(null);
  };

  const handleFocus = (getter: string, setter: React.Dispatch<React.SetStateAction<string>>) => (
    e: React.FocusEvent<HTMLInputElement>
  ) => {
    if (getter === '0') {
      setter('');
    }
    e.target.select();
  };

  const handleBlur = (getter: string, setter: React.Dispatch<React.SetStateAction<string>>) => () => {
    if (getter.trim() === '') {
      setter('0');
    }
  };

  const handleMorningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const trimmed = expectedVisitors.trim();
    if (trimmed === '') {
      setError('Please enter a projected visitor headcount (0 or greater).');
      return;
    }
    const expNum = parseInt(trimmed, 10);
    if (isNaN(expNum) || expNum < 0) {
      setError('Please enter a valid visitor count (0 or greater).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.submitCampusMorning(expNum);
      setData(res);
      setSuccessMessage('Morning expected visitor headcount recorded successfully.');
    } catch (err: any) {
      setError(err.message || 'Failed to submit morning headcount.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEveningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const actTrim = actualVisitors.trim();
    const convTrim = convertedAdmissions.trim();

    if (actTrim === '') {
      setError('Please enter the actual visitor count (0 or greater).');
      return;
    }
    if (convTrim === '') {
      setError('Please enter the converted admissions count (0 or greater).');
      return;
    }

    const actNum = parseInt(actTrim, 10);
    const convNum = parseInt(convTrim, 10);

    if (isNaN(actNum) || actNum < 0) {
      setError('Please enter a valid actual visitor count (0 or greater).');
      return;
    }
    if (isNaN(convNum) || convNum < 0) {
      setError('Please enter a valid converted admission count (0 or greater).');
      return;
    }

    if (convNum > actNum) {
      setError('Validation error: Converted admissions cannot exceed actual visitors.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.submitCampusEvening(actNum, convNum);
      setData(res);
      setSuccessMessage('Evening actual visitors and admissions recorded successfully.');
    } catch (err: any) {
      setError(err.message || 'Failed to submit evening results.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4 font-sans animate-pulse max-w-2xl mx-auto">
        <div className="h-32 bg-[#13283A] rounded-2xl" />
        <div className="h-48 bg-white border border-[#E3E5E0] rounded-2xl" />
      </div>
    );
  }

  const isMorningDone = data?.submission_status === 'MORNING_SUBMITTED' || data?.submission_status === 'COMPLETED';
  const isEveningDone = data?.submission_status === 'COMPLETED';

  return (
    <div className="space-y-6 font-sans text-[#17202A] pb-16 w-full max-w-4xl mx-auto text-left">
      {/* ------------------------------------------------------------- */}
      {/* 1. Navy Welcome Banner                                        */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-[#13283A] text-white p-6 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-3">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#1F3A56] text-white uppercase tracking-wider">
                Campus Coordinator
              </span>
              <span className="text-xs text-[#D1D5DB]">
                {data?.branch_name || user.branchName || 'Branch Campus'}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
              {getISTGreeting()}, {user.name}
            </h1>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Daily walk-in visitor headcount & on-campus conversion tracking
            </p>
          </div>

          <button
            onClick={() => onNavigate('/campus/history')}
            className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Clock className="w-4 h-4" />
            <span>View History</span>
          </button>
        </div>
      </div>

      {/* Alert Notices */}
      {error && (
        <div className="p-4 bg-[#FBEBEA] border border-[#A8271F]/30 rounded-xl text-xs text-[#A8271F] flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#A8271F]" />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div className="p-4 bg-[#E7F3EC] border border-[#1E7344]/30 rounded-xl text-xs text-[#1E7344] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1E7344]" />
          <span>{successMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* ------------------------------------------------------------- */}
        {/* Morning Expected Visitors Section                             */}
        {/* ------------------------------------------------------------- */}
        <div className="bg-white border border-[#E3E5E0] rounded-2xl p-6 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#5C6670] uppercase tracking-wider">
                Phase 1: Morning Check-in
              </span>
              {isMorningDone && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E7344] bg-[#E7F3EC] px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Submitted
                </span>
              )}
            </div>
            <h2 className="text-base font-bold text-[#17202A] mt-1">Expected Walk-in Visitors</h2>
            <p className="text-xs text-[#5C6670] mt-0.5">
              Record the projected student & parent visitors expected on campus today.
            </p>
          </div>

          <form onSubmit={handleMorningSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#17202A] mb-1">
                Projected Visitors Today
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                placeholder="0"
                value={expectedVisitors}
                onChange={handleNumericChange(setExpectedVisitors)}
                onFocus={handleFocus(expectedVisitors, setExpectedVisitors)}
                onBlur={handleBlur(expectedVisitors, setExpectedVisitors)}
                className="w-full px-3 py-2 text-sm border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#1F3A56] font-mono text-[#17202A]"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isMorningDone ? 'Update Expected Count' : 'Submit Morning Headcount'}</span>
            </button>
          </form>
        </div>

        {/* ------------------------------------------------------------- */}
        {/* Evening Actual Results Section                                */}
        {/* ------------------------------------------------------------- */}
        <div className="bg-white border border-[#E3E5E0] rounded-2xl p-6 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#5C6670] uppercase tracking-wider">
                Phase 2: Evening Reconciliation
              </span>
              {isEveningDone && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E7344] bg-[#E7F3EC] px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Day Completed
                </span>
              )}
            </div>
            <h2 className="text-base font-bold text-[#17202A] mt-1">Actual Visitors & Conversions</h2>
            <p className="text-xs text-[#5C6670] mt-0.5">
              Record final visitor turnout and confirmed student admissions before closing campus.
            </p>
          </div>

          <form onSubmit={handleEveningSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#17202A] mb-1">
                Actual Visitors Count
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                placeholder="0"
                value={actualVisitors}
                onChange={handleNumericChange(setActualVisitors)}
                onFocus={handleFocus(actualVisitors, setActualVisitors)}
                onBlur={handleBlur(actualVisitors, setActualVisitors)}
                className="w-full px-3 py-2 text-sm border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#1F3A56] font-mono text-[#17202A]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17202A] mb-1">
                Converted Admissions
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                placeholder="0"
                value={convertedAdmissions}
                onChange={handleNumericChange(setConvertedAdmissions)}
                onFocus={handleFocus(convertedAdmissions, setConvertedAdmissions)}
                onBlur={handleBlur(convertedAdmissions, setConvertedAdmissions)}
                className="w-full px-3 py-2 text-sm border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#1F3A56] font-mono text-[#17202A]"
                required
              />
              <span className="text-[10px] text-[#5C6670] mt-0.5 block">
                Must not exceed actual visitors ({actualVisitors || '0'}).
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#1E7344] hover:bg-[#155A34] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isEveningDone ? 'Update Evening Results' : 'Submit Final Evening Results'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
