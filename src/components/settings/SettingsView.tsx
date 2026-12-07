import { ApprovalPolicySettings } from './ApprovalPolicySettings';
import React, { useState, useMemo } from 'react';
import { 
  Settings, School, Building2, Shield, KeyRound, 
  Clock, Database, Check, AlertCircle, Award, 
  GitFork, Plus, Sliders, CheckCircle2, Edit2, 
  ChevronRight, Calendar, ArrowUpRight, History
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { College } from '../../data/colleges';
import { BRANCHES } from '../../data/branches';
import { WorkflowBuilderModal } from '../colleges/WorkflowBuilderModal';
import { IncentiveSettingsModal } from '../colleges/IncentiveSettingsModal';
import { CollegeFormModal } from '../colleges/CollegeFormModal';
import { BranchManagementSection } from './BranchManagementSection';
import { ApprovalPolicy, ReviewerRole, SubmissionType } from '../../types/approval';

export const SettingsView: React.FC = () => {
  const { 
    colleges, 
    workflows, 
    branchIncentiveRates, 
    auditLogs, 
    getCollegeWorkflow,
    toggleCollegeActive,
    approvalPolicies,
    updateApprovalPolicy,
    toggleApprovalPolicyActive
  } = useApp();
  const { user, isSuperAdmin, isBranchAdmin } = useAuth();

  const [activeSection, setActiveSection] = useState<'approval_policy' | 'college_incentive' | 'colleges' | 'branches' | 'auth' | 'backend'>('approval_policy');
  const [editingPolicy, setEditingPolicy] = useState<ApprovalPolicy | null>(null);
  const [policySuccessMsg, setPolicySuccessMsg] = useState<string | null>(null);
  
  // Selected college for College & Incentive Configuration
  const [selectedCollegeId, setSelectedCollegeId] = useState<string>(colleges[0]?.id || 'COL-KAVERI');
  const [subTab, setSubTab] = useState<'workflow' | 'incentives' | 'history'>('workflow');

  // Modals state
  const [workflowModalCollege, setWorkflowModalCollege] = useState<College | null>(null);
  const [incentiveModalCollege, setIncentiveModalCollege] = useState<College | null>(null);
  const [collegeFormOpen, setCollegeFormOpen] = useState(false);
  const [editingCollege, setEditingCollege] = useState<College | null>(null);

  // Selected college object & its active workflow
  const selectedCollege = useMemo(() => {
    return colleges.find((c) => c.id === selectedCollegeId) || colleges[0];
  }, [colleges, selectedCollegeId]);

  const activeWorkflow = useMemo(() => {
    if (!selectedCollege) return null;
    return getCollegeWorkflow(selectedCollege.id);
  }, [selectedCollege, getCollegeWorkflow]);

  const collegeRules = useMemo(() => {
    if (!selectedCollege) return [];
    return branchIncentiveRates.filter((r) => r.collegeId === selectedCollege.id);
  }, [selectedCollege, branchIncentiveRates]);

  // College-specific audit history
  const collegeHistory = useMemo(() => {
    if (!selectedCollege) return [];
    return auditLogs.filter((log) => 
      log.entityId === selectedCollege.id || 
      (log.entityType === 'COLLEGE' && log.entityId === selectedCollege.id) ||
      (log.details && log.details.toLowerCase().includes(selectedCollege.name.toLowerCase()))
    ).slice(0, 10);
  }, [selectedCollege, auditLogs]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-[#E3E5E0] shadow-xs">
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-[#E5EBF1] text-[#1F3A56] border border-[#E5EBF1]">
            System Administration
          </span>
          <span className="text-xs text-[#5C6670] font-semibold">• Configurable Master Rules & Policies</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-black text-[#17202A] mt-1">Settings & Master Configuration</h1>
        <p className="text-xs sm:text-sm text-[#5C6670] mt-0.5">
          Enterprise configuration workspace for university workflows, caller incentive policies, and branch settings.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {/* Navigation Sidebar */}
        <div className="bg-white p-3 rounded-xl border border-[#E3E5E0] shadow-xs space-y-1 text-xs font-semibold h-fit">
          <button
            onClick={() => setActiveSection('approval_policy')}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
              activeSection === 'approval_policy'
                ? 'bg-[#1F3A56] text-white font-bold shadow-xs'
                : 'text-[#5C6670] hover:bg-[#F3F4F1]'
            }`}
          >
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 shrink-0" />
              <span>Approval Policy Engine</span>
            </div>
            <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${
              activeSection === 'approval_policy' ? 'bg-white/20 text-white' : 'bg-[#E5EBF1] text-[#1F3A56]'
            }`}>
              Part 5
            </span>
          </button>

          <button
            onClick={() => setActiveSection('college_incentive')}
            className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
              activeSection === 'college_incentive'
                ? 'bg-[#1F3A56] text-white font-bold shadow-xs'
                : 'text-[#5C6670] hover:bg-[#F3F4F1]'
            }`}
          >
            <Sliders className="w-4 h-4 shrink-0" />
            <span>College & Incentive Configuration</span>
          </button>

          <button
            onClick={() => setActiveSection('colleges')}
            className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
              activeSection === 'colleges'
                ? 'bg-[#1F3A56] text-white font-bold shadow-xs'
                : 'text-[#5C6670] hover:bg-[#F3F4F1]'
            }`}
          >
            <School className="w-4 h-4 shrink-0" />
            <span>Partner Universities Catalog</span>
          </button>

          {isSuperAdmin && (
            <button
              onClick={() => setActiveSection('branches')}
              className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                activeSection === 'branches'
                  ? 'bg-[#1F3A56] text-white font-bold shadow-xs'
                  : 'text-[#5C6670] hover:bg-[#F3F4F1]'
              }`}
            >
              <Building2 className="w-4 h-4 shrink-0" />
              <span>Branch Configuration</span>
            </button>
          )}

          <button
            onClick={() => setActiveSection('auth')}
            className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
              activeSection === 'auth'
                ? 'bg-[#1F3A56] text-white font-bold shadow-xs'
                : 'text-[#5C6670] hover:bg-[#F3F4F1]'
            }`}
          >
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>Auth & Security Policies</span>
          </button>

          <button
            onClick={() => setActiveSection('backend')}
            className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
              activeSection === 'backend'
                ? 'bg-[#1F3A56] text-white font-bold shadow-xs'
                : 'text-[#5C6670] hover:bg-[#F3F4F1]'
            }`}
          >
            <Database className="w-4 h-4 shrink-0" />
            <span>Backend API Blueprints</span>
          </button>
        </div>

        {/* Content Panel */}
        <div className="md:col-span-3 space-y-4">
          {/* SECTION 0: APPROVAL POLICY CONFIGURATION (Part 5.1) */}
          {activeSection === 'approval_policy' && <ApprovalPolicySettings />}

          {activeSection === 'college_incentive' && (
            <div className="space-y-4">
              {/* College Selection Bar */}
              <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex-1 max-w-md">
                  <label className="text-[11px] font-bold text-[#5C6670] uppercase tracking-wider block mb-1">
                    Select University / College to Configure:
                  </label>
                  <select
                    value={selectedCollegeId}
                    onChange={(e) => setSelectedCollegeId(e.target.value)}
                    className="w-full text-xs font-semibold text-[#17202A] border border-[#E3E5E0] rounded-lg p-2.5 bg-[#F3F4F1] focus:outline-hidden focus:border-[#1F3A56]"
                  >
                    {colleges.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code}) — {c.active ? 'Active' : 'Inactive'}
                      </option>
                    ))}
                  </select>
                </div>

                {(isSuperAdmin || isBranchAdmin) && (
                  <button
                    onClick={() => {
                      setEditingCollege(null);
                      setCollegeFormOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#E5EBF1] text-[#1F3A56] hover:bg-[#E5EBF1] border border-[#E5EBF1] rounded-lg text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add New College</span>
                  </button>
                )}
              </div>

              {/* Selected College Summary Banner */}
              {selectedCollege && (
                <div className="bg-gradient-to-r from-[#13283A] via-[#1C3549] to-[#1F3A56] text-white p-5 rounded-xl shadow-xs border border-[#1F3A56] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base sm:text-lg font-black text-white">
                        {selectedCollege.name}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-white/10 text-[#5C6670]">
                        {selectedCollege.code}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${selectedCollege.active ? 'bg-[#1E7344] text-[#1E7344] border border-[#1E7344]' : 'bg-[#A8271F] text-[#A8271F] border border-[#A8271F]'}`}>
                        {selectedCollege.active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <div className="text-xs text-[#5C6670] mt-1">
                      {selectedCollege.location} • {selectedCollege.type} • Active Workflow: <span className="font-mono text-[#9A5B00] font-semibold">{selectedCollege.activeWorkflowVersionId}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => setWorkflowModalCollege(selectedCollege)}
                      className="px-3 py-1.5 bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <GitFork className="w-3.5 h-3.5" />
                      <span>Edit Workflow</span>
                    </button>
                    <button
                      onClick={() => setIncentiveModalCollege(selectedCollege)}
                      className="px-3 py-1.5 bg-[#9A5B00] hover:bg-[#9A5B00] text-[#17202A] rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>Edit Incentives</span>
                    </button>
                    <button
                      onClick={() => {
                        setEditingCollege(selectedCollege);
                        setCollegeFormOpen(true);
                      }}
                      className="p-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs transition-colors cursor-pointer"
                      title="Edit College Profile"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Sub-Tab Navigation */}
              <div className="flex items-center gap-2 border-b border-[#E3E5E0] text-xs font-bold">
                <button
                  onClick={() => setSubTab('workflow')}
                  className={`pb-2.5 px-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                    subTab === 'workflow'
                      ? 'border-[#1F3A56] text-[#1F3A56]'
                      : 'border-transparent text-[#5C6670] hover:text-[#17202A]'
                  }`}
                >
                  <GitFork className="w-3.5 h-3.5" />
                  <span>Workflow Stages ({activeWorkflow?.stages.length || 0})</span>
                </button>

                <button
                  onClick={() => setSubTab('incentives')}
                  className={`pb-2.5 px-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                    subTab === 'incentives'
                      ? 'border-[#1F3A56] text-[#1F3A56]'
                      : 'border-transparent text-[#5C6670] hover:text-[#17202A]'
                  }`}
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Incentive Milestone Rules ({collegeRules.length})</span>
                </button>

                <button
                  onClick={() => setSubTab('history')}
                  className={`pb-2.5 px-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                    subTab === 'history'
                      ? 'border-[#1F3A56] text-[#1F3A56]'
                      : 'border-transparent text-[#5C6670] hover:text-[#17202A]'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Version Change History</span>
                </button>
              </div>

              {/* SUBTAB 1: WORKFLOW STAGES */}
              {subTab === 'workflow' && activeWorkflow && (
                <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-[#E3E5E0]">
                    <div>
                      <h3 className="text-sm font-bold text-[#17202A]">
                        {activeWorkflow.title || `${selectedCollege?.name} Admission Workflow`}
                      </h3>
                      <p className="text-xs text-[#5C6670] mt-0.5">
                        Active Version: <span className="font-mono font-semibold text-[#1F3A56]">{activeWorkflow.id}</span> • Version {activeWorkflow.versionNumber}
                      </p>
                    </div>

                    <button
                      onClick={() => setWorkflowModalCollege(selectedCollege)}
                      className="px-3 py-1.5 bg-[#E5EBF1] text-[#1F3A56] hover:bg-[#E5EBF1] border border-[#E5EBF1] rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add / Reorder Stages
                    </button>
                  </div>

                  {/* Stages List */}
                  <div className="space-y-2.5">
                    {activeWorkflow.stages.map((stage, idx) => (
                      <div
                        key={stage.id || idx}
                        className="p-3.5 bg-[#F3F4F1] rounded-xl border border-[#E3E5E0] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-6 h-6 rounded-md bg-[#1F3A56] text-white font-bold text-xs flex items-center justify-center shrink-0">
                            {stage.order || idx + 1}
                          </span>
                          <div>
                            <div className="font-bold text-[#17202A] text-sm flex items-center gap-2">
                              <span>{stage.name}</span>
                              <span className="text-[10px] font-mono text-[#5C6670]">({stage.id})</span>
                            </div>
                            <div className="text-[11px] text-[#5C6670] mt-0.5 flex flex-wrap items-center gap-2">
                              <span>Type: <strong className="text-[#5C6670]">{stage.stageType}</strong></span>
                              <span>•</span>
                              <span>{stage.isRequired ? 'Mandatory' : 'Optional'}</span>
                              {stage.canSkip && <span>• Can Skip as N/A</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {stage.active !== false ? (
                            <span className="px-2 py-0.5 bg-[#E7F3EC] text-[#1E7344] font-semibold rounded text-[10px]">
                              Active
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 bg-[#E3E5E0] text-[#5C6670] font-semibold rounded text-[10px]">
                              Deactivated
                            </span>
                          )}

                          <button
                            onClick={() => setWorkflowModalCollege(selectedCollege)}
                            className="text-xs text-[#1F3A56] hover:underline font-semibold"
                          >
                            Edit Stage →
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SUBTAB 2: INCENTIVE MILESTONE RULES */}
              {subTab === 'incentives' && (
                <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-[#E3E5E0]">
                    <div>
                      <h3 className="text-sm font-bold text-[#17202A]">
                        Incentive Eligibility Rules for {selectedCollege?.name}
                      </h3>
                      <p className="text-xs text-[#5C6670] mt-0.5">
                        Define milestone requirements and reward amounts for telecallers referring students to this college.
                      </p>
                    </div>

                    <button
                      onClick={() => setIncentiveModalCollege(selectedCollege)}
                      className="px-3 py-1.5 bg-[#FBF1E1] text-[#9A5B00] hover:bg-[#FBF1E1] border border-[#FBF1E1] rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Configure Milestone Rule
                    </button>
                  </div>

                  {collegeRules.length === 0 ? (
                    <div className="p-8 text-center text-[#5C6670] text-xs">
                      No active incentive rules configured for {selectedCollege?.name}. Click above to add one.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {collegeRules.map((rule) => (
                        <div
                          key={rule.id}
                          className="p-4 bg-[#F3F4F1] rounded-xl border border-[#E3E5E0] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-[#17202A] text-sm">{rule.ruleName}</span>
                              <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                rule.ruleType === 'STAGE_BASED'
                                  ? 'bg-[#E5EBF1] text-[#1F3A56] border border-[#E5EBF1]'
                                  : 'bg-[#E5EBF1] text-[#1F3A56] border border-[#E5EBF1]'
                              }`}>
                                {rule.ruleType === 'STAGE_BASED' ? 'Application-Stage Milestone' : 'Final-Admission Milestone'}
                              </span>
                            </div>
                            <div className="text-[#5C6670] text-xs">
                              Target Stage: <strong className="text-[#17202A]">{rule.targetStageName || rule.milestoneStageLabel}</strong>
                            </div>
                            {rule.applicableConditions && (
                              <div className="text-[11px] text-[#5C6670]">
                                Condition: {rule.applicableConditions}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-4 shrink-0">
                            <div className="text-right">
                              <div className="text-[10px] text-[#5C6670] font-bold uppercase">Reward Amount</div>
                              <div className="text-base font-black text-[#1E7344] font-mono">
                                ₹{rule.amount.toLocaleString('en-IN')}
                              </div>
                            </div>

                            <button
                              onClick={() => setIncentiveModalCollege(selectedCollege)}
                              className="px-3 py-1.5 bg-white border border-[#E3E5E0] hover:border-[#1F3A56] text-[#1F3A56] font-semibold rounded-lg text-xs cursor-pointer"
                            >
                              Edit Rule
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* SUBTAB 3: VERSION & AUDIT CHANGE HISTORY */}
              {subTab === 'history' && (
                <div className="bg-white p-5 rounded-xl border border-[#E3E5E0] shadow-xs space-y-4">
                  <div className="pb-3 border-b border-[#E3E5E0]">
                    <h3 className="text-sm font-bold text-[#17202A]">
                      Configuration Audit Trail — {selectedCollege?.name}
                    </h3>
                    <p className="text-xs text-[#5C6670] mt-0.5">
                      Chronological log of workflow version updates, stage reordering, and incentive rule adjustments.
                    </p>
                  </div>

                  {collegeHistory.length === 0 ? (
                    <div className="p-8 text-center text-[#5C6670] text-xs">
                      No configuration changes logged yet for this college.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E3E5E0] text-xs">
                      {collegeHistory.map((log) => (
                        <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-[#17202A]">{log.details}</div>
                            <div className="text-[11px] text-[#5C6670] mt-0.5">
                              Action: <span className="font-mono text-[#5C6670]">{log.action}</span> • Actor: <strong className="text-[#5C6670]">{log.actorName}</strong> ({log.actorRole})
                            </div>
                          </div>
                          <div className="text-[#5C6670] font-mono text-[11px] shrink-0">
                            {new Date(log.timestamp).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: true,
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: COLLEGE MASTER DATA */}
          {activeSection === 'colleges' && (
            <div className="bg-white p-6 rounded-xl border border-[#E3E5E0] shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#17202A]">Partner Colleges & Universities</h3>
                  <p className="text-xs text-[#5C6670]">Official catalog of institutions available for student applications.</p>
                </div>
                <span className="text-xs px-2.5 py-0.5 rounded bg-[#E5EBF1] text-[#13283A] font-bold">
                  {colleges.length} Active Partners
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {colleges.map((c) => (
                  <div key={c.id} className="p-3.5 rounded-lg border border-[#E3E5E0] hover:border-[#E5EBF1] transition-colors text-xs flex items-center justify-between">
                    <div>
                      <div className="font-bold text-[#17202A] text-sm flex items-center gap-2">
                        <span>{c.name}</span>
                        <span className="font-mono text-[10px] text-[#5C6670]">({c.code})</span>
                      </div>
                      <div className="text-[#5C6670] mt-0.5">{c.location} • {c.type}</div>
                      <div className="text-[#5C6670] mt-1 flex flex-wrap gap-1">
                        {c.popularCourses.map((crs) => (
                          <span key={crs} className="bg-[#EEF0F2] px-1.5 py-0.2 rounded font-mono text-[10px]">
                            {crs}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-[#5C6670] font-semibold block">{c.intakeSeats} Seats</span>
                      <button
                        onClick={() => {
                          setSelectedCollegeId(c.id);
                          setActiveSection('college_incentive');
                        }}
                        className="text-xs text-[#1F3A56] hover:underline font-semibold mt-1 block"
                      >
                        Configure Rules →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SECTION 3: BRANCH CONFIGURATION (Super Admin Only) */}
          {activeSection === 'branches' && isSuperAdmin && (
            <BranchManagementSection />
          )}

          {/* SECTION 4: AUTH & SECURITY POLICIES */}
          {activeSection === 'auth' && (
            <div className="bg-white p-6 rounded-xl border border-[#E3E5E0] shadow-xs space-y-4">
              <div className="border-b border-[#E3E5E0] pb-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-[#17202A]">Authentication & Access Policies</h3>
                  <span className="px-2 py-0.2 text-[10px] font-bold bg-[#FBF1E1] text-[#9A5B00] rounded">
                    Enterprise Enforced
                  </span>
                </div>
                <p className="text-xs text-[#5C6670] mt-1">
                  Access policies, session timeouts, and two-person verification gates.
                </p>
              </div>

              <div className="space-y-3 text-xs text-[#5C6670]">
                <div className="p-3 bg-[#F3F4F1] rounded-lg border border-[#E3E5E0]">
                  <div className="font-semibold text-[#17202A] mb-1">Two-Factor Authentication (2FA) Policy</div>
                  <p className="text-[#5C6670] leading-relaxed">
                    Mandatory TOTP / SMS 2FA for Super Admin and Branch Admins during sensitive operations. Configurable per branch.
                  </p>
                </div>

                <div className="p-3 bg-[#F3F4F1] rounded-lg border border-[#E3E5E0]">
                  <div className="font-semibold text-[#17202A] mb-1">Session Inactivity Timeout</div>
                  <p className="text-[#5C6670] leading-relaxed">
                    Automatic logout after 30 minutes of idle time. Demonstrated via the Session Expired screen.
                  </p>
                </div>

                <div className="p-3 bg-[#F3F4F1] rounded-lg border border-[#E3E5E0]">
                  <div className="font-semibold text-[#17202A] mb-1">Self-Review Prevention (Rule 15)</div>
                  <p className="text-[#5C6670] leading-relaxed">
                    A submitter cannot approve their own application creation, stage update, or cancellation request.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 5: FASTAPI BLUEPRINTS */}
          {activeSection === 'backend' && (
            <div className="bg-white p-6 rounded-xl border border-[#E3E5E0] shadow-xs space-y-4">
              <div className="border-b border-[#E3E5E0] pb-3">
                <h3 className="text-sm font-bold text-[#17202A]">FastAPI & PostgreSQL Backend Architecture</h3>
                <p className="text-xs text-[#5C6670]">
                  Clean interface specifications for connecting the future Python FastAPI backend.
                </p>
              </div>

              <div className="space-y-3 text-xs text-[#5C6670] leading-relaxed">
                <div className="p-3 bg-[#E5EBF1] border border-[#E5EBF1] rounded-lg">
                  <div className="font-bold text-[#13283A] mb-1">Database Schema Mapping:</div>
                  <ul className="list-disc pl-4 space-y-1 text-[#13283A]">
                    <li><code>branches</code>: id, name, city, state, code, target_enrollments</li>
                    <li><code>users</code>: id, phone, hashed_password, role, branch_id, team_id, active</li>
                    <li><code>applications</code>: id, student_id, branch_id, college_id, stage, lifecycle_status, review_status</li>
                    <li><code>workflows</code>: id, college_id, version_number, stages (JSONB), is_active</li>
                    <li><code>incentive_rules</code>: id, college_id, target_stage_id, amount, is_active</li>
                    <li><code>change_requests</code>: id, application_id, old_values (JSONB), new_values (JSONB), status</li>
                    <li><code>audit_logs</code>: id, timestamp (TIMESTAMPTZ), actor_id, action, entity_id, diffs (JSONB)</li>
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modals for Editing Workflow & Incentive Rules */}
      {workflowModalCollege && (
        <WorkflowBuilderModal
          college={workflowModalCollege}
          isOpen={Boolean(workflowModalCollege)}
          onClose={() => setWorkflowModalCollege(null)}
        />
      )}

      {incentiveModalCollege && (
        <IncentiveSettingsModal
          college={incentiveModalCollege}
          isOpen={Boolean(incentiveModalCollege)}
          onClose={() => setIncentiveModalCollege(null)}
        />
      )}

      {collegeFormOpen && (
        <CollegeFormModal
          college={editingCollege}
          isOpen={collegeFormOpen}
          onClose={() => {
            setCollegeFormOpen(false);
            setEditingCollege(null);
          }}
        />
      )}

      {/* Policy Configuration Edit Modal (Part 5.1) */}
      {editingPolicy && (
        <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-xl max-w-lg w-full p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="border-b border-[#E3E5E0] pb-3">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#E5EBF1] text-[#1F3A56]">
                  {editingPolicy.submissionType}
                </span>
                <span className="text-xs text-[#5C6670] font-mono">{editingPolicy.id}</span>
              </div>
              <h3 className="text-base font-bold text-[#17202A] mt-1">
                Configure Approval Policy
              </h3>
              <p className="text-xs text-[#5C6670]">
                Update reviewer role assignment and escalation paths for this submission type.
              </p>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-[#5C6670] block mb-1">Policy Display Name</label>
                <input
                  type="text"
                  value={editingPolicy.name}
                  onChange={(e) => setEditingPolicy({ ...editingPolicy, name: e.target.value })}
                  className="w-full p-2 border border-[#E3E5E0] rounded-lg focus:outline-none focus:border-[#1F3A56] font-semibold"
                />
              </div>

              <div>
                <label className="font-bold text-[#5C6670] block mb-1">Designated Reviewer Role</label>
                <select
                  value={editingPolicy.reviewerRole}
                  onChange={(e) => setEditingPolicy({ ...editingPolicy, reviewerRole: e.target.value as ReviewerRole })}
                  className="w-full p-2 border border-[#E3E5E0] rounded-lg focus:outline-none focus:border-[#1F3A56] font-semibold bg-white"
                >
                  <option value="TEAM_LEADER">Team Leader (TL)</option>
                  <option value="MANAGER">Admissions Manager</option>
                  <option value="BRANCH_ADMIN">Branch Administrator</option>
                  <option value="SUPER_ADMIN">Super Administrator (Raja)</option>
                </select>
                <span className="text-[10px] text-[#5C6670] mt-1 block">
                  Eligible users holding this role or higher in the submitter's scope will receive this review task.
                </span>
              </div>

              <div>
                <label className="font-bold text-[#5C6670] block mb-1">Escalation Reviewer Role (Optional)</label>
                <select
                  value={editingPolicy.escalationRole || ''}
                  onChange={(e) => setEditingPolicy({ ...editingPolicy, escalationRole: (e.target.value as ReviewerRole) || undefined })}
                  className="w-full p-2 border border-[#E3E5E0] rounded-lg focus:outline-none focus:border-[#1F3A56] font-semibold bg-white"
                >
                  <option value="">None (Standard Routing)</option>
                  <option value="MANAGER">Manager</option>
                  <option value="BRANCH_ADMIN">Branch Admin</option>
                  <option value="SUPER_ADMIN">Super Admin (Founder)</option>
                </select>
              </div>

              <div className="pt-2 border-t border-[#E3E5E0] space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingPolicy.mandatory}
                    onChange={(e) => setEditingPolicy({ ...editingPolicy, mandatory: e.target.checked })}
                    className="rounded text-[#1F3A56] focus:ring-[#1F3A56] w-4 h-4"
                  />
                  <span className="font-bold text-[#17202A]">Mandatory Independent Approval Required</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingPolicy.active}
                    onChange={(e) => setEditingPolicy({ ...editingPolicy, active: e.target.checked })}
                    className="rounded text-[#1F3A56] focus:ring-[#1F3A56] w-4 h-4"
                  />
                  <span className="font-bold text-[#17202A]">Policy Active & Enforced</span>
                </label>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E3E5E0] flex items-center justify-end gap-2 text-xs">
              <button
                onClick={() => setEditingPolicy(null)}
                className="px-3.5 py-2 border border-[#E3E5E0] hover:bg-[#F3F4F1] text-[#5C6670] font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled title="Approval policy changes are unavailable until server support is added"
                className="px-4 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white font-bold rounded-lg transition-colors shadow-xs cursor-pointer"
              >
                Save Policy Configuration
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
