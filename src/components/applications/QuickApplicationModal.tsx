import React, { useState, useEffect, useRef } from 'react';
import { X, AlertCircle, CheckCircle2, AlertTriangle, ArrowRight, Save, Send } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { BRANCHES } from '../../data/branches';
import { BranchId } from '../../types/auth';

interface QuickApplicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccessNavigate?: (appId: string) => void;
}

export const QuickApplicationModal: React.FC<QuickApplicationModalProps> = ({
  isOpen,
  onClose,
  onSuccessNavigate,
}) => {
  const { checkDuplicate, createApplication } = useApp();
  const { user } = useAuth();
  const { branches } = useApp();

  const [activeColleges, setActiveColleges] = useState<{ id: string; name: string; location?: string }[]>([]);
  const [collegeLoadError, setCollegeLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const saveInProgress = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setCollegeLoadError('');
    setActiveColleges([]);
    apiClient.listColleges().then((entries) => {
      if (active) setActiveColleges(entries.filter((entry) => entry.active).map((entry) => ({
        id: String(entry.id), name: entry.name, location: entry.location,
      })));
    }).catch(() => {
      if (active) setCollegeLoadError('Could not load approved colleges. Reopen the form to retry.');
    });
    return () => { active = false; };
  }, [isOpen]);

  // Form states
  const [studentName, setStudentName] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [branchId, setBranchId] = useState<BranchId>(user.branchId || 'HYD');
  const [collegeId, setCollegeId] = useState('');
  const [courseOfInterest, setCourseOfInterest] = useState('B.Tech / Engineering');
  const [leadSource, setLeadSource] = useState<'Walk-in' | 'Website' | 'Education Fair' | 'Referral' | 'Social Media' | 'Inbound Call'>('Inbound Call');
  const [notes, setNotes] = useState('');

  // Additional optional details (expandable)
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [city, setCity] = useState('');
  const [twelfthScore, setTwelfthScore] = useState('');

  // Validation & status states
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [duplicateWarning, setDuplicateWarning] = useState<{ isDuplicate: boolean; message?: string; existingAppId?: string; otherAppsCount?: number }>({
    isDuplicate: false,
  });
  const [submissionSuccess, setSubmissionSuccess] = useState<{ appId: string; isDraft: boolean } | null>(null);

  // Initialize collegeId to first active college
  useEffect(() => {
    if (activeColleges.length > 0 && (!collegeId || !activeColleges.some((c) => c.id === collegeId))) {
      setCollegeId(activeColleges[0].id);
    }
  }, [activeColleges, collegeId]);

  // Sync default branch when user changes
  useEffect(() => {
    if (user.branchId) {
      setBranchId(user.branchId);
    }
  }, [user]);

  // Set default course when college changes
  useEffect(() => {
    setCourseOfInterest('B.Tech / Engineering');
  }, [collegeId]);

  // Dynamic duplicate checking as phone or college changes
  useEffect(() => {
    const cleanPhone = studentPhone.replace(/\D/g, '');
    if (cleanPhone.length >= 10 && collegeId) {
      const result = checkDuplicate(cleanPhone, collegeId);
      if (result.isDuplicate) {
        setDuplicateWarning({
          isDuplicate: true,
          message: result.message,
          existingAppId: result.existingAppId,
        });
      } else if (result.existingStudentApps && result.existingStudentApps.length > 0) {
        setDuplicateWarning({
          isDuplicate: false,
          message: `Notice: This student already has ${result.existingStudentApps.length} active application(s) for other colleges (${result.existingStudentApps.map((a) => a.collegeName).join(', ')}). Multiple college applications for the same student are permitted.`,
          otherAppsCount: result.existingStudentApps.length,
        });
      } else {
        setDuplicateWarning({ isDuplicate: false });
      }
    } else {
      setDuplicateWarning({ isDuplicate: false });
    }
  }, [studentPhone, collegeId, checkDuplicate]);

  if (!isOpen) return null;

  const handlePhoneChange = (val: string) => {
    let cleaned = val.replace(/\D/g, '');
    // If user pastes +91 or leading 0
    if (cleaned.length === 12 && cleaned.startsWith('91')) {
      cleaned = cleaned.slice(2);
    } else if (cleaned.length === 11 && cleaned.startsWith('0')) {
      cleaned = cleaned.slice(1);
    }
    cleaned = cleaned.slice(0, 10);

    if (cleaned.length > 0 && !['6', '7', '8', '9'].includes(cleaned[0])) {
      setErrors((prev) => ({
        ...prev,
        studentPhone: 'Phone number must start with 9, 8, 7, or 6',
      }));
      return;
    }

    setStudentPhone(cleaned);
    if (errors.studentPhone) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.studentPhone;
        return next;
      });
    }
  };

  const handleParentPhoneChange = (val: string) => {
    let cleaned = val.replace(/\D/g, '');
    if (cleaned.length === 12 && cleaned.startsWith('91')) {
      cleaned = cleaned.slice(2);
    } else if (cleaned.length === 11 && cleaned.startsWith('0')) {
      cleaned = cleaned.slice(1);
    }
    cleaned = cleaned.slice(0, 10);

    if (cleaned.length > 0 && !['6', '7', '8', '9'].includes(cleaned[0])) {
      setErrors((prev) => ({
        ...prev,
        parentPhone: 'Parent phone number must start with 9, 8, 7, or 6',
      }));
      return;
    }

    setParentPhone(cleaned);
    if (errors.parentPhone) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.parentPhone;
        return next;
      });
    }
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!studentName.trim()) errs.studentName = 'Student name is required';
    const cleanPhone = studentPhone.replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length !== 10) {
      errs.studentPhone = 'Valid 10-digit Indian phone number required (e.g. 9848012345)';
    } else if (!/^[6-9]/.test(cleanPhone)) {
      errs.studentPhone = 'Phone number must start with 9, 8, 7, or 6';
    }

    if (parentPhone.trim()) {
      const cleanParent = parentPhone.replace(/\D/g, '');
      if (cleanParent.length !== 10) {
        errs.parentPhone = 'Parent phone number must be 10 digits';
      } else if (!/^[6-9]/.test(cleanParent)) {
        errs.parentPhone = 'Parent phone number must start with 9, 8, 7, or 6';
      }
    }

    if (!activeColleges.some((college) => college.id === collegeId)) errs.collegeId = 'Select an approved college';
    if (parentName.trim() || parentPhone.trim() || twelfthScore.trim()) {
      errs.form = 'The referral API cannot save parent details or academic scores. Clear those fields before submitting.';
    }
    if (!courseOfInterest) errs.courseOfInterest = 'Course of interest is required';

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (asDraft: boolean) => {
    if (saveInProgress.current) return;
    if (!validate()) return;

    if (duplicateWarning.isDuplicate) {
      setErrors((prev) => ({
        ...prev,
        form: 'Cannot submit: Duplicate application for the same student and college is blocked.',
      }));
      return;
    }

    saveInProgress.current = true;
    setSaving(true);
    try {
    const res = await createApplication(
      {
        studentName,
        studentPhone,
        studentEmail,
        branchId,
        collegeId,
        courseOfInterest,
        leadSource,
        notes,
        parentName,
        parentPhone,
        city,
        twelfthScore,
        asDraft,
      }
    );

    if (res.success && res.appId) {
      const createdAppId = res.appId;
      setSubmissionSuccess({ appId: createdAppId, isDraft: asDraft });
      setTimeout(() => {
        handleReset();
        onClose();
        if (onSuccessNavigate) {
          onSuccessNavigate(createdAppId);
        }
      }, 1600);
    } else {
      setErrors((prev) => ({ ...prev, form: res.error || 'Failed to submit application.' }));
    }
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  };

  const handleReset = () => {
    setStudentName('');
    setStudentPhone('');
    setStudentEmail('');
    setNotes('');
    setParentName('');
    setParentPhone('');
    setCity('');
    setTwelfthScore('');
    setErrors({});
    setDuplicateWarning({ isDuplicate: false });
    setSubmissionSuccess(null);
  };

  const selectedCollege = activeColleges.find((c) => c.id === collegeId);

  return (
    <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#E3E5E0] flex flex-col overflow-hidden animate-in fade-in-50 zoom-in-95">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E3E5E0] flex items-center justify-between bg-[#F3F4F1]">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1F3A56]" />
              <h2 className="text-base font-bold text-[#17202A]">Quick Application Entry</h2>
              <span className="text-xs px-2 py-0.5 rounded bg-[#E5EBF1] text-[#1F3A56] font-semibold">
                Caller Portal
              </span>
            </div>
            <p className="text-xs text-[#5C6670] mt-0.5">
              Rapid admissions registration for counselling callers.
            </p>
          </div>
          <button
            onClick={() => {
              handleReset();
              onClose();
            }}
            className="text-[#5C6670] hover:text-[#5C6670] p-1.5 rounded-lg hover:bg-[#E3E5E0] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success View */}
        {submissionSuccess ? (
          <div className="p-8 text-center space-y-4 animate-in fade-in-50 zoom-in-95">
            <div className="w-14 h-14 bg-[#E7F3EC] text-[#1E7344] rounded-full flex items-center justify-center mx-auto shadow-sm">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-[#E7F3EC] text-[#1E7344] border border-[#1E7344] mb-2">
                ✓ Referral Created Successfully
              </span>
              <h3 className="text-lg font-bold text-[#17202A]">
                Application Successfully Submitted for Review!
              </h3>
              <p className="text-sm text-[#5C6670] mt-1">
                Application ID:{' '}
                <span className="font-mono font-bold text-[#1F3A56] bg-[#E5EBF1] px-2 py-0.5 rounded border border-[#E5EBF1]">
                  {submissionSuccess.appId}
                </span>
              </p>
            </div>

            <div className="p-4 bg-[#F3F4F1] rounded-xl border border-[#E3E5E0] text-xs text-[#5C6670] text-left max-w-md mx-auto space-y-1.5">
              <div className="font-semibold text-[#17202A]">Referral Summary:</div>
              <div>• Student: <strong className="text-[#17202A]">{studentName}</strong></div>
              <div>• College: <strong className="text-[#17202A]">{selectedCollege?.name}</strong></div>
              <div>• Status: <strong className="text-[#9A5B00] font-medium">Pending Approval</strong></div>
              <div>• Caller: <strong className="text-[#17202A]">{user.name}</strong> ({branchId} Branch)</div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
              <button
                id="close-success-referral-btn"
                onClick={() => {
                  const id = submissionSuccess.appId;
                  handleReset();
                  onClose();
                  if (onSuccessNavigate) onSuccessNavigate(id);
                }}
                className="inline-flex items-center justify-center px-5 py-2.5 bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-xl text-sm font-bold shadow-xs transition-colors cursor-pointer"
              >
                <span>Close & View in My Referrals</span>
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </button>
            </div>
          </div>
        ) : (
          /* Form View */
          <div className="p-6 overflow-y-auto space-y-5">
            {errors.form && (
              <div className="p-3 bg-[#FBEBEA] border border-[#FBEBEA] rounded-lg text-xs text-[#A8271F] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#A8271F]" />
                <span>{errors.form}</span>
              </div>
            )}

            {/* Duplicate Warning / Notice Banner */}
            {duplicateWarning.message && (
              <div
                className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                  duplicateWarning.isDuplicate
                    ? 'bg-[#FBEBEA] border-[#A8271F] text-[#A8271F]'
                    : 'bg-[#E5EBF1] border-[#E5EBF1] text-[#13283A]'
                }`}
              >
                {duplicateWarning.isDuplicate ? (
                  <AlertCircle className="w-5 h-5 text-[#A8271F] shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-[#1F3A56] shrink-0 mt-0.5" />
                )}
                <div className="flex-1">
                  <div className="font-semibold mb-0.5">
                    {duplicateWarning.isDuplicate ? 'Duplicate Application Blocked' : 'Existing Applicant Identified'}
                  </div>
                  <div>{duplicateWarning.message}</div>
                  {duplicateWarning.existingAppId && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        if (onSuccessNavigate && duplicateWarning.existingAppId) {
                          onSuccessNavigate(duplicateWarning.existingAppId);
                        }
                      }}
                      className="mt-2 text-xs font-semibold text-[#A8271F] hover:underline flex items-center gap-1"
                    >
                      View existing application ({duplicateWarning.existingAppId}) →
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Basic Required Fields Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Student Name */}
              <div>
                <label className="block text-xs font-semibold text-[#5C6670] mb-1">
                  Student Full Name <span className="text-[#A8271F]">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Sai Praneeth Varma"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[#1F3A56]/20 focus:border-[#1F3A56] transition-colors ${
                    errors.studentName ? 'border-[#A8271F] bg-[#FBEBEA]' : 'border-[#E3E5E0]'
                  }`}
                />
                {errors.studentName && (
                  <span className="text-[11px] text-[#A8271F] mt-1 block">{errors.studentName}</span>
                )}
              </div>

              {/* Student Phone */}
              <div>
                <label className="block text-xs font-semibold text-[#5C6670] mb-1">
                  Student Phone Number <span className="text-[#A8271F]">*</span>
                  <span className="text-[11px] text-[#5C6670] font-normal ml-1.5">(Starts with 9, 8, 7, or 6)</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-semibold text-[#5C6670]">
                    +91
                  </span>
                  <input
                    type="tel"
                    placeholder="98480 12345"
                    maxLength={10}
                    value={studentPhone}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    className={`w-full pl-11 pr-3 py-2 text-sm border rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[#1F3A56]/20 focus:border-[#1F3A56] transition-colors font-mono ${
                      errors.studentPhone ? 'border-[#A8271F] bg-[#FBEBEA]' : 'border-[#E3E5E0]'
                    }`}
                  />
                </div>
                {errors.studentPhone && (
                  <span className="text-[11px] text-[#A8271F] mt-1 block">{errors.studentPhone}</span>
                )}
              </div>

              {/* College of Interest */}
              <div>
                <label className="block text-xs font-semibold text-[#5C6670] mb-1">
                  College <span className="text-[#A8271F]">*</span>
                </label>
                <select
                  id="referral-college-select"
                  value={collegeId}
                  onChange={(e) => setCollegeId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[#1F3A56]/20 focus:border-[#1F3A56] transition-colors bg-white font-medium text-[#17202A]"
                >
                  {activeColleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.location ? `(${c.location})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {collegeLoadError && <p role="alert">{collegeLoadError}</p>}

              {/* Course (Strictly 4 categories: B.Tech, Medical, MBA, Others) */}
              <div>
                <label className="block text-xs font-semibold text-[#5C6670] mb-1">
                  Course / Program <span className="text-[#A8271F]">*</span>
                </label>
                <select
                  id="referral-course-select"
                  value={courseOfInterest}
                  onChange={(e) => setCourseOfInterest(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[#1F3A56]/20 focus:border-[#1F3A56] transition-colors bg-white font-medium text-[#17202A]"
                >
                  <option value="B.Tech / Engineering">B.Tech / Engineering</option>
                  <option value="Nursing">Nursing</option>
                  <option value="Paramedical">Paramedical</option>
                  <option value="MBA">MBA</option>
                  <option value="Others">Others</option>
                </select>
              </div>

              {/* Branch */}
              <div>
                <label className="block text-xs font-semibold text-[#5C6670] mb-1">
                  Counselling Branch <span className="text-[#A8271F]">*</span>
                </label>
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value as BranchId)}
                  disabled={user.role !== 'SUPER_ADMIN'}
                  className="w-full px-3 py-2 text-sm border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#1F3A56] transition-colors bg-white disabled:bg-[#EEF0F2] disabled:text-[#5C6670]"
                >
                  {(branches && branches.length > 0 ? branches : BRANCHES).map((b) => (
                    <option key={b.id || b.code} value={b.code || b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                {user.role !== 'SUPER_ADMIN' && (
                  <span className="text-[10px] text-[#5C6670] mt-0.5 block">
                    Defaulted to your authorized branch ({user.branchId}).
                  </span>
                )}
              </div>
            </div>

            {/* Optional Notes */}
            <div>
              <label className="block text-xs font-semibold text-[#5C6670] mb-1">
                Caller Notes / Conversation Summary (Optional)
              </label>
              <textarea
                rows={2}
                placeholder="Key highlights from initial counselling call, student preferences, parental budget..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#1F3A56] transition-colors"
              />
            </div>

            {/* Expandable Optional Details */}
            <div className="pt-2 border-t border-[#E3E5E0]">
              <button
                type="button"
                onClick={() => setShowMoreDetails(!showMoreDetails)}
                className="text-xs font-semibold text-[#1F3A56] hover:text-[#13283A] flex items-center gap-1"
              >
                {showMoreDetails ? '– Hide Additional Details' : '+ Add More Details Now (Parent Contact, 12th Marks, City)'}
              </button>

              {showMoreDetails && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#F3F4F1] rounded-xl border border-[#E3E5E0]">
                  <div>
                    <label className="block text-[11px] font-medium text-[#5C6670] mb-0.5">Parent / Guardian Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Suresh Varma"
                      value={parentName}
                      onChange={(e) => setParentName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E3E5E0] rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5C6670] mb-0.5">Parent Phone Number</label>
                    <input
                      type="tel"
                      placeholder="10-digit number"
                      maxLength={10}
                      value={parentPhone}
                      onChange={(e) => handleParentPhoneChange(e.target.value)}
                      className={`w-full px-2.5 py-1.5 text-xs border rounded bg-white font-mono ${
                        errors.parentPhone ? 'border-[#A8271F] bg-[#FBEBEA]' : 'border-[#E3E5E0]'
                      }`}
                    />
                    {errors.parentPhone && (
                      <span className="text-[10px] text-[#A8271F] mt-0.5 block">{errors.parentPhone}</span>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5C6670] mb-0.5">City / Location</label>
                    <input
                      type="text"
                      placeholder="e.g. Hyderabad / Vijayawada"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E3E5E0] rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5C6670] mb-0.5">12th Marks / %</label>
                    <input
                      type="text"
                      placeholder="e.g. 94.5%"
                      value={twelfthScore}
                      onChange={(e) => setTwelfthScore(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E3E5E0] rounded bg-white"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Submitter attribution */}
            <div className="p-3 bg-[#F3F4F1] rounded-lg text-xs text-[#5C6670] flex items-center justify-between">
              <span>
                Registering as: <strong className="text-[#17202A]">{user.name}</strong> ({user.role})
              </span>
              <span>Branch: <strong className="text-[#17202A]">{branchId}</strong></span>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        {!submissionSuccess && (
          <div className="px-6 py-3.5 bg-[#F3F4F1] border-t border-[#E3E5E0] flex items-center justify-between">
            <button
              type="button"
              id="cancel-referral-btn"
              onClick={() => {
                handleReset();
                onClose();
              }}
              className="px-4 py-2 text-sm font-semibold text-[#5C6670] hover:bg-[#E3E5E0] rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <div className="flex items-center gap-2">


              <button type="button" disabled={saving || !activeColleges.length || duplicateWarning.isDuplicate}
                onClick={() => handleSubmit(true)} className="px-3 py-2 text-sm font-semibold">
                Save Draft
              </button>
              <button
                type="button"
                id="save-referral-btn"
                disabled={saving || !activeColleges.length || duplicateWarning.isDuplicate}
                onClick={() => handleSubmit(false)}
                className="inline-flex items-center px-5 py-2.5 bg-[#1F3A56] hover:bg-[#13283A] disabled:opacity-50 text-white rounded-lg text-sm font-bold shadow-xs transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4 mr-1.5" />
                {saving ? 'Saving referral...' : 'Save Referral'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
