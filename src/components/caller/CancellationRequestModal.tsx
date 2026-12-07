import React, { useRef, useState } from 'react';
import { 
  X, AlertTriangle, FileText, CheckCircle2
} from 'lucide-react';
import { Application } from '../../types/application';
import { useApp } from '../../context/AppContext';

interface CancellationRequestModalProps {
  application: Application;
  currentApprovedStageName: string;
  onClose: () => void;
  onSuccess?: () => void;
}

const CANCELLATION_REASONS = [
  'Student withdrew',
  'Joined another college',
  'Admission cancelled by college',
  'Student not interested',
  'Other',
];

export const CancellationRequestModal: React.FC<CancellationRequestModalProps> = ({
  application,
  currentApprovedStageName,
  onClose,
  onSuccess,
}) => {
  const { submitCancellationRequest } = useApp();

  const [reason, setReason] = useState<string>('Student withdrew');
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const submissionPending = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submissionPending.current) return;
    setError(null);

    if (!reason) {
      setError('Please select a cancellation reason.');
      return;
    }

    if (reason === 'Other' && !notes.trim()) {
      setError('Please provide explanatory notes when selecting "Other".');
      return;
    }

    submissionPending.current = true;
    setIsSubmitting(true);

    try {
      const res = await submitCancellationRequest(
        application.id,
        {
          applicationId: application.id,
          cancellationReason: reason,
          notes: notes.trim() || undefined,
        }
      );

      if (res.success) {
        setSuccessMessage(res.refreshFailed ? 'Cancellation request saved. Reload this page to see the latest status.' : 'Cancellation request submitted for review.');
        if (res.refreshFailed) return;
        setTimeout(() => {
          setIsSubmitting(false);
          if (onSuccess) onSuccess();
          onClose();
        }, 1200);
      } else {
        submissionPending.current = false;
        setError(res.error || 'Failed to submit cancellation request.');
        setIsSubmitting(false);
      }
    } catch (err: any) {
      submissionPending.current = false;
      setError(err?.message || 'An unexpected error occurred.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#13283A]/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-t-2xl sm:rounded-2xl max-w-lg w-full border border-[#E3E5E0] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancellation-modal-title"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E3E5E0] flex items-center justify-between bg-[#FBEBEA]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FBEBEA] text-[#A8271F] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="cancellation-modal-title" className="text-base font-bold text-[#17202A]">
                Report Admission Cancellation
              </h2>
              <p className="text-xs text-[#5C6670]">
                Submit an admission cancellation request for administrative review
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#5C6670] hover:text-[#5C6670] rounded-lg hover:bg-[#EEF0F2] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl text-xs text-[#A8271F] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#A8271F]" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 bg-[#E7F3EC] border border-[#E7F3EC] rounded-xl text-xs text-[#1E7344] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1E7344]" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Readonly Candidate Context */}
          <div className="bg-[#F3F4F1] p-3.5 rounded-xl border border-[#E3E5E0]/80 space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-[#5C6670]">Student Name:</span>
              <span className="font-bold text-[#17202A]">{application.studentName} ({application.id})</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-[#5C6670]">College:</span>
              <span className="font-semibold text-[#17202A]">{application.collegeName}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-[#5C6670]">Current Approved Stage:</span>
              <span className="font-semibold text-[#1F3A56] bg-[#E5EBF1] px-2 py-0.5 rounded-md border border-[#E5EBF1]">
                {currentApprovedStageName}
              </span>
            </div>
          </div>

          {/* Cancellation Reason (Required) */}
          <div>
            <label className="block text-xs font-bold text-[#5C6670] mb-1">
              Cancellation Reason <span className="text-[#A8271F]">*</span>
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full text-xs px-3 py-2 bg-white border border-[#E3E5E0] rounded-xl focus:outline-hidden focus:border-[#A8271F] text-[#17202A]"
              required
            >
              {CANCELLATION_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <p className="text-xs text-[#5C6670]">The server records the cancellation date when you submit this request.</p>

          {/* Additional Notes */}
          <div>
            <label className="block text-xs font-bold text-[#5C6670] mb-1 flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-[#5C6670]" />
              Additional Notes {reason === 'Other' && <span className="text-[#A8271F]">*</span>}
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={reason === 'Other' ? 'Mandatory explanation for Other reason...' : 'Optional caller notes or context...'}
              className="w-full text-xs px-3 py-2 bg-white border border-[#E3E5E0] rounded-xl focus:outline-hidden focus:border-[#A8271F] text-[#17202A] resize-none"
              required={reason === 'Other'}
            />
          </div>

          {/* Warning notice */}
          <div className="p-3 bg-[#FBF1E1] border border-[#FBF1E1] rounded-xl text-[11px] text-[#9A5B00]">
            <strong>Note:</strong> Submitting this request will flag the referral for Manager / Branch Admin review. The referral will remain active until the cancellation is approved by a reviewer.
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-[#5C6670] hover:text-[#17202A] hover:bg-[#EEF0F2] rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-bold text-white bg-[#A8271F] hover:bg-[#A8271F] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Submitting...' : 'Submit for Review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
