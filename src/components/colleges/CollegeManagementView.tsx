import React, { useState, useMemo } from 'react';
import { 
  Building2, GitFork, Award, Plus, Search, 
  Filter, CheckCircle2, AlertCircle, Edit2, 
  ExternalLink, ArrowUpRight, ToggleLeft, ToggleRight, 
  Clock, ShieldCheck, Layers, Eye
} from 'lucide-react';
import { College } from '../../data/colleges';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { WorkflowBuilderModal } from './WorkflowBuilderModal';
import { IncentiveSettingsModal } from './IncentiveSettingsModal';
import { CollegeFormModal } from './CollegeFormModal';

interface CollegeManagementViewProps {
  onSelectApplication?: (id: string) => void;
}

export const CollegeManagementView: React.FC<CollegeManagementViewProps> = () => {
  const { 
    colleges, 
    workflows, 
    branchIncentiveRates, 
    applications, 
    toggleCollegeActive, 
    getCollegeWorkflow 
  } = useApp();
  const { user, isSuperAdmin, isBranchAdmin } = useAuth();

  // Search & Filters
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [filterType, setFilterType] = useState<string>('ALL');

  // Modals state
  const [workflowModalCollege, setWorkflowModalCollege] = useState<College | null>(null);
  const [incentiveModalCollege, setIncentiveModalCollege] = useState<College | null>(null);
  const [collegeFormOpen, setCollegeFormOpen] = useState(false);
  const [editingCollege, setEditingCollege] = useState<College | null>(null);

  // Filtered colleges
  const filteredColleges = useMemo(() => {
    return colleges.filter((col) => {
      if (filterStatus === 'ACTIVE' && !col.active) return false;
      if (filterStatus === 'INACTIVE' && col.active) return false;
      if (filterType !== 'ALL' && col.type !== filterType) return false;

      if (search.trim()) {
        const q = search.toLowerCase().trim();
        return (
          col.name.toLowerCase().includes(q) ||
          col.code.toLowerCase().includes(q) ||
          col.location.toLowerCase().includes(q) ||
          col.state.toLowerCase().includes(q) ||
          col.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [colleges, filterStatus, filterType, search]);

  // Aggregate Metrics
  const totalColleges = colleges.length;
  const activeColleges = colleges.filter((c) => c.active).length;
  const totalWorkflows = workflows.length;
  const totalBranchIncentiveRates = branchIncentiveRates.filter((r) => r.active).length;

  return (
    <div className="space-y-6">
      {/* 1. Page Header & Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-black text-[#17202A] tracking-tight">
              College & Workflow Management
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E5EBF1] text-[#1F3A56] border border-[#E5EBF1]">
              Admin Configurable
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#5C6670] mt-0.5">
            Manage partner universities, build customizable multi-stage admission workflows, and configure milestone incentive rules without code modifications.
          </p>
        </div>

        {/* Add College Button (Super Admin or authorized Branch Admin) */}
        {(isSuperAdmin || isBranchAdmin) && (
          <button
            onClick={() => {
              setEditingCollege(null);
              setCollegeFormOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-xl text-xs sm:text-sm font-semibold shadow-md transition-all self-start sm:self-auto cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Partner College
          </button>
        )}
      </div>

      {/* 2. Top Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white rounded-2xl border border-[#E3E5E0] shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#5C6670] uppercase tracking-wide">
              Partner Colleges
            </span>
            <div className="w-8 h-8 rounded-lg bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#17202A]">{totalColleges}</span>
            <span className="text-xs font-semibold text-[#1E7344]">
              {activeColleges} Active
            </span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-[#E3E5E0] shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#5C6670] uppercase tracking-wide">
              Active Workflows
            </span>
            <div className="w-8 h-8 rounded-lg bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center">
              <GitFork className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#17202A]">{totalWorkflows}</span>
            <span className="text-xs text-[#5C6670]">versions stored</span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-[#E3E5E0] shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#5C6670] uppercase tracking-wide">
              Incentive Milestones
            </span>
            <div className="w-8 h-8 rounded-lg bg-[#FBF1E1] text-[#9A5B00] flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#17202A]">{totalBranchIncentiveRates}</span>
            <span className="text-xs text-[#9A5B00] font-semibold">Active Rules</span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-[#E3E5E0] shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#5C6670] uppercase tracking-wide">
              Active Referrals
            </span>
            <div className="w-8 h-8 rounded-lg bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#17202A]">{applications.length}</span>
            <span className="text-xs text-[#1F3A56] font-semibold">Tracked on pathways</span>
          </div>
        </div>
      </div>

      {/* 3. Search and Filters Bar */}
      <div className="p-4 bg-white rounded-2xl border border-[#E3E5E0] shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#5C6670] absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by college name, code, or location..."
            className="w-full pl-9 pr-4 py-2 text-xs bg-[#F3F4F1] border border-[#E3E5E0] rounded-xl focus:outline-hidden focus:border-[#1F3A56] text-[#17202A]"
          />
        </div>

        {/* Filter Dropdowns */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="text-xs border border-[#E3E5E0] rounded-xl px-3 py-2 bg-[#F3F4F1] text-[#5C6670] focus:outline-hidden focus:border-[#1F3A56]"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Inactive Only</option>
            </select>
          </div>

          <div>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="text-xs border border-[#E3E5E0] rounded-xl px-3 py-2 bg-[#F3F4F1] text-[#5C6670] focus:outline-hidden focus:border-[#1F3A56]"
            >
              <option value="ALL">All Institution Types</option>
              <option value="Private University">Private University</option>
              <option value="Deemed University">Deemed University</option>
              <option value="Autonomous Engineering">Autonomous Engineering</option>
            </select>
          </div>
        </div>
      </div>

      {/* 4. College Directory Table */}
      <div className="bg-white rounded-2xl border border-[#E3E5E0] shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#1F3A56] text-white uppercase text-[11px] font-bold tracking-wider select-none">
              <tr>
                <th className="py-3.5 px-4">College Name & Code</th>
                <th className="py-3.5 px-4">Admission Workflow</th>
                <th className="py-3.5 px-4">Incentive Rules</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4">Last Updated</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E5E0] text-[#5C6670]">
              {filteredColleges.map((college) => {
                const wf = getCollegeWorkflow(college.id);
                const activeStages = wf.stages.filter((s) => s.active);
                const collegeRules = branchIncentiveRates.filter((r) => r.collegeId === college.id && r.active);

                return (
                  <tr key={college.id} className="hover:bg-[#F3F4F1]/80 transition-colors">
                    {/* College Info */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#E5EBF1] text-[#1F3A56] font-black text-xs flex items-center justify-center shrink-0 border border-[#E5EBF1]/80">
                          {college.code ? college.code.slice(0, 3) : 'COL'}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#17202A] text-sm">
                              {college.name}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.2 bg-[#EEF0F2] text-[#5C6670] rounded font-mono">
                              {college.id}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#5C6670] mt-0.5">
                            {college.location}, {college.state} • <span className="font-medium text-[#5C6670]">{college.type}</span>
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Workflow Info & Stages Badge */}
                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#E5EBF1] text-[#13283A] border border-[#E5EBF1]">
                            {wf.id}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#E5EBF1] text-[#1F3A56] border border-[#E5EBF1]">
                            {activeStages.length} Stages
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5C6670] truncate max-w-[200px]" title={wf.title}>
                          {wf.title}
                        </p>
                      </div>
                    </td>

                    {/* Incentive Rules */}
                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FBF1E1] text-[#9A5B00] border border-[#FBF1E1]">
                            {collegeRules.length} Active Rules
                          </span>
                        </div>
                        {collegeRules.length > 0 ? (
                          <div className="text-[11px] text-[#5C6670] truncate max-w-[220px]">
                            {collegeRules.map((r) => `₹${r.amount.toLocaleString('en-IN')}`).join(' + ')}
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#5C6670] italic">No rules active</span>
                        )}
                      </div>
                    </td>

                    {/* Status Toggle Switch */}
                    <td className="py-3.5 px-4 text-center">
                      <button
                        disabled={!isSuperAdmin}
                        onClick={async () => {
                          const result = await toggleCollegeActive(college.id, user ?? undefined);
                          if (!result.success) window.alert(result.error || 'Could not update college status.');
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                          college.active
                            ? 'bg-[#E7F3EC] text-[#1E7344] border border-[#E7F3EC] hover:bg-[#E7F3EC]'
                            : 'bg-[#EEF0F2] text-[#5C6670] border border-[#E3E5E0] hover:bg-[#E3E5E0]'
                        }`}
                        title="Change college activation"
                      >
                        <span className={`w-2 h-2 rounded-full ${college.active ? 'bg-[#1E7344]' : 'bg-[#F3F4F1]'}`} />
                        {college.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>

                    {/* Last Updated By / When */}
                    <td className="py-3.5 px-4">
                      <div className="text-[11px] text-[#5C6670] space-y-0.5">
                        <div className="font-semibold text-[#17202A]">
                          {college.updatedBy || 'Super Admin'}
                        </div>
                        <div className="text-[#5C6670] flex items-center gap-1 text-[10px]">
                          <Clock className="w-3 h-3" />
                          {college.updatedAt
                            ? new Date(college.updatedAt).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            : 'Recent'}
                        </div>
                      </div>
                    </td>

                    {/* Action Buttons */}
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Workflow Builder Trigger */}
                        <button
                          onClick={() => setWorkflowModalCollege(college)}
                          className="px-2.5 py-1.5 bg-[#E5EBF1] hover:bg-[#E5EBF1] text-[#1F3A56] border border-[#E5EBF1] rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Open Dynamic Admission Workflow Builder"
                        >
                          <GitFork className="w-3.5 h-3.5" /> Workflow
                        </button>

                        {/* Incentive Rules Trigger */}
                        <button
                          onClick={() => setIncentiveModalCollege(college)}
                          className="px-2.5 py-1.5 bg-[#FBF1E1] hover:bg-[#FBF1E1] text-[#9A5B00] border border-[#FBF1E1] rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Configure Caller Incentive Milestone Rules"
                        >
                          <Award className="w-3.5 h-3.5" /> Incentives
                        </button>

                        {/* Edit College Info Trigger */}
                        <button
                          onClick={() => {
                            setEditingCollege(college);
                            setCollegeFormOpen(true);
                          }}
                          className="p-1.5 text-[#5C6670] hover:text-[#17202A] hover:bg-[#EEF0F2] rounded-lg transition-colors cursor-pointer"
                          title="Edit College Profile"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Modals */}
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
    </div>
  );
};
