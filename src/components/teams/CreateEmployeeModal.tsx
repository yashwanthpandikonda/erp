import React, { useState, useEffect } from 'react';
import {
  UserPlus,
  KeyRound,
  Copy,
  Check,
  AlertTriangle,
  X,
  Shield,
  Building,
  Users,
  Briefcase,
  Phone,
  Mail,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { apiClient } from '../../services/apiClient';
import { BranchId, Role } from '../../types/auth';

interface CreateEmployeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEmployeeCreated?: () => void;
}

const BRANCHES: { id: BranchId; name: string }[] = [
  { id: 'HYD', name: 'Hyderabad Branch (HQ)' },
  { id: 'BZA', name: 'Vijayawada Branch' },
  { id: 'KKD', name: 'Kakinada Branch' },
  { id: 'TPT', name: 'Tirupati Branch' },
];

const ROLE_PREFIXES: Record<string, string> = {
  BRANCH_ADMIN: 'BA',
  MANAGER: 'MGR',
  ASSISTANT_MANAGER: 'AM',
  TEAM_LEADER: 'TL',
  CALLER: 'CLR',
  CAMPUS_COORDINATOR: 'CC',
};

const DEFAULT_DESIGNATIONS: Record<string, string> = {
  CALLER: 'Admissions Telecaller',
  TEAM_LEADER: 'Team Leader - Admissions',
  ASSISTANT_MANAGER: 'Assistant Manager - Admissions',
  MANAGER: 'Admissions Manager',
  BRANCH_ADMIN: 'Branch Administrator',
  CAMPUS_COORDINATOR: 'Campus Coordinator',
};

export const CreateEmployeeModal: React.FC<CreateEmployeeModalProps> = ({
  isOpen,
  onClose,
  onEmployeeCreated,
}) => {
  const { user, isSuperAdmin, isBranchAdmin } = useAuth();
  const { teams, branches } = useApp();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role>('CALLER');
  const [branchId, setBranchId] = useState<BranchId>(isBranchAdmin ? user.branchId : 'HYD');
  const [teamId, setTeamId] = useState<string>('');
  const [designation, setDesignation] = useState(DEFAULT_DESIGNATIONS['CALLER']);
  const [nameError, setNameError] = useState<string | null>(null);

  // Initial Admission Targets (Feature 6)
  const [dailyTarget, setDailyTarget] = useState<number | ''>('');
  const [weeklyTarget, setWeeklyTarget] = useState<number | ''>('');
  const [monthlyTarget, setMonthlyTarget] = useState<number | ''>('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Success Temporary Password Dialog State
  const [createdEmployee, setCreatedEmployee] = useState<any | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Update default designation when role changes
  useEffect(() => {
    setDesignation(DEFAULT_DESIGNATIONS[role] || 'Employee');
  }, [role]);

  // Lock branch for Branch Admins
  useEffect(() => {
    if (isBranchAdmin) {
      setBranchId(user.branchId);
    }
  }, [isBranchAdmin, user.branchId]);

  if (!isOpen) return null;

  // Permitted roles based on creator permissions
  // Super Admin: BRANCH_ADMIN, MANAGER, ASSISTANT_MANAGER, TEAM_LEADER, CALLER, CAMPUS_COORDINATOR
  // Branch Admin: MANAGER, ASSISTANT_MANAGER, TEAM_LEADER, CALLER
  const allowedRoles: { role: Role; label: string }[] = isSuperAdmin
    ? [
        { role: 'BRANCH_ADMIN', label: 'Branch Administrator' },
        { role: 'MANAGER', label: 'Admissions Manager' },
        { role: 'ASSISTANT_MANAGER', label: 'Assistant Manager' },
        { role: 'TEAM_LEADER', label: 'Team Leader' },
        { role: 'CALLER', label: 'Admissions Telecaller' },
        { role: 'CAMPUS_COORDINATOR', label: 'Campus Coordinator' },
      ]
    : [
        { role: 'MANAGER', label: 'Admissions Manager' },
        { role: 'ASSISTANT_MANAGER', label: 'Assistant Manager' },
        { role: 'TEAM_LEADER', label: 'Team Leader' },
        { role: 'CALLER', label: 'Admissions Telecaller' },
      ];

  // Teams in the selected branch
  const branchTeams = teams.filter((t) => t.branchId === branchId && t.active);

  const validateNameInput = (val: string) => {
    // Only Unicode letters and spaces allowed
    if (!val) {
      setNameError(null);
      return;
    }
    const isLettersAndSpaces = /^[\p{L}\s]+$/u.test(val);
    if (!isLettersAndSpaces) {
      setNameError('Full name must contain only alphabetic characters and spaces.');
    } else {
      setNameError(null);
    }
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setName(val);
    validateNameInput(val);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    const cleanPhone = phone.replace(/\D/g, '');

    if (!cleanName) {
      setError('Please enter the employee full name.');
      return;
    }
    if (!/^[\p{L}\s]+$/u.test(cleanName)) {
      setError('Full name must contain only alphabetic characters and spaces (no numbers or symbols).');
      return;
    }
    if (cleanPhone.length !== 10 || !['6', '7', '8', '9'].includes(cleanPhone[0])) {
      setError('Mobile number must be a valid 10-digit Indian number starting with 6, 7, 8, or 9.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.createEmployee({
        name: cleanName,
        phone: cleanPhone,
        role: role,
        branch_id: branchId,
        team_id: teamId || undefined,
        designation: designation.trim() || undefined,
        generate_temporary_password: true,
        daily_admission_target: dailyTarget !== '' ? Number(dailyTarget) : undefined,
        weekly_admission_target: weeklyTarget !== '' ? Number(weeklyTarget) : undefined,
        monthly_admission_target: monthlyTarget !== '' ? Number(monthlyTarget) : undefined,
      });

      setCreatedEmployee(res.user);
      setTemporaryPassword(res.temporary_password || null);
      if (onEmployeeCreated) {
        onEmployeeCreated();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create employee account. Please check the inputs.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPassword = () => {
    if (temporaryPassword) {
      navigator.clipboard.writeText(temporaryPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleFinish = () => {
    setCreatedEmployee(null);
    setTemporaryPassword(null);
    setName('');
    setPhone('');
    setTeamId('');
    setNameError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#13283A]/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#E3E5E0] space-y-4 animate-in fade-in-50 max-h-[90vh] overflow-y-auto">
        {/* If temporary password generated -> Show Dedicated Dialog */}
        {createdEmployee ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#E7F3EC] text-[#1E7344] flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#17202A]">
                    Employee Account Created
                  </h2>
                  <p className="text-xs text-[#5C6670]">
                    Single-Display Temporary Password
                  </p>
                </div>
              </div>
              <button onClick={handleFinish} className="text-[#5C6670] hover:text-[#5C6670]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Created Employee Details */}
            <div className="p-3.5 bg-[#F3F4F1] rounded-xl border border-[#E3E5E0] text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#5C6670]">Employee Name:</span>
                <span className="font-bold text-[#17202A]">{createdEmployee.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6670]">Employee ID:</span>
                <span className="font-mono font-semibold text-[#17202A]">{createdEmployee.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6670]">Role:</span>
                <span className="font-semibold text-[#1F3A56]">{createdEmployee.role}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6670]">Branch:</span>
                <span className="text-[#5C6670]">{createdEmployee.branchName || createdEmployee.branchId}</span>
              </div>
            </div>

            {temporaryPassword ? <>
            <div className="p-4 bg-[#E7F3EC] border border-[#1E7344] rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1E7344] uppercase tracking-wide">
                  Temporary Password:
                </span>
                <span className="text-[10px] font-semibold text-[#1E7344] bg-[#E7F3EC] px-2 py-0.5 rounded-full">
                  Display Once Only
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 font-mono text-base font-bold text-[#17202A] bg-white p-2.5 rounded-lg border border-[#1E7344] text-center tracking-wider select-all">
                  {temporaryPassword}
                </div>
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className="px-3.5 py-2.5 bg-[#1E7344] hover:bg-[#1E7344] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-[#1E7344]" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Critical Security Warning */}
            <div className="p-3 bg-[#FBF1E1] border border-[#FBF1E1] rounded-xl text-xs text-[#9A5B00] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#9A5B00] shrink-0 mt-0.5" />
              <div className="text-[11px] leading-relaxed">
                <strong>Important:</strong> This temporary password is displayed <strong>only once</strong> and cannot be recovered later.
                Copy and securely deliver it to the employee. They will be required to create a new permanent password on their first login before accessing normal application screens.
              </div>
            </div> </> : <p role="status">Employee created. No temporary password was returned. Use the administrator password reset action if the employee needs credentials.</p>}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleFinish}
                className="px-5 py-2 bg-[#13283A] hover:bg-[#13283A] text-white rounded-lg text-xs font-bold transition-colors"
              >
                Done & View Roster
              </button>
            </div>
          </div>
        ) : (
          /* Employee Creation Form */
          <div>
            <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#17202A]">
                    Create Employee Account
                  </h2>
                  <p className="text-xs text-[#5C6670]">
                    Onboard staff with secure temporary credentials
                  </p>
                </div>
              </div>
              <button onClick={onClose} className="text-[#5C6670] hover:text-[#5C6670]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="mt-3 p-3 bg-[#FBEBEA] border border-[#FBEBEA] rounded-lg text-xs text-[#A8271F] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[#A8271F] shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-xs">
              {/* Full Name */}
              <div>
                <label className="block font-semibold text-[#5C6670] mb-1">
                  Full Name <span className="text-[#A8271F]">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[#5C6670]">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={name}
                    onChange={handleNameChange}
                    placeholder="e.g. Ramesh Chandra (alphabets only)"
                    className={`w-full pl-8 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                      nameError 
                        ? 'border-[#A8271F] focus:ring-[#A8271F] focus:border-[#A8271F]' 
                        : 'border-[#E3E5E0] focus:ring-[#1F3A56]/20 focus:border-[#1F3A56]'
                    }`}
                    required
                  />
                </div>
                {nameError ? (
                  <p className="text-[11px] text-[#A8271F] mt-1 font-medium">{nameError}</p>
                ) : (
                  <p className="text-[10px] text-[#5C6670] mt-0.5">
                    Only alphabetic characters and spaces permitted.
                  </p>
                )}
              </div>

              {/* Role & Mobile Number in 2 cols */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#5C6670] mb-1">
                    Role <span className="text-[#A8271F]">*</span>
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as Role)}
                    className="w-full p-2 border border-[#E3E5E0] rounded-lg bg-white"
                  >
                    {allowedRoles.map((r) => (
                      <option key={r.role} value={r.role}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#5C6670] mb-1">
                    Mobile Number <span className="text-[#A8271F]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[#5C6670]">
                      <Phone className="w-4 h-4" />
                    </div>
                    <input
                      type="tel"
                      maxLength={10}
                      value={phone}
                      onChange={(e) => {
                        let val = e.target.value.replace(/\D/g, '');
                        if (val.length > 0 && !['6', '7', '8', '9'].includes(val[0])) return;
                        setPhone(val.slice(0, 10));
                      }}
                      placeholder="98490 12345"
                      className="w-full pl-8 pr-3 py-2 border border-[#E3E5E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F3A56]/20 focus:border-[#1F3A56] font-mono"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Branch Assignment & Team Assignment */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#5C6670] mb-1">
                    Branch Assignment <span className="text-[#A8271F]">*</span>
                  </label>
                  <select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value as BranchId)}
                    disabled={isBranchAdmin}
                    className="w-full p-2 border border-[#E3E5E0] rounded-lg bg-white disabled:bg-[#EEF0F2] disabled:text-[#5C6670]"
                  >
                    {(branches && branches.length > 0 ? branches : BRANCHES).map((b: any) => (
                      <option key={b.id || b.code} value={b.code || b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#5C6670] mb-1">
                    Team Assignment (Optional)
                  </label>
                  <select
                    value={teamId}
                    onChange={(e) => setTeamId(e.target.value)}
                    className="w-full p-2 border border-[#E3E5E0] rounded-lg bg-white"
                  >
                    <option value="">-- Unassigned --</option>
                    {branchTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Designation & Generated ID Note */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#5C6670] mb-1">
                    Designation Title
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[#5C6670]">
                      <Briefcase className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 border border-[#E3E5E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F3A56]/20 focus:border-[#1F3A56]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#5C6670] mb-1">
                    Employee ID
                  </label>
                  <div className="py-2 px-3 bg-[#EEF0F2] border border-[#E3E5E0] rounded-lg text-[#5C6670] font-mono font-medium text-xs">
                    Auto-generated on save
                  </div>
                  <p className="text-[10px] text-[#5C6670] mt-0.5">
                    Format: USR-{ROLE_PREFIXES[role] || 'EMP'}-0001
                  </p>
                </div>
              </div>

              {/* Initial Admission Targets Configuration (Feature 6) */}
              <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1E293B]">
                    Initial Admission Targets (Optional)
                  </span>
                  <span className="text-[10px] text-[#64748B]">
                    Can be adjusted later via Edit Target
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-[#475569] mb-0.5">
                      Daily Target
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={dailyTarget}
                      onChange={(e) => setDailyTarget(e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value) || 0))}
                      placeholder="e.g. 2"
                      className="w-full px-2.5 py-1.5 text-xs text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#475569] mb-0.5">
                      Weekly Target
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={weeklyTarget}
                      onChange={(e) => setWeeklyTarget(e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value) || 0))}
                      placeholder="e.g. 10"
                      className="w-full px-2.5 py-1.5 text-xs text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#475569] mb-0.5">
                      Monthly Target
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={monthlyTarget}
                      onChange={(e) => setMonthlyTarget(e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value) || 0))}
                      placeholder="e.g. 40"
                      className="w-full px-2.5 py-1.5 text-xs text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg text-center font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* Password Generation Notice */}
              <div className="p-3 bg-[#F3F4F1] rounded-xl border border-[#E3E5E0] text-[#5C6670] text-[11px] space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-[#17202A]">
                  <Shield className="w-3.5 h-3.5 text-[#1F3A56]" />
                  <span>Cryptographic Temporary Password Policy</span>
                </div>
                <p>
                  A cryptographically secure random temporary password will be generated automatically on the server.
                  The employee will be required to change it on their first login.
                </p>
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E3E5E0]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-[#5C6670] hover:bg-[#EEF0F2] rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-[#1F3A56] hover:bg-[#13283A] disabled:opacity-50 text-white rounded-lg font-bold transition-colors shadow-xs"
                >
                  {loading ? 'Creating...' : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

