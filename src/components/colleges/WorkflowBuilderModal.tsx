import { apiClient } from '../../services/apiClient';
import React, { useEffect, useRef, useState } from 'react';
import { 
  X, Plus, ArrowUp, ArrowDown, Trash2, Check, 
  AlertTriangle, GitFork, Info, Eye, CheckCircle2, 
  HelpCircle, Sparkles, MoveVertical
} from 'lucide-react';
import { College } from '../../data/colleges';
import { WorkflowVersion, WorkflowStage, StandardStageType } from '../../types/workflow';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';

interface WorkflowBuilderModalProps {
  college: College;
  isOpen: boolean;
  onClose: () => void;
}

export const WorkflowBuilderModal: React.FC<WorkflowBuilderModalProps> = ({
  college,
  isOpen,
  onClose,
}) => {
  const { workflows, saveWorkflowVersion, getCollegeWorkflow } = useApp();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const currentWorkflow = getCollegeWorkflow(college.id);

  // Editable stages copy
  const [stages, setStages] = useState<WorkflowStage[]>(() => {
    return currentWorkflow.stages.map((s, idx) => ({ ...s, order: idx + 1 }));
  });

  const [changeNotes, setChangeNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showLivePreview, setShowLivePreview] = useState(true);

  const [loaded, setLoaded] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const publishingRef = useRef(false);
  useEffect(() => {
    if (!isOpen || !isSuperAdmin) return;
    let mounted = true;
    setLoaded(false);
    setErrorMsg('');
    apiClient.listColleges().then(async rows => {
      const matches = rows.filter(row => /^\d+$/.test(college.id)
        ? String(row.id) === college.id : row.code === college.code);
      if (matches.length !== 1) throw new Error('College could not be matched to a server record.');
      const versions = await apiClient.listCollegeWorkflows(matches[0].id);
      if (!mounted) return;
      const current = versions.find(version => version.is_active);
      if (current) setStages(current.stages.map(stage => ({
        id: String(stage.id), name: stage.name, order: stage.stage_order,
        stageType: stage.stage_type as StandardStageType, isRequired: stage.is_required,
        canSkip: stage.can_skip, requiredFields: stage.required_fields as WorkflowStage['requiredFields'], active: true,
        description: stage.description ?? undefined,
        completionRequirements: stage.completion_requirements ?? undefined,
      })));
      setLoaded(true);
    }).catch(error => {
      if (mounted) setErrorMsg(error instanceof Error ? error.message : 'Workflow could not be loaded.');
    });
    return () => { mounted = false; };
  }, [isOpen, isSuperAdmin, college.id, college.code]);

  if (!isOpen) return null;

  // Move stage up
  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    const updated = [...stages];
    const temp = updated[index - 1];
    updated[index - 1] = updated[index];
    updated[index] = temp;
    setStages(updated.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  // Move stage down
  const handleMoveDown = (index: number) => {
    if (index === stages.length - 1) return;
    const updated = [...stages];
    const temp = updated[index + 1];
    updated[index + 1] = updated[index];
    updated[index] = temp;
    setStages(updated.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  // Add new stage
  const handleAddStage = () => {
    const nextOrder = stages.length + 1;
    const prefix = (college.code || college.id.replace('COL-', '')).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const newStage: WorkflowStage = {
      id: `STG-${prefix}-${String(nextOrder).padStart(2, '0')}-${Date.now().toString().slice(-3)}`,
      name: `New Stage ${nextOrder}`,
      description: 'Stage description and guidelines for counselling teams',
      order: nextOrder,
      isRequired: true,
      canSkip: false,
      active: true,
      stageType: nextOrder === 1 ? 'APPLICATION' : 'OTHER',
      completionRequirements: 'Mandatory verification document or fee clearance',
    };
    setStages([...stages, newStage]);
  };

  // Update specific stage property
  const handleUpdateStage = (index: number, updates: Partial<WorkflowStage>) => {
    setStages((prev) =>
      prev.map((s, idx) => (idx === index ? { ...s, ...updates } : s))
    );
  };

  // Delete stage
  const handleDeleteStage = (index: number) => {
    if (stages.length <= 1) {
      setErrorMsg('A workflow must have at least one stage.');
      return;
    }
    const updated = stages.filter((_, idx) => idx !== index);
    setStages(updated.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  // Validate and Save
  const handleSave = async () => {
    if (!loaded || publishingRef.current || !isSuperAdmin) return;
    setErrorMsg('');
    setSuccessMsg('');

    // Validation
    if (stages.length < 1) {
      setErrorMsg('Validation Error: A workflow must have at least 1 stage.');
      return;
    }

    for (let i = 0; i < stages.length; i++) {
      if (!stages[i].name || !stages[i].name.trim()) {
        setErrorMsg(`Validation Error: Stage #${i + 1} must have a non-empty name.`);
        return;
      }
    }

    publishingRef.current = true;
    setPublishing(true);
    const res = await saveWorkflowVersion(college.id, stages, changeNotes, user);
    if (!res.success) {
      publishingRef.current = false;
      setPublishing(false);
      setErrorMsg(res.error || 'Failed to save workflow.');
      return;
    }

    setSuccessMsg(`Workflow successfully updated! New active version "${res.versionId}" created.`);
    setTimeout(() => {
      onClose();
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#13283A]/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-[#E3E5E0] w-full max-w-4xl max-h-[92vh] flex flex-col my-auto overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E3E5E0] flex items-center justify-between bg-[#F3F4F1]/80 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1F3A56] text-white flex items-center justify-center shadow-md">
              <GitFork className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-[#17202A]">
                  Admission Workflow Builder
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E5EBF1] text-[#13283A] border border-[#E5EBF1]">
                  Active: {currentWorkflow.id} (v{currentWorkflow.versionNumber})
                </span>
              </div>
              <p className="text-xs text-[#5C6670]">
                Configuring admission progression pipeline for <strong className="text-[#17202A]">{college.name}</strong>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-[#5C6670] hover:text-[#5C6670] hover:bg-[#E3E5E0] rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Versioning & Architecture Notice */}
          <div className="p-4 bg-[#FBF1E1] border border-[#FBF1E1] rounded-xl flex items-start gap-3">
            <Info className="w-5 h-5 text-[#9A5B00] shrink-0 mt-0.5" />
            <div className="text-xs text-[#9A5B00] space-y-1">
              <p className="font-bold">Workflow Versioning & Historical Immutability</p>
              <p className="text-[#9A5B00] leading-relaxed">
                Saving changes creates a new immutable version. Existing referrals retain their historical workflow version and completed stage timestamps without disruption. New referrals will automatically follow this updated progression pipeline.
              </p>
            </div>
          </div>

          {!isSuperAdmin && (
            <div className="p-3.5 bg-[#EEF0F2] border border-[#E3E5E0] rounded-xl text-xs text-[#5C6670] font-medium">
              Notice: Workflow customization and stage configuration is strictly restricted to Super Admin. You are viewing in read-only inspection mode.
            </div>
          )}

          {/* Feedback Alerts */}
          {errorMsg && (
            <div className="p-3.5 bg-[#FBEBEA] border border-[#FBEBEA] text-[#A8271F] text-xs rounded-xl flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#A8271F]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 bg-[#E7F3EC] border border-[#E7F3EC] text-[#1E7344] text-xs rounded-xl flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1E7344]" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Live Progression Stepper Preview Toggle */}
          <div className="border border-[#E3E5E0] rounded-xl p-4 bg-[#F3F4F1]/50">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#1F3A56]" />
                <h4 className="text-xs font-bold text-[#17202A] uppercase tracking-wide">
                  Caller UI Live Preview ({stages.length} Stages)
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowLivePreview(!showLivePreview)}
                className="text-xs text-[#1F3A56] hover:text-[#13283A] font-semibold cursor-pointer"
              >
                {showLivePreview ? 'Collapse Preview' : 'Show Preview'}
              </button>
            </div>

            {showLivePreview && (
              <div className="p-3 bg-white border border-[#E3E5E0] rounded-lg overflow-x-auto">
                <div className="flex items-center gap-2 min-w-max py-2">
                  {stages.map((stg, idx) => (
                    <React.Fragment key={stg.id || idx}>
                      <div className="flex flex-col items-center gap-1.5 px-3 py-2 bg-[#F3F4F1] border border-[#E3E5E0] rounded-lg text-center max-w-[140px]">
                        <span className="w-6 h-6 rounded-full bg-[#1F3A56] text-white text-[11px] font-bold flex items-center justify-center shadow-xs">
                          {idx + 1}
                        </span>
                        <span className="text-[11px] font-semibold text-[#17202A] line-clamp-2 leading-tight">
                          {stg.name || `Stage ${idx + 1}`}
                        </span>
                        <div className="flex items-center gap-1 mt-1">
                          {stg.isRequired ? (
                            <span className="px-1.5 py-0.2 bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC] rounded text-[9px] font-bold">
                              Req
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.2 bg-[#EEF0F2] text-[#5C6670] border border-[#E3E5E0] rounded text-[9px] font-medium">
                              Opt
                            </span>
                          )}
                          {stg.canSkip && (
                            <span className="px-1.5 py-0.2 bg-[#FBF1E1] text-[#9A5B00] border border-[#FBF1E1] rounded text-[9px] font-bold">
                              N/A
                            </span>
                          )}
                        </div>
                      </div>
                      {idx < stages.length - 1 && (
                        <div className="w-4 h-0.5 bg-[#E3E5E0] shrink-0" />
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Configurable Stages List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-[#5C6670] uppercase tracking-wide">
                Configured Progression Stages ({stages.length})
              </h4>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={handleAddStage}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#E5EBF1] text-[#1F3A56] hover:bg-[#E5EBF1] border border-[#E5EBF1] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Stage
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {stages.map((stage, index) => (
                <div
                  key={stage.id || index}
                  className="p-3.5 bg-white border border-[#E3E5E0] rounded-xl shadow-2xs hover:border-[#E3E5E0] transition-all flex flex-col md:flex-row md:items-center gap-3"
                >
                  {/* Order & Reorder Controls */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="w-7 h-7 rounded-lg bg-[#1F3A56] text-white text-xs font-bold flex items-center justify-center shadow-xs">
                      {index + 1}
                    </span>
                    <div className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleMoveUp(index)}
                        disabled={index === 0}
                        title="Move Stage Up"
                        className="p-1 rounded text-[#5C6670] hover:text-[#5C6670] hover:bg-[#EEF0F2] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveDown(index)}
                        disabled={index === stages.length - 1}
                        title="Move Stage Down"
                        className="p-1 rounded text-[#5C6670] hover:text-[#5C6670] hover:bg-[#EEF0F2] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Stage Details Input */}
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {/* Stage Name */}
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-bold text-[#5C6670] uppercase block mb-0.5">
                        Stage Name *
                      </label>
                      <input
                        type="text"
                        value={stage.name}
                        onChange={(e) => handleUpdateStage(index, { name: e.target.value })}
                        placeholder="e.g. NAT Exam Booked / Seat Reservation"
                        className="w-full text-xs font-semibold text-[#17202A] border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 focus:border-[#1F3A56] focus:outline-hidden"
                      />
                    </div>

                    {/* Standard Stage Type for Cross-College Normalization */}
                    <div>
                      <label className="text-[10px] font-bold text-[#5C6670] uppercase block mb-0.5">
                        Company KPI Type
                      </label>
                      <select
                        value={stage.stageType || 'OTHER'}
                        onChange={(e) => handleUpdateStage(index, { stageType: e.target.value as StandardStageType })}
                        className="w-full text-xs text-[#5C6670] border border-[#E3E5E0] rounded-lg px-2 py-1.5 bg-[#F3F4F1] focus:border-[#1F3A56] focus:outline-hidden"
                      >
                        <option value="APPLICATION">Application Profile</option>
                        <option value="DOCUMENTATION">Documentation</option>
                        <option value="ENTRANCE_EXAM">Entrance Exam</option>
                        <option value="CAMPUS_VISIT">Campus Visit</option>
                        <option value="COUNSELLING">Counselling Session</option>
                        <option value="INITIAL_ADMISSION">Initial Admission (Seat Deposit)</option>
                        <option value="FINAL_ENROLLMENT">Final Enrollment</option>
                        <option value="OTHER">Other College Milestone</option>
                      </select>
                    </div>

                    {/* Requirements / Description */}
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-bold text-[#5C6670] uppercase block mb-0.5">
                        Completion Requirements / Notes
                      </label>
                      <input
                        type="text"
                        value={stage.completionRequirements || ''}
                        onChange={(e) => handleUpdateStage(index, { completionRequirements: e.target.value })}
                        placeholder="e.g. Provisional offer letter or fee clearance receipt"
                        className="w-full text-xs text-[#5C6670] border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 focus:border-[#1F3A56] focus:outline-hidden"
                      />
                    </div>

                    {/* Checkboxes: Active, Required, Skip as NA */}
                    <div className="flex flex-wrap items-center gap-3 pt-3">
                      <label className="inline-flex items-center gap-1.5 text-xs text-[#5C6670] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={stage.active !== false}
                          onChange={(e) => handleUpdateStage(index, { active: e.target.checked })}
                          className="rounded text-[#1E7344] focus:ring-[#1E7344]"
                        />
                        <span className={`font-semibold text-[11px] ${stage.active !== false ? 'text-[#1E7344]' : 'text-[#5C6670]'}`}>
                          {stage.active !== false ? 'Active Stage' : 'Deactivated'}
                        </span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-xs text-[#5C6670] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={stage.isRequired}
                          onChange={(e) => handleUpdateStage(index, { isRequired: e.target.checked })}
                          className="rounded text-[#1F3A56] focus:ring-[#1F3A56]"
                        />
                        <span className="font-medium text-[11px]">Required</span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-xs text-[#5C6670] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={stage.canSkip || false}
                          onChange={(e) => handleUpdateStage(index, { canSkip: e.target.checked })}
                          className="rounded text-[#1F3A56] focus:ring-[#1F3A56]"
                        />
                        <span className="font-medium text-[11px]">Can Skip as N/A</span>
                      </label>
                    </div>

                    {/* Stage-Specific Fields Configuration */}
                    <div className="sm:col-span-2 md:col-span-3 pt-1 border-t border-[#E3E5E0] flex flex-wrap items-center gap-3 text-[11px] text-[#5C6670]">
                      <span className="font-bold text-[#5C6670] uppercase text-[10px]">
                        Stage-Specific Fields:
                      </span>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={stage.requiredFields?.some(f => f.id === 'actual_timestamp') ?? true}
                          onChange={(e) => {
                            const cur = stage.requiredFields || [];
                            const updated = e.target.checked
                              ? [...cur, { id: 'actual_timestamp', label: 'Actual Completion Date & Time', type: 'datetime' as const, required: true }]
                              : cur.filter(f => f.id !== 'actual_timestamp');
                            handleUpdateStage(index, { requiredFields: updated });
                          }}
                          className="rounded text-[#1F3A56]"
                        />
                        <span>Actual Event Timestamp (IST)</span>
                      </label>

                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={stage.requiredFields?.some(f => f.id === 'scheduled_date') ?? (stage.stageType === 'ENTRANCE_EXAM' || stage.stageType === 'CAMPUS_VISIT')}
                          onChange={(e) => {
                            const cur = stage.requiredFields || [];
                            const updated = e.target.checked
                              ? [...cur, { id: 'scheduled_date', label: 'Scheduled Date & Time', type: 'datetime' as const, required: false }]
                              : cur.filter(f => f.id !== 'scheduled_date');
                            handleUpdateStage(index, { requiredFields: updated });
                          }}
                          className="rounded text-[#1F3A56]"
                        />
                        <span>Scheduled Date & Time</span>
                      </label>
                    </div>
                  </div>

                  {/* Delete Button */}
                  <div className="shrink-0 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => handleDeleteStage(index)}
                      title="Delete Stage"
                      className="p-2 text-[#A8271F] hover:text-[#A8271F] hover:bg-[#FBEBEA] rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Change Notes */}
          <div className="space-y-1.5 pt-2">
            <label className="text-xs font-bold text-[#5C6670] uppercase tracking-wide block">
              Version Change Notes (Saved in Audit History)
            </label>
            <input
              type="text"
              value={changeNotes}
              onChange={(e) => setChangeNotes(e.target.value)}
              placeholder="e.g. Added counselling registration stage and reordered fee clearance steps."
              className="w-full text-xs text-[#17202A] border border-[#E3E5E0] rounded-xl px-3.5 py-2.5 focus:border-[#1F3A56] focus:outline-hidden bg-[#F3F4F1]/50"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#E3E5E0] bg-[#F3F4F1] flex items-center justify-between shrink-0">
          <div className="text-xs text-[#5C6670]">
            Current stages: <strong className="text-[#17202A]">{stages.length}</strong>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#E3E5E0] text-[#5C6670] hover:bg-[#EEF0F2] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              {isSuperAdmin ? 'Cancel' : 'Close'}
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={handleSave}
                disabled={!loaded || publishing}
                className="px-5 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-xl text-xs font-semibold shadow-md transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" /> Save & Activate Version
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
