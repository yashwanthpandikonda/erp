import React, { useState } from 'react';
import { X, AlertCircle, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { apiClient } from '../../services/apiClient';

interface LifecycleRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  applicationId: string | number;
  appNo: string;
  studentName: string;
  currentStatus: string;
  onSuccess?: () => void;
}

const LIFECYCLE_OPTIONS = [
  { value: 'ON_HOLD', label: 'On Hold', description: 'Candidate requested time to arrange finance or discuss with parents' },
  { value: 'NOT_INTERESTED', label: 'Not Interested', description: 'Candidate explicitly opted out or declined course offerings' },
  { value: 'JOINED_ANOTHER_COLLEGE', label: 'Joined Another College', description: 'Candidate confirmed admission at a different university' },
];

export const LifecycleRequestModal: React.FC<LifecycleRequestModalProps> = ({
  isOpen,
  onClose,
  applicationId,
  appNo,
  studentName,
  currentStatus,
  onSuccess,
}) => {
  const [requestedStatus, setRequestedStatus] = useState<'ON_HOLD' | 'NOT_INTERESTED' | 'JOINED_ANOTHER_COLLEGE'>('ON_HOLD');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!reason.trim()) {
      setError('Please provide a specific justification reason for the lifecycle status request.');
      return;
    }

    setIsSubmitting(true);
    try {
      await apiClient.submitLifecycleRequest(applicationId, {
        requested_status: requestedStatus,
        reason: reason.trim(),
        notes: notes.trim() || undefined,
      });

      setSuccess(true);
      setTimeout(() => {
        setIsSubmitting(false);
        setSuccess(false);
        onClose();
        if (onSuccess) onSuccess();
      }, 1200);
    } catch (err: any) {
      setIsSubmitting(false);
      setError(err?.response?.data?.detail || err?.message || 'Failed to submit lifecycle change request.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#13283A]/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl max-w-lg w-full border border-[#E3E5E0] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lifecycle-modal-title"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E3E5E0] flex items-center justify-between bg-[#F3F4F1]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5 text-[#1F3A56]" />
            </div>
            <div>
              <h2 id="lifecycle-modal-title" className="text-base font-bold text-[#17202A]">
                Request Status Change
              </h2>
              <p className="text-xs text-[#5C6670]">
                Rule 1 & Rule 8: Requires 1 approval by TL or Manager. Pending review does not change official status.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#5C6670] hover:text-[#17202A] rounded-lg hover:bg-[#E3E5E0] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl text-xs text-[#A8271F] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#A8271F]" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3 bg-[#E7F3EC] border border-[#E7F3EC] rounded-xl text-xs text-[#1E7344] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1E7344]" />
              <span>Lifecycle change request submitted successfully for approval!</span>
            </div>
          )}

          {/* Readonly Context */}
          <div className="bg-[#F3F4F1] p-3.5 rounded-xl border border-[#E3E5E0] space-y-1.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-[#5C6670]">Student / App No:</span>
              <span className="font-bold text-[#17202A]">{studentName} ({appNo})</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-[#5C6670]">Current Lifecycle Status:</span>
              <span className="font-semibold text-[#1F3A56] bg-[#E5EBF1] px-2 py-0.5 rounded-md">
                {currentStatus}
              </span>
            </div>
          </div>

          {/* Requested Status */}
          <div>
            <label className="block text-xs font-bold text-[#5C6670] mb-2">
              Requested Status <span className="text-[#A8271F]">*</span>
            </label>
            <div className="space-y-2">
              {LIFECYCLE_OPTIONS.map((opt) => (
                <label
                  key={opt.value}
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                    requestedStatus === opt.value
                      ? 'border-[#1F3A56] bg-[#E5EBF1]/40'
                      : 'border-[#E3E5E0] bg-white hover:bg-[#F3F4F1]'
                  }`}
                >
                  <input
                    type="radio"
                    name="lifecycleStatus"
                    value={opt.value}
                    checked={requestedStatus === opt.value}
                    onChange={() => setRequestedStatus(opt.value as any)}
                    className="mt-0.5 text-[#1F3A56] focus:ring-[#1F3A56]"
                  />
                  <div>
                    <div className="text-xs font-bold text-[#17202A]">{opt.label}</div>
                    <div className="text-[11px] text-[#5C6670] mt-0.5">{opt.description}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Reason */}
          <div>
            <label className="block text-xs font-bold text-[#5C6670] mb-1">
              Reason / Justification <span className="text-[#A8271F]">*</span>
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this status transition is requested..."
              rows={2}
              className="w-full text-xs px-3 py-2 bg-white border border-[#E3E5E0] rounded-xl focus:outline-hidden focus:border-[#1F3A56] text-[#17202A]"
              required
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-bold text-[#5C6670] mb-1">
              Internal Notes (Optional)
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any additional details or remarks for the reviewer..."
              rows={2}
              className="w-full text-xs px-3 py-2 bg-white border border-[#E3E5E0] rounded-xl focus:outline-hidden focus:border-[#1F3A56] text-[#17202A]"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[#E3E5E0] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 border border-[#E3E5E0] rounded-xl text-xs font-semibold text-[#5C6670] hover:bg-[#F3F4F1] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
