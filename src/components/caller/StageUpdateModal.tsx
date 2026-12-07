import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, Check, Clock, AlertCircle, AlertTriangle, 
  Calendar, CheckCircle2, ChevronRight, Info, ShieldCheck, RefreshCw 
} from 'lucide-react';
import { Application, SubmitStageUpdateInput } from '../../types/application';
import { WorkflowStage } from '../../types/workflow';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { 
  formatISTDate, 
  formatISTTime, 
  getCurrentInputDate, 
  getCurrentInputTime, 
  convertInputDateToDisplay, 
  convertInputTimeToDisplay 
} from '../../utils/dateUtils';
import { calculateStageProgress } from '../../utils/stageProgress';

interface StageUpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  application: Application | null;
  resubmitStageId?: string;
  resubmitReason?: string;
}

export const StageUpdateModal: React.FC<StageUpdateModalProps> = ({ isOpen, application, ...props }) => {
  if (!isOpen || !application) return null;
  return <StageUpdateForm {...props} application={application} />;
};

const StageUpdateForm: React.FC<Omit<StageUpdateModalProps, 'isOpen' | 'application'> & {
  application: Application;
}> = ({
  onClose,
  application,
  resubmitStageId,
  resubmitReason,
}) => {
  const { user } = useAuth();
  const { 
    workflows, 
    colleges, 
    getCollegeWorkflow, 
    getWorkflowVersion, 
    submitStageUpdate, 
    changeRequests 
  } = useApp();

  // 1. Get workflow stages for this application
  const wf = getWorkflowVersion(application.workflowVersionId || '') || getCollegeWorkflow(application.collegeId);
  const activeStages: WorkflowStage[] = useMemo(() => {
    return wf.stages.filter((s) => s.active).sort((a, b) => a.order - b.order);
  }, [wf]);

  const collegeObj = colleges.find((c) => c.id === application.collegeId);
  const collegeName = collegeObj?.name || application.collegeName;

  // 2. Shared Stage Progression Calculation
  const progress = useMemo(() => {
    return calculateStageProgress(application, wf);
  }, [application, wf]);

  // Map progress dots to stageStatusMap
  const stageStatusMap = useMemo(() => {
    const map = new Map<string, {
      status: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED' | 'NOT_APPLICABLE' | 'CURRENT' | 'UPCOMING';
      completedDate?: string;
      completedTime?: string;
      rejectionReason?: string;
    }>();

    progress.dots.forEach((dot) => {
      let st: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED' | 'NOT_APPLICABLE' | 'CURRENT' | 'UPCOMING' = 'UPCOMING';
      if (dot.status === 'COMPLETED_APPROVED') st = 'APPROVED';
      else if (dot.status === 'PENDING_APPROVAL') st = 'PENDING_APPROVAL';
      else if (dot.status === 'REJECTED') st = 'REJECTED';
      else if (dot.status === 'NOT_APPLICABLE') st = 'NOT_APPLICABLE';
      else if (dot.status === 'CURRENT_IN_PROGRESS') st = 'CURRENT';

      map.set(dot.stageId, {
        status: st,
        completedDate: dot.completionDate !== '-' ? dot.completionDate : undefined,
        completedTime: dot.completionTime !== '-' ? dot.completionTime : undefined,
        rejectionReason: dot.rejectionReason,
      });
    });

    return map;
  }, [progress]);

  // Determine eligible next stage(s)
  // Eligible stages are stages that are NOT already APPROVED and have all preceding required stages approved.
  const eligibleStages = useMemo(() => {
    const list: WorkflowStage[] = [];
    let blocked = false;

    for (let i = 0; i < activeStages.length; i++) {
      const stg = activeStages[i];
      const stgStat = stageStatusMap.get(stg.id)?.status;

      if (stgStat === 'APPROVED' || stgStat === 'NOT_APPLICABLE') {
        // already done
        continue;
      }

      if (!blocked) {
        list.push(stg);
        // If this stage is required, callers cannot skip past it to subsequent stages
        if (stg.isRequired && !stg.canSkip) {
          blocked = true;
        }
      }
    }

    // Also include any rejected stage so it can be resubmitted
    if (resubmitStageId) {
      const resubmitStg = activeStages.find((s) => s.id === resubmitStageId);
      if (resubmitStg && !list.some((s) => s.id === resubmitStageId)) {
        list.unshift(resubmitStg);
      }
    }

    return list;
  }, [activeStages, stageStatusMap, resubmitStageId]);

  // Form State
  const defaultSelectedStageId = resubmitStageId || eligibleStages[0]?.id || activeStages[0]?.id;
  const [selectedStageId, setSelectedStageId] = useState<string>(defaultSelectedStageId);
  const [actualDate, setActualDate] = useState<string>(getCurrentInputDate());
  const [actualTime, setActualTime] = useState<string>(getCurrentInputTime());
  const [scheduledDate, setScheduledDate] = useState<string>('');
  const [scheduledTime, setScheduledTime] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [customFields, setCustomFields] = useState<Record<string, any>>({});
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Sync when resubmitStageId changes
  useEffect(() => {
    if (resubmitStageId) {
      setSelectedStageId(resubmitStageId);
      const hist = application.stageHistory?.find((h) => h.stageId === resubmitStageId);
      if (hist?.completedDate && /^\d{2}-\d{2}-\d{4}$/.test(hist.completedDate)) {
        const parts = hist.completedDate.split('-');
        setActualDate(`${parts[2]}-${parts[1]}-${parts[0]}`);
      }
      if (hist?.notes) {
        setRemarks(hist.notes);
      }
    } else if (eligibleStages.length > 0) {
      setSelectedStageId(eligibleStages[0].id);
    }
  }, [resubmitStageId, eligibleStages, application]);

  const selectedStage = activeStages.find((s) => s.id === selectedStageId);
  const isResubmission = resubmitStageId === selectedStageId || stageStatusMap.get(selectedStageId)?.status === 'REJECTED';
  const effectiveRejectionReason = resubmitReason || stageStatusMap.get(selectedStageId)?.rejectionReason;

  // Handle stage change
  const handleStageSelect = (stageId: string) => {
    setSelectedStageId(stageId);
    setError(null);
  };

  // Submit Handler
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    if (!selectedStage) {
      setError('Please select a valid stage to update.');
      return;
    }

    if (!actualDate) {
      setError('Actual event completion date is required.');
      return;
    }

    if (!actualTime) {
      setError('Actual event completion time is required.');
      return;
    }

    // Validation: prevent impossible dates (e.g. earlier than application created date)
    const appCreatedDate = new Date(application.createdAt);
    const selectedActual = new Date(`${actualDate}T${actualTime}`);
    // Allow small 5-min clock tolerance
    if (selectedActual.getTime() < appCreatedDate.getTime() - 5 * 60 * 1000) {
      setError(
        `Actual completion timestamp (${convertInputDateToDisplay(actualDate)} ${convertInputTimeToDisplay(actualTime)}) cannot be earlier than application creation time (${formatISTDate(application.createdAt)} ${formatISTTime(application.createdAt)}).`
      );
      return;
    }

    // Prevent future dates beyond today + 1 day
    const maxFuture = new Date();
    maxFuture.setDate(maxFuture.getDate() + 1);
    if (selectedActual.getTime() > maxFuture.getTime()) {
      setError('Actual completion date cannot be set in the distant future. For upcoming events, use the scheduled date field.');
      return;
    }

    setIsSubmitting(true);

    const inputData: SubmitStageUpdateInput = {
      applicationId: application.id,
      stageId: selectedStage.id,
      stageName: selectedStage.name,
      actualEventAt: `${actualDate}T${actualTime}:00+05:30`,
      actualEventDate: convertInputDateToDisplay(actualDate),
      actualEventTime: convertInputTimeToDisplay(actualTime),
      scheduledDate: scheduledDate ? convertInputDateToDisplay(scheduledDate) : undefined,
      scheduledTime: scheduledTime ? convertInputTimeToDisplay(scheduledTime) : undefined,
      customFieldData: customFields,
      remarks: remarks.trim() || undefined,
      isResubmission,
    };

    const res = await submitStageUpdate(inputData, user);
    setIsSubmitting(false);

    if (res.success) {
      setSuccessMsg(
        res.refreshFailed ? 'Stage request saved. Reload this page to see the latest status.' : `Stage update to "${selectedStage.name}" submitted for review. Recorded Actual Event: ${inputData.actualEventDate} at ${inputData.actualEventTime} IST.`
      );
      if (res.refreshFailed) return;
      setTimeout(() => {
        setSuccessMsg(null);
        onClose();
      }, 1800);
    } else {
      setError(res.error || 'Failed to submit stage update. Please check the values.');
    }
  };

  // Render smart dynamic stage fields based on stage name / stageType
  const renderStageSpecificFields = () => {
    if (!selectedStage) return null;

    const lowerName = selectedStage.name.toLowerCase();
    const type = selectedStage.stageType;

    // 1. NAT Exam Booked / Scheduled
    if (lowerName.includes('exam booked') || lowerName.includes('exam scheduled')) {
      return (
        <div className="p-3.5 bg-[#E5EBF1]/60 rounded-xl border border-[#E5EBF1]/80 space-y-3">
          <div className="flex items-center gap-2 text-[#13283A] font-bold text-xs">
            <Calendar className="w-4 h-4 text-[#1F3A56]" />
            <span>NAT Exam Booking Details</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">Hall Ticket / Application No.</label>
              <input
                type="text"
                placeholder="e.g. NAT-2026-9844"
                value={customFields.hallTicketNo || ''}
                onChange={(e) => setCustomFields({ ...customFields, hallTicketNo: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#1F3A56]"
              />
            </div>
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">Exam Mode / Slot</label>
              <select
                value={customFields.examSlot || 'Online Proctored (Morning)'}
                onChange={(e) => setCustomFields({ ...customFields, examSlot: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#1F3A56]"
              >
                <option value="Online Proctored (Morning 10:00 AM)">Online Proctored (Morning 10:00 AM)</option>
                <option value="Online Proctored (Afternoon 02:00 PM)">Online Proctored (Afternoon 02:00 PM)</option>
                <option value="On-Campus Test Centre">On-Campus Test Centre</option>
              </select>
            </div>
          </div>
        </div>
      );
    }

    // 2. NAT Exam Completed
    if (lowerName.includes('exam completed')) {
      return (
        <div className="p-3.5 bg-[#E7F3EC] rounded-xl border border-[#E7F3EC] space-y-3">
          <div className="flex items-center gap-2 text-[#1E7344] font-bold text-xs">
            <CheckCircle2 className="w-4 h-4 text-[#1E7344]" />
            <span>NAT Examination Performance</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">NAT Score / Percentile</label>
              <input
                type="text"
                placeholder="e.g. 94.5 Percentile"
                value={customFields.natScore || ''}
                onChange={(e) => setCustomFields({ ...customFields, natScore: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#1E7344]"
              />
            </div>
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">Candidate Attendance Status</label>
              <select
                value={customFields.examAttendance || 'Appeared and Verified'}
                onChange={(e) => setCustomFields({ ...customFields, examAttendance: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#1E7344]"
              >
                <option value="Appeared and Verified">Appeared and Verified</option>
                <option value="Merit Qualifier">Merit Qualifier</option>
              </select>
            </div>
          </div>
        </div>
      );
    }

    // 3. Campus Visit Schedule / Visited
    if (lowerName.includes('campus visit')) {
      return (
        <div className="p-3.5 bg-[#E5EBF1] rounded-xl border border-[#E5EBF1] space-y-3">
          <div className="flex items-center gap-2 text-[#1F3A56] font-bold text-xs">
            <Calendar className="w-4 h-4 text-[#1F3A56]" />
            <span>Campus Visit Record</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">Campus Branch / Facility</label>
              <input
                type="text"
                placeholder="e.g. Main Engineering Campus, Block B"
                value={customFields.campusLocation || 'Main Campus'}
                onChange={(e) => setCustomFields({ ...customFields, campusLocation: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#1F3A56]"
              />
            </div>
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">Accompanying Persons</label>
              <select
                value={customFields.accompanying || 'Parents & Student'}
                onChange={(e) => setCustomFields({ ...customFields, accompanying: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#1F3A56]"
              >
                <option value="Parents & Student">Parents & Student</option>
                <option value="Student Only">Student Only</option>
                <option value="Father Only">Father Only</option>
                <option value="Mother Only">Mother Only</option>
              </select>
            </div>
          </div>
        </div>
      );
    }

    // 4. Seat Reservation / Initial Admission
    if (lowerName.includes('seat reservation') || type === 'INITIAL_ADMISSION') {
      return (
        <div className="p-3.5 bg-[#FBF1E1] rounded-xl border border-[#FBF1E1] space-y-3">
          <div className="flex items-center gap-2 text-[#9A5B00] font-bold text-xs">
            <ShieldCheck className="w-4 h-4 text-[#9A5B00]" />
            <span>Seat Reservation & Deposit Clearance</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">Deposit Amount Paid (₹)</label>
              <input
                type="number"
                placeholder="e.g. 50000"
                value={customFields.depositAmount || ''}
                onChange={(e) => setCustomFields({ ...customFields, depositAmount: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#9A5B00]"
              />
            </div>
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">Bank UTR / Transaction Ref</label>
              <input
                type="text"
                placeholder="e.g. UTR-HDFC-9928174"
                value={customFields.utrNumber || ''}
                onChange={(e) => setCustomFields({ ...customFields, utrNumber: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#9A5B00]"
              />
            </div>
          </div>
        </div>
      );
    }

    // 5. Final Enrollment / Final Amount
    if (lowerName.includes('enrollment') || lowerName.includes('final amount') || type === 'FINAL_ENROLLMENT') {
      return (
        <div className="p-3.5 bg-[#E5EBF1] rounded-xl border border-[#E5EBF1] space-y-3">
          <div className="flex items-center gap-2 text-[#1F3A56] font-bold text-xs">
            <CheckCircle2 className="w-4 h-4 text-[#1F3A56]" />
            <span>Institutional Final Enrollment</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">Institutional Admission / Roll No.</label>
              <input
                type="text"
                placeholder="e.g. 26-CSE-089"
                value={customFields.rollNumber || ''}
                onChange={(e) => setCustomFields({ ...customFields, rollNumber: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#1F3A56]"
              />
            </div>
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">Tuition Fee Clearance Receipt No.</label>
              <input
                type="text"
                placeholder="e.g. REC-2026-8812"
                value={customFields.receiptNo || ''}
                onChange={(e) => setCustomFields({ ...customFields, receiptNo: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#1F3A56]"
              />
            </div>
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5 overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[#E3E5E0] overflow-hidden">
        {/* 1. Header */}
        <div className="px-6 py-4 bg-[#1F3A56] text-white flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#1F3A56]">
                Stage Progression Management
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#1F3A56]/30 text-[#E5EBF1] border border-[#1F3A56]/40">
                {activeStages.length} Stages Configured
              </span>
            </div>
            <h3 className="text-base font-bold text-white mt-0.5">
              Update Stage for {application.studentName}
            </h3>
            <p className="text-xs text-[#E3E5E0] mt-0.5">
              {collegeName} • ID: {application.id}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#5C6670] hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
            title="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 2. Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {/* Rejection Alert if correcting */}
          {isResubmission && effectiveRejectionReason && (
            <div className="p-4 bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#A8271F] shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-[#A8271F] text-xs">
                  Previous Stage Update Rejected — Correction Required
                </h4>
                <p className="text-[#A8271F] text-xs mt-1">
                  <strong>Reason from Reviewer:</strong> "{effectiveRejectionReason}"
                </p>
                <p className="text-[#A8271F] text-[11px] mt-1">
                  Please correct the actual completion date/time or required details and resubmit for Manager approval.
                </p>
              </div>
            </div>
          )}

          {/* Stepper of Full Configured Stage Sequence */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[#5C6670]">
              <span className="font-bold">Workflow Progression Track</span>
              <span className="text-[#5C6670] text-[11px]">
                Current Approved: <strong className="text-[#17202A]">{application.currentStageName || application.currentStage}</strong>
              </span>
            </div>

            {/* Stepper Track */}
            <div className="p-3 bg-[#F3F4F1] rounded-xl border border-[#E3E5E0] overflow-x-auto">
              <div className="flex items-center gap-1.5 min-w-max">
                {activeStages.map((stg, idx) => {
                  const stat = stageStatusMap.get(stg.id)?.status;
                  const isSelected = selectedStageId === stg.id;
                  const isEligible = eligibleStages.some((s) => s.id === stg.id);

                  let badgeBg = 'bg-[#E3E5E0] text-[#5C6670] border-[#E3E5E0]';
                  let icon = <span className="text-[10px]">{idx + 1}</span>;

                  if (stat === 'APPROVED') {
                    badgeBg = 'bg-[#1E7344] text-white border-[#1E7344]';
                    icon = <Check className="w-3 h-3 stroke-[3]" />;
                  } else if (stat === 'PENDING_APPROVAL') {
                    badgeBg = 'bg-[#9A5B00] text-white border-[#9A5B00] animate-pulse';
                    icon = <Clock className="w-3 h-3" />;
                  } else if (stat === 'REJECTED') {
                    badgeBg = 'bg-[#A8271F] text-white border-[#A8271F]';
                    icon = <X className="w-3 h-3" />;
                  } else if (stat === 'NOT_APPLICABLE') {
                    badgeBg = 'bg-[#EEF0F2] text-[#5C6670] border-dashed border-[#E3E5E0]';
                    icon = <span className="text-[9px]">NA</span>;
                  } else if (isSelected) {
                    badgeBg = 'bg-[#1F3A56] text-white border-[#1F3A56] ring-2 ring-[#1F3A56]';
                    icon = <span className="text-[10px] font-bold">{idx + 1}</span>;
                  }

                  return (
                    <button
                      key={stg.id}
                      type="button"
                      disabled={!isEligible && stat !== 'REJECTED'}
                      onClick={() => handleStageSelect(stg.id)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] transition-all cursor-pointer ${
                        isSelected 
                          ? 'bg-[#E5EBF1] border-[#1F3A56] font-bold text-[#13283A] shadow-2xs' 
                          : isEligible
                          ? 'hover:bg-white bg-white/70 text-[#17202A] border-[#E3E5E0] shadow-2xs'
                          : 'opacity-60 bg-[#EEF0F2]/50 text-[#5C6670] border-[#E3E5E0] cursor-not-allowed'
                      }`}
                      title={
                        stat === 'APPROVED' 
                          ? `${stg.name} — Approved & Completed`
                          : stat === 'PENDING_APPROVAL'
                          ? `${stg.name} — Pending Review Approval`
                          : stat === 'REJECTED'
                          ? `${stg.name} — Rejected (Click to Correct & Resubmit)`
                          : isEligible
                          ? `Click to select "${stg.name}"`
                          : `Stage locked. Complete previous stages first.`
                      }
                    >
                      <span className={`w-4 h-4 rounded-full flex items-center justify-center font-bold shrink-0 ${badgeBg}`}>
                        {icon}
                      </span>
                      <span className="truncate max-w-[120px]">{stg.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Form */}
          <form id="stage-update-form" onSubmit={handleSubmit} className="space-y-4">
            {/* Stage Selector Dropdown */}
            <div>
              <label className="block text-[#5C6670] font-bold mb-1">
                Selected Stage to Record & Submit <span className="text-[#A8271F]">*</span>
              </label>
              <select
                value={selectedStageId}
                onChange={(e) => handleStageSelect(e.target.value)}
                className="w-full px-3 py-2 border border-[#E3E5E0] rounded-xl bg-white text-[#17202A] text-xs font-semibold focus:outline-hidden focus:border-[#1F3A56] shadow-2xs"
              >
                {activeStages.map((stg, idx) => {
                  const stat = stageStatusMap.get(stg.id)?.status;
                  const isEligible = eligibleStages.some((s) => s.id === stg.id);
                  let labelSuffix = '';
                  if (stat === 'APPROVED') labelSuffix = ' (Already Approved ✓)';
                  else if (stat === 'PENDING_APPROVAL') labelSuffix = ' (Pending Approval ⏳)';
                  else if (stat === 'REJECTED') labelSuffix = ' (Rejected — Needs Correction ✗)';
                  else if (!isEligible) labelSuffix = ' (Locked — Previous Stage Required)';

                  return (
                    <option key={stg.id} value={stg.id} disabled={!isEligible && stat !== 'REJECTED'}>
                      {idx + 1}. {stg.name}{labelSuffix}
                    </option>
                  );
                })}
              </select>
              {selectedStage?.description && (
                <p className="text-[11px] text-[#5C6670] mt-1">
                  {selectedStage.description}
                </p>
              )}
            </div>

            {/* Timestamps Section: Actual Event Completion Date & Time (IST) */}
            <div className="p-4 bg-[#F3F4F1] rounded-xl border border-[#E3E5E0]/90 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#17202A] text-xs flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#1F3A56]" />
                  Actual Event Completion Timestamps (Indian Standard Time)
                </span>
                <span className="text-[11px] text-[#5C6670] font-mono">
                  Current IST: {formatISTTime(new Date())}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Actual Event Date */}
                <div>
                  <label className="block text-[#5C6670] font-semibold mb-1">
                    Actual Event Date <span className="text-[#A8271F]">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={actualDate}
                    max={getCurrentInputDate()}
                    onChange={(e) => setActualDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs font-mono focus:ring-1 focus:ring-[#1F3A56] shadow-2xs"
                  />
                  <span className="text-[10px] text-[#5C6670] mt-0.5 block">
                    Display: <strong className="font-mono text-[#5C6670]">{convertInputDateToDisplay(actualDate)}</strong>
                  </span>
                </div>

                {/* Actual Event Time */}
                <div>
                  <label className="block text-[#5C6670] font-semibold mb-1">
                    Actual Event Time (IST) <span className="text-[#A8271F]">*</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={actualTime}
                    onChange={(e) => setActualTime(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs font-mono focus:ring-1 focus:ring-[#1F3A56] shadow-2xs"
                  />
                  <span className="text-[10px] text-[#5C6670] mt-0.5 block">
                    Display: <strong className="font-mono text-[#5C6670]">{convertInputTimeToDisplay(actualTime)}</strong>
                  </span>
                </div>
              </div>

              <div className="p-2.5 bg-[#E5EBF1]/70 border border-[#E5EBF1]/70 rounded-lg text-[11px] text-[#13283A] leading-relaxed flex items-start gap-2">
                <Info className="w-4 h-4 text-[#1F3A56] shrink-0 mt-0.5" />
                <span>
                  <strong>Audit Accuracy:</strong> Enter the exact date and time when the student reached or completed this milestone. 
                  The prototype preserves the original referral creation timestamp ({formatISTDate(application.createdAt)} {formatISTTime(application.createdAt)}) alongside your submission and approval timestamps.
                </span>
              </div>
            </div>

            {/* Smart Contextual Stage Fields */}
            {renderStageSpecificFields()}

            {/* Remarks / Notes */}
            <div>
              <label className="block text-[#5C6670] font-semibold mb-1">
                Caller Notes & Progression Remarks
              </label>
              <textarea
                rows={2}
                placeholder="Add specific details regarding the student's conversation, payment proof, or follow-up outcome..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3 py-2 border border-[#E3E5E0] rounded-lg bg-white text-[#17202A] text-xs focus:ring-1 focus:ring-[#1F3A56] shadow-2xs"
              />
            </div>

            {/* Feedback Messages */}
            {error && (
              <div className="p-3 bg-[#FBEBEA] border border-[#FBEBEA] rounded-xl text-[#A8271F] font-medium text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#A8271F] shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3 bg-[#E7F3EC] border border-[#E7F3EC] rounded-xl text-[#1E7344] font-medium text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1E7344] shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}
          </form>
        </div>

        {/* 3. Footer */}
        <div className="px-6 py-4 bg-[#F3F4F1] border-t border-[#E3E5E0] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-[#5C6670] hover:bg-[#E3E5E0]/60 rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={isSubmitting || !!successMsg}
            className={`px-5 py-2 text-xs font-bold text-white rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer ${
              isResubmission
                ? 'bg-[#A8271F] hover:bg-[#A8271F]'
                : 'bg-[#1F3A56] hover:bg-[#13283A]'
            }`}
          >
            {isSubmitting ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Submitting for Review...</span>
              </>
            ) : isResubmission ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Resubmit Stage Update for Review</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Submit Stage Update for Review</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
