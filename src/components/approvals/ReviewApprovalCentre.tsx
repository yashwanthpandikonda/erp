import React, { useCallback, useState, useEffect, useMemo } from 'react';
import { 
  CheckCircle2, XCircle, AlertCircle, Clock, Search, 
  ChevronRight, ArrowLeft, RefreshCw, Check, X, ShieldAlert,
  FileText, ArrowUpRight, User as UserIcon, Building2, Calendar
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';

interface ReviewApprovalCentreProps {
  onSelectApplication: (id: string) => void;
}

export interface ApprovalRequestItem {
  id: string | number;
  request_no: string;
  application_id: string | number;
  app_no?: string;
  student_name?: string;
  college_name?: string;
  branch_id?: string | number;
  branch_name?: string;
  team_id?: string | number;
  team_name?: string;
  course_name?: string;
  submission_type: string;
  stage_target?: string;
  stage_target_label?: string;
  status: string;
  applicant_id: string | number;
  applicant_name: string;
  applicant_role: string;
  current_step: number;
  required_steps: number;
  target_reviewer_role?: string;
  notes?: string;
  created_at?: string;
  days_waiting?: number;
  details?: Record<string, any>;
  earlier_decisions?: Array<{
    step_no: number;
    decision: string;
    decided_by_name: string;
    decided_by_role: string;
    decided_at?: string;
    remarks?: string;
  }>;
  decided_at?: string;
  decided_by_name?: string;
  decision_remarks?: string;
}

const QUICK_REASONS = [
  'Fee receipt unverified or illegible',
  'Course mismatch with college allocation',
  'Incomplete student qualification documents',
  'Duplicate submission detected',
  'Applicant requested postponement',
];

export const ReviewApprovalCentre: React.FC<ReviewApprovalCentreProps> = ({
  onSelectApplication,
}) => {
  const { user, isSuperAdmin, isBranchAdmin, isManager, isTL } = useAuth();

  const [activeTab, setActiveTab] = useState<'waiting_on_me' | 'waiting_on_others' | 'decided'>('waiting_on_me');
  const [requests, setRequests] = useState<ApprovalRequestItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRequestId, setSelectedRequestId] = useState<string | number | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  // Modal / prompt states for rejection
  const [rejectingItem, setRejectingItem] = useState<ApprovalRequestItem | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [rejectSubmitting, setRejectSubmitting] = useState<boolean>(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);

  // Phone review bottom sheet state
  const [phoneReviewItem, setPhoneReviewItem] = useState<ApprovalRequestItem | null>(null);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.listRequests(activeTab);
      setRequests(data || []);
      if (data && data.length > 0) {
        // If nothing selected or selected not in list, select first
        setSelectedRequestId((current) =>
          !current || !data.some((item: any) => item.id === current) ? data[0].id : current
        );
      } else {
        setSelectedRequestId(null);
      }
    } catch (err: any) {
      console.error('Failed to load requests:', err);
      setError(err.message || 'Unable to load approval requests.');
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const filteredRequests = useMemo(() => {
    let list = requests;
    if (typeFilter !== 'ALL') {
      list = list.filter((r) => r.submission_type === typeFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (r) =>
          (r.student_name && r.student_name.toLowerCase().includes(q)) ||
          (r.app_no && r.app_no.toLowerCase().includes(q)) ||
          (r.request_no && r.request_no.toLowerCase().includes(q)) ||
          (r.college_name && r.college_name.toLowerCase().includes(q)) ||
          (r.applicant_name && r.applicant_name.toLowerCase().includes(q))
      );
    }
    return list;
  }, [requests, typeFilter, searchQuery]);

  const selectedRequest = useMemo(() => {
    return requests.find((r) => r.id === selectedRequestId) || null;
  }, [requests, selectedRequestId]);

  const handleApprove = async (req: ApprovalRequestItem) => {
    try {
      await apiClient.decideRequest(req.id, 'APPROVED', 'Approved via Approval Centre');
      setActionSuccessMsg(`Approved request ${req.request_no} successfully.`);
      setTimeout(() => setActionSuccessMsg(null), 4000);
      setPhoneReviewItem(null);
      fetchRequests();
    } catch (err: any) {
      alert(`Approval failed: ${err.message || 'Error occurred'}`);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectingItem) return;
    if (!rejectReason.trim()) {
      alert('A rejection reason is required.');
      return;
    }
    setRejectSubmitting(true);
    try {
      await apiClient.decideRequest(rejectingItem.id, 'REJECTED', rejectReason.trim());
      setActionSuccessMsg(`Rejected request ${rejectingItem.request_no}.`);
      setTimeout(() => setActionSuccessMsg(null), 4000);
      setRejectingItem(null);
      setRejectReason('');
      setPhoneReviewItem(null);
      fetchRequests();
    } catch (err: any) {
      alert(`Rejection failed: ${err.message || 'Error occurred'}`);
    } finally {
      setRejectSubmitting(false);
    }
  };

  const getSpecificApproveLabel = (req: ApprovalRequestItem) => {
    if (req.submission_type === 'STAGE_UPDATE') {
      if (req.details?.is_final_payment || req.stage_target_label?.toLowerCase().includes('final')) {
        return req.required_steps > 1 && req.current_step === 1 ? 'Approve step 1' : 'Approve final payment';
      }
      return req.required_steps > 1 ? `Approve step ${req.current_step}` : 'Approve stage update';
    }
    if (req.submission_type === 'CANCELLATION' || req.submission_type === 'CANCELLATION_REQUEST') {
      return 'Approve cancellation';
    }
    if (req.submission_type === 'CHANGE_REQUEST') {
      return 'Approve change';
    }
    if (req.submission_type === 'REOPEN') {
      return 'Approve reopening';
    }
    return 'Approve application';
  };

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'STAGE_UPDATE':
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#E5EBF1] text-[#13283A]">Stage update</span>;
      case 'CANCELLATION':
      case 'CANCELLATION_REQUEST':
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#FBEBEA] text-[#A8271F]">Cancellation</span>;
      case 'CHANGE_REQUEST':
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#FBF1E1] text-[#9A5B00]">Change request</span>;
      case 'NEW_APPLICATION':
      default:
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#F3F4F1] text-[#13283A] border border-[#E3E5E0]">Application</span>;
    }
  };

  const getDaysBadge = (days: number = 0) => {
    if (days >= 4) {
      return <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#FBEBEA] text-[#A8271F] tabular-nums">{days}d waiting</span>;
    }
    if (days >= 2) {
      return <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#FBF1E1] text-[#9A5B00] tabular-nums">{days}d waiting</span>;
    }
    return <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#E7F3EC] text-[#1E7344] tabular-nums">{days === 0 ? 'Today' : '1d waiting'}</span>;
  };

  return (
    <div className="space-y-4 font-sans text-[#17202A] pb-12">
      {/* ------------------------------------------------------------- */}
      {/* 1. Header & Tabs                                              */}
      {/* ------------------------------------------------------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E3E5E0] pb-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#17202A]">Approvals</h1>
          <p className="text-xs text-[#5C6670] mt-0.5">
            {isSuperAdmin
              ? 'Read-only company backlog view · Rule 7 Super Admin is not an approver'
              : 'Multi-step operational review and approval queue'}
          </p>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 bg-[#F3F4F1] p-1 rounded-lg border border-[#E3E5E0]">
          <button
            onClick={() => setActiveTab('waiting_on_me')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'waiting_on_me'
                ? 'bg-white text-[#13283A] shadow-xs'
                : 'text-[#5C6670] hover:text-[#17202A]'
            }`}
          >
            Waiting on me
          </button>
          <button
            onClick={() => setActiveTab('waiting_on_others')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'waiting_on_others'
                ? 'bg-white text-[#13283A] shadow-xs'
                : 'text-[#5C6670] hover:text-[#17202A]'
            }`}
          >
            {isSuperAdmin ? 'Company backlog' : 'Waiting on others'}
          </button>
          <button
            onClick={() => setActiveTab('decided')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'decided'
                ? 'bg-white text-[#13283A] shadow-xs'
                : 'text-[#5C6670] hover:text-[#17202A]'
            }`}
          >
            Decided (30 days)
          </button>
        </div>
      </div>

      {/* Success notification */}
      {actionSuccessMsg && (
        <div className="p-3 bg-[#E7F3EC] border border-[#1E7344]/30 rounded-lg text-xs font-medium text-[#1E7344] flex items-center justify-between">
          <span>{actionSuccessMsg}</span>
          <button onClick={() => setActionSuccessMsg(null)} className="text-[#1E7344] hover:opacity-75 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="p-4 bg-[#FBEBEA] border border-[#A8271F]/30 rounded-lg text-xs text-[#A8271F] flex items-center justify-between">
          <span>{error}</span>
          <button onClick={fetchRequests} className="flex items-center gap-1 font-semibold underline cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 2. Main Layout: Laptop Split View & Phone Card List           */}
      {/* ------------------------------------------------------------- */}
      {loading ? (
        <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-12 text-center">
          <div className="w-7 h-7 rounded-full border-2 border-[#13283A] border-t-transparent animate-spin mx-auto mb-3" />
          <p className="text-xs text-[#5C6670]">Loading approvals queue...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* ----------------------------------------------------------- */}
          {/* Left Column (List) - Laptop 5 cols (approx 380px), Phone full*/}
          {/* ----------------------------------------------------------- */}
          <div className="lg:col-span-5 space-y-3">
            {/* Search & Filter Toolbar */}
            <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-3 space-y-2 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6670]" />
                <input
                  type="text"
                  placeholder="Search student, App ID, college..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F3F4F1] border border-[#E3E5E0] rounded-md text-[#17202A] placeholder-[#5C6670] focus:outline-hidden focus:bg-white focus:border-[#13283A] transition-colors"
                />
              </div>
              <div className="flex items-center justify-between text-xs text-[#5C6670]">
                <span>Filter type:</span>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="px-2 py-1 text-xs bg-[#F3F4F1] border border-[#E3E5E0] rounded font-medium text-[#17202A] focus:outline-hidden cursor-pointer"
                >
                  <option value="ALL">All types ({requests.length})</option>
                  <option value="STAGE_UPDATE">Stage updates</option>
                  <option value="CANCELLATION">Cancellations</option>
                  <option value="CHANGE_REQUEST">Change requests</option>
                  <option value="REOPEN">Reopening requests</option>
                  <option value="NEW_APPLICATION">Applications</option>
                </select>
              </div>
            </div>

            {/* List of Requests */}
            {filteredRequests.length === 0 ? (
              <div className="bg-white border border-[#E3E5E0] rounded-[10px] p-8 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-[#1E7344] mx-auto" />
                <div className="text-xs font-semibold text-[#17202A]">No requests waiting</div>
                <p className="text-[11px] text-[#5C6670]">
                  {activeTab === 'waiting_on_me'
                    ? 'All actionable approval requests in your scope are completed.'
                    : 'No requests match the current tab and filter criteria.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[calc(100vh-220px)] overflow-y-auto pr-0.5">
                {filteredRequests.map((req) => {
                  const isSelected = selectedRequestId === req.id;
                  const isFinal = req.details?.is_final_payment || req.stage_target_label?.toLowerCase().includes('final');

                  return (
                    <div
                      key={req.id}
                      onClick={() => {
                        setSelectedRequestId(req.id);
                        if (window.innerWidth < 1024) {
                          setPhoneReviewItem(req);
                        }
                      }}
                      className={`p-3.5 bg-white border rounded-[10px] transition-all cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.04)] text-left ${
                        isSelected
                          ? 'border-l-4 border-l-[#C98A24] border-[#13283A] bg-[#FDF6EC]/20'
                          : 'border-[#E3E5E0] hover:border-[#13283A]/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {getTypeBadge(req.submission_type)}
                          <span className="font-mono text-[11px] font-semibold text-[#17202A]">
                            {req.app_no || `REQ-${req.id}`}
                          </span>
                        </div>
                        {getDaysBadge(req.days_waiting)}
                      </div>

                      <div className="mt-2">
                        <div className="text-xs font-bold text-[#17202A]">
                          {req.student_name || 'Student Name'}
                        </div>
                        <div className="text-[11px] text-[#5C6670] mt-0.5 truncate">
                          {req.college_name || 'College'} · {req.team_name || 'Team'}
                        </div>
                      </div>

                      <div className="mt-2 pt-2 border-t border-[#EFEFEA] flex items-center justify-between text-[11px] text-[#5C6670]">
                        <span>By {req.applicant_name} ({req.applicant_role})</span>
                        {req.required_steps > 1 && (
                          <span className="font-medium text-[#13283A]">
                            Step {req.current_step} of {req.required_steps}
                          </span>
                        )}
                      </div>

                      {/* Phone quick actions inside card */}
                      <div className="lg:hidden mt-3 pt-2 border-t border-[#EFEFEA] flex items-center justify-between gap-2">
                        {activeTab === 'waiting_on_me' && (
                          <>
                            {isFinal ? (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPhoneReviewItem(req);
                                }}
                                className="w-full py-1.5 px-3 bg-[#13283A] text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <span>Review & Decide</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <div className="w-full flex items-center gap-2">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setRejectingItem(req);
                                  }}
                                  className="flex-1 py-1.5 border border-[#A8271F] bg-white text-[#A8271F] hover:bg-[#FBEBEA] font-semibold text-xs rounded-md cursor-pointer transition-colors"
                                >
                                  Reject
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleApprove(req);
                                  }}
                                  className="flex-1 py-1.5 bg-[#1F3A56] hover:bg-[#13283A] text-white font-semibold text-xs rounded-md cursor-pointer transition-colors shadow-xs"
                                >
                                  Approve
                                </button>
                              </div>
                            )}
                          </>
                        )}
                        {activeTab === 'decided' && (
                          <span className="text-[11px] font-semibold text-[#17202A]">
                            {req.status === 'APPROVED' ? '✓ Approved' : '✗ Rejected'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ----------------------------------------------------------- */}
          {/* Right Column (Detail Drawer) - Laptop 7 cols, sticky        */}
          {/* ----------------------------------------------------------- */}
          <div className="hidden lg:block lg:col-span-7 bg-white border border-[#E3E5E0] rounded-[10px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] sticky top-4">
            {selectedRequest ? (
              <div className="space-y-5 text-left">
                {/* Header */}
                <div className="flex items-start justify-between border-b border-[#E3E5E0] pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      {getTypeBadge(selectedRequest.submission_type)}
                      <span className="font-mono text-xs font-bold text-[#17202A]">
                        {selectedRequest.app_no}
                      </span>
                      {selectedRequest.request_no && (
                        <span className="text-[11px] text-[#5C6670]">({selectedRequest.request_no})</span>
                      )}
                    </div>
                    <h2 className="text-lg font-bold text-[#17202A] mt-1.5">
                      {selectedRequest.student_name}
                    </h2>
                    <div className="text-xs text-[#5C6670] mt-0.5">
                      {selectedRequest.college_name} · {selectedRequest.course_name || 'Course'}
                    </div>
                  </div>

                  <button
                    onClick={() => onSelectApplication(String(selectedRequest.application_id))}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#13283A] hover:text-[#C98A24] cursor-pointer"
                  >
                    <span>View full application</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Facts & Submission Details */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-[#17202A] tracking-wide">
                    Submission details
                  </h3>

                  <div className="grid grid-cols-2 gap-3 p-3.5 bg-[#F3F4F1] rounded-lg text-xs">
                    <div>
                      <div className="text-[11px] text-[#5C6670]">Submitted by</div>
                      <div className="font-semibold text-[#17202A] mt-0.5">
                        {selectedRequest.applicant_name} ({selectedRequest.applicant_role})
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5C6670]">Team & Branch</div>
                      <div className="font-semibold text-[#17202A] mt-0.5">
                        {selectedRequest.team_name || 'Team'} · {selectedRequest.branch_name || 'Branch'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5C6670]">Requested action</div>
                      <div className="font-semibold text-[#17202A] mt-0.5">
                        {selectedRequest.stage_target_label || selectedRequest.submission_type}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5C6670]">Waiting duration</div>
                      <div className="font-semibold text-[#17202A] mt-0.5">
                        {selectedRequest.days_waiting ?? 0} days (oldest first)
                      </div>
                    </div>
                  </div>

                  {/* Specific Details based on request type */}
                  {selectedRequest.details && (
                    <div className="p-3.5 border border-[#E3E5E0] rounded-lg text-xs space-y-2">
                      <div className="font-semibold text-[#17202A]">Verification facts:</div>
                      {selectedRequest.details.evidence_reference && (
                        <div className="text-[11px] text-[#5C6670]">
                          Evidence / receipt ref:{' '}
                          <span className="font-mono font-medium text-[#17202A]">
                            {selectedRequest.details.evidence_reference}
                          </span>
                        </div>
                      )}
                      {selectedRequest.details.actual_event_at && (
                        <div className="text-[11px] text-[#5C6670]">
                          Event happened on:{' '}
                          <span className="text-[#17202A] font-medium">
                            {new Date(selectedRequest.details.actual_event_at).toLocaleString('en-IN')}
                          </span>
                        </div>
                      )}
                      {selectedRequest.details.reason_code && (
                        <div className="text-[11px] text-[#5C6670]">
                          Cancellation reason code:{' '}
                          <span className="font-semibold text-[#A8271F]">
                            {selectedRequest.details.reason_code}
                          </span>
                        </div>
                      )}
                      {selectedRequest.details.cancellation_notes && (
                        <div className="text-[11px] text-[#5C6670]">
                          Notes: {selectedRequest.details.cancellation_notes}
                        </div>
                      )}
                      {selectedRequest.details.old_values && selectedRequest.details.new_values && (
                        <div className="space-y-1 pt-1">
                          <div className="text-[11px] font-semibold text-[#5C6670]">Field changes:</div>
                          {Object.keys(selectedRequest.details.new_values).map((k) => (
                            <div key={k} className="text-[11px] grid grid-cols-2 gap-2 bg-[#F3F4F1] p-1.5 rounded">
                              <span className="line-through text-[#A8271F]">{String(selectedRequest.details?.old_values?.[k] ?? '—')}</span>
                              <span className="font-semibold text-[#1E7344]">→ {String(selectedRequest.details?.new_values?.[k])}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Earlier decisions (Multi-step approval chain) */}
                  {selectedRequest.earlier_decisions && selectedRequest.earlier_decisions.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div className="text-xs font-bold text-[#17202A]">Approval chain history</div>
                      <div className="space-y-1.5">
                        {selectedRequest.earlier_decisions.map((dec, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 bg-[#F3F4F1] border border-[#E3E5E0] rounded-md text-xs flex items-center justify-between"
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full bg-[#1E7344] text-white flex items-center justify-center text-[10px] font-bold">
                                ✓
                              </span>
                              <div>
                                <span className="font-semibold text-[#17202A]">Step {dec.step_no} approved</span>
                                <span className="text-[#5C6670] ml-1.5">by {dec.decided_by_name} ({dec.decided_by_role})</span>
                              </div>
                            </div>
                            <span className="text-[10px] text-[#5C6670]">
                              {dec.decided_at ? new Date(dec.decided_at).toLocaleDateString('en-IN') : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* --------------------------------------------------------- */}
                {/* Decision Bar pinned at bottom                             */}
                {/* --------------------------------------------------------- */}
                <div className="pt-4 border-t border-[#E3E5E0]">
                  {activeTab === 'waiting_on_me' && (!isSuperAdmin || selectedRequest.submission_type === 'REOPEN') && (
                    <div className="flex items-center justify-end gap-3">
                      <button
                        onClick={() => setRejectingItem(selectedRequest)}
                        className="px-4 py-2 border border-[#A8271F] bg-white text-[#A8271F] hover:bg-[#FBEBEA] text-xs font-bold rounded-md transition-colors cursor-pointer"
                      >
                        Reject
                      </button>
                      <button
                        onClick={() => handleApprove(selectedRequest)}
                        className="px-5 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-bold rounded-md transition-colors cursor-pointer shadow-xs"
                      >
                        {getSpecificApproveLabel(selectedRequest)}
                      </button>
                    </div>
                  )}

                  {activeTab === 'waiting_on_others' && (
                    <div className="p-3 bg-[#E5EBF1] border border-[#13283A]/20 rounded-md text-xs text-[#13283A] flex items-center gap-2 font-medium">
                      <AlertCircle className="w-4 h-4 shrink-0 text-[#13283A]" />
                      <span>
                        {isSuperAdmin
                          ? 'Super Admin is not an approver (Rule 7). Viewing company backlog.'
                          : `Currently waiting on step ${selectedRequest.current_step} approval by authorized reviewer.`}
                      </span>
                    </div>
                  )}

                  {activeTab === 'decided' && (
                    <div className="p-3 bg-[#F3F4F1] border border-[#E3E5E0] rounded-md text-xs space-y-1">
                      <div className="font-semibold text-[#17202A]">
                        Decision outcome: {selectedRequest.status}
                      </div>
                      {selectedRequest.decided_by_name && (
                        <div className="text-[11px] text-[#5C6670]">
                          Decided by {selectedRequest.decided_by_name} on{' '}
                          {selectedRequest.decided_at ? new Date(selectedRequest.decided_at).toLocaleString('en-IN') : '—'}
                        </div>
                      )}
                      {selectedRequest.decision_remarks && (
                        <div className="text-[11px] text-[#5C6670]">
                          Remarks: {selectedRequest.decision_remarks}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-20 text-center text-xs text-[#5C6670]">
                Select an approval request from the list to review details
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 3. Rejection Reason Modal / Quick Reason Sheet                */}
      {/* ------------------------------------------------------------- */}
      {rejectingItem && (
        <div className="fixed inset-0 z-50 bg-[#17202A]/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E3E5E0] rounded-[10px] max-w-md w-full p-5 space-y-4 shadow-xl text-left font-sans">
            <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
              <div className="flex items-center gap-2 text-[#A8271F] font-bold text-sm">
                <XCircle className="w-4 h-4" />
                <span>Reject request {rejectingItem.request_no}</span>
              </div>
              <button
                onClick={() => {
                  setRejectingItem(null);
                  setRejectReason('');
                }}
                className="text-[#5C6670] hover:text-[#17202A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <label className="font-semibold text-[#17202A]">Quick reason:</label>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REASONS.map((r, i) => (
                  <button
                    key={i}
                    onClick={() => setRejectReason(r)}
                    className="px-2.5 py-1 text-[11px] bg-[#F3F4F1] hover:bg-[#E3E5E0] text-[#17202A] rounded border border-[#E3E5E0] transition-colors text-left cursor-pointer"
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="font-semibold text-[#17202A]">Rejection reason details (required):</label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="State clearly why this request cannot be approved..."
                className="w-full p-2.5 text-xs border border-[#E3E5E0] rounded-md text-[#17202A] focus:outline-hidden focus:border-[#13283A]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E3E5E0]">
              <button
                onClick={() => {
                  setRejectingItem(null);
                  setRejectReason('');
                }}
                className="px-3.5 py-2 text-xs font-semibold text-[#5C6670] hover:text-[#17202A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReject}
                disabled={rejectSubmitting || !rejectReason.trim()}
                className="px-4 py-2 bg-[#A8271F] hover:bg-[#A8271F]/90 disabled:opacity-50 text-white text-xs font-bold rounded-md cursor-pointer transition-colors"
              >
                {rejectSubmitting ? 'Rejecting...' : 'Confirm rejection'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 4. Phone Review Bottom Sheet (for 2-step / final payments)    */}
      {/* ------------------------------------------------------------- */}
      {phoneReviewItem && (
        <div className="lg:hidden fixed inset-0 z-50 bg-[#17202A]/60 flex flex-col justify-end">
          <div className="bg-white rounded-t-2xl max-h-[85vh] overflow-y-auto p-5 space-y-4 text-left shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
              <div>
                <span className="font-mono text-xs font-bold text-[#17202A]">
                  {phoneReviewItem.app_no}
                </span>
                <h3 className="text-base font-bold text-[#17202A] mt-0.5">
                  {phoneReviewItem.student_name}
                </h3>
              </div>
              <button
                onClick={() => setPhoneReviewItem(null)}
                className="p-1 rounded-full text-[#5C6670] hover:bg-[#F3F4F1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-[#F3F4F1] rounded-lg text-xs space-y-1.5">
              <div>College: <strong className="text-[#17202A]">{phoneReviewItem.college_name}</strong></div>
              <div>Team: <strong className="text-[#17202A]">{phoneReviewItem.team_name}</strong></div>
              <div>Submitted by: <strong className="text-[#17202A]">{phoneReviewItem.applicant_name} ({phoneReviewItem.applicant_role})</strong></div>
              <div>Target: <strong className="text-[#13283A]">{phoneReviewItem.stage_target_label || phoneReviewItem.submission_type}</strong></div>
            </div>

            {/* Decision buttons */}
            {activeTab === 'waiting_on_me' && (!isSuperAdmin || phoneReviewItem.submission_type === 'REOPEN') && (
              <div className="flex items-center gap-2 pt-2 border-t border-[#E3E5E0]">
                <button
                  onClick={() => {
                    setRejectingItem(phoneReviewItem);
                  }}
                  className="flex-1 py-2.5 border border-[#A8271F] bg-white text-[#A8271F] hover:bg-[#FBEBEA] font-bold text-xs rounded-md cursor-pointer transition-colors"
                >
                  Reject
                </button>
                <button
                  onClick={() => handleApprove(phoneReviewItem)}
                  className="flex-2 py-2.5 bg-[#1F3A56] hover:bg-[#13283A] text-white font-bold text-xs rounded-md cursor-pointer transition-colors shadow-xs"
                >
                  {getSpecificApproveLabel(phoneReviewItem)}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
