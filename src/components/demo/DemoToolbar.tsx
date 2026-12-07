import React from 'react';
import { UserCheck, Sparkles, Building2, ChevronDown, PlusCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { DEMO_USERS } from '../../data/users';
import { BRANCHES } from '../../data/branches';
import { BranchId } from '../../types/auth';

interface DemoToolbarProps {
  onOpenJourneys: () => void;
  onOpenQuickAdd: () => void;
}

export const DemoToolbar: React.FC<DemoToolbarProps> = ({
  onOpenJourneys,
  onOpenQuickAdd,
}) => {
  const { user, switchUser, activeBranchFilter, setActiveBranchFilter, isSuperAdmin } = useAuth();

  return (
    <div className="bg-[#13283A] text-[#E3E5E0] border-b border-white/10 text-xs px-4 py-2 flex flex-wrap items-center justify-between gap-3 shadow-inner no-print">
      {/* Left: Persona indicator & Prototype tag */}
      <div className="flex items-center gap-3">
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#9A5B00] text-[#9A5B00] border border-[#9A5B00]">
          PROTOTYPE SIMULATOR
        </span>

        <div className="flex items-center gap-2">
          <span className="text-[#5C6670]">Active Persona:</span>
          <div className="relative inline-block">
            <select
              value={user.id}
              onChange={(e) => switchUser?.(e.target.value)}
              className="appearance-none bg-[#13283A] hover:bg-[#F3F4F1] text-white font-medium text-xs rounded-md pl-2.5 pr-8 py-1 border border-[#1F3A56] focus:outline-hidden focus:border-[#1F3A56] cursor-pointer transition-colors"
            >
              {DEMO_USERS.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} — {u.role.replace('_', ' ')} ({u.branchId})
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#5C6670] absolute right-2 top-2 pointer-events-none" />
          </div>
        </div>

        {/* Branch Filter (for Super Admin) */}
        {isSuperAdmin && (
          <div className="hidden md:flex items-center gap-1.5 pl-2 border-l border-white/10">
            <Building2 className="w-3.5 h-3.5 text-[#5C6670]" />
            <span className="text-[#5C6670]">Branch Scope:</span>
            <select
              value={activeBranchFilter}
              onChange={(e) => setActiveBranchFilter(e.target.value as BranchId | 'ALL')}
              className="bg-[#13283A] text-[#E3E5E0] text-xs rounded px-2 py-1 border border-[#1F3A56] focus:outline-hidden cursor-pointer"
            >
              <option value="ALL">All 4 Branches (Company-Wide)</option>
              {BRANCHES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Right: Quick actions */}
      <div className="flex items-center gap-2">
        <button
          onClick={onOpenJourneys}
          className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1F3A56]/90 hover:bg-[#1F3A56] text-white font-medium rounded-md shadow-xs transition-colors cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#9A5B00]" />
          <span>Test Journeys A–H</span>
        </button>

        <button
          onClick={onOpenQuickAdd}
          className="inline-flex items-center gap-1 px-3 py-1 bg-[#1E7344] hover:bg-[#1E7344] text-white font-medium rounded-md shadow-xs transition-colors cursor-pointer"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>Quick Add Application</span>
        </button>
      </div>
    </div>
  );
};
