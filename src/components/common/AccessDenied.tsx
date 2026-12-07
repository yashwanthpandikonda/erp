import React from 'react';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface AccessDeniedProps {
  requiredPermission?: string;
  attemptedResource?: string;
  targetBranch?: string;
  onBack?: () => void;
}

export const AccessDenied: React.FC<AccessDeniedProps> = ({
  requiredPermission = 'Branch Authorization',
  attemptedResource = 'Detailed student records in another branch',
  targetBranch,
  onBack,
}) => {
  const { user } = useAuth();

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-xl shadow-sm border border-[#E3E5E0] p-8 text-center">
        <div className="w-14 h-14 mx-auto mb-5 rounded-full bg-[#FBEBEA] border border-[#FBEBEA] flex items-center justify-center text-[#A8271F]">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <span className="inline-block px-2.5 py-0.5 rounded text-xs font-semibold bg-[#FBEBEA] text-[#A8271F] mb-2">
          Access Policy Restriction
        </span>

        <h2 className="text-xl font-bold text-[#17202A] mb-2">Access Denied</h2>

        <p className="text-sm text-[#5C6670] mb-6 leading-relaxed">
          Your active role (<strong className="text-[#17202A]">{user.role}</strong>) scoped to{' '}
          <strong className="text-[#17202A]">{user.branchName}</strong> does not have authorization to inspect{' '}
          <span className="text-[#A8271F] font-medium">{attemptedResource}</span>
          {targetBranch ? ` in ${targetBranch}` : ''}.
        </p>

        <div className="bg-[#F3F4F1] border border-[#E3E5E0] rounded-lg p-3 text-left text-xs text-[#5C6670] mb-6 space-y-1">
          <div className="font-semibold text-[#5C6670] mb-1">Enforced Enterprise Rule:</div>
          <div>• Cross-branch data isolation is strictly active.</div>
          <div>• Only authorized Super Admins or Branch Admins of that branch may view these records.</div>
          <div>• Exporting is restricted exclusively to the Super Admin.</div>
        </div>

        <div className="flex justify-center">
          {onBack && (
            <button
              onClick={onBack}
              className="inline-flex items-center justify-center px-4 py-2 border border-[#E3E5E0] rounded-lg text-sm font-medium text-[#5C6670] bg-white hover:bg-[#F3F4F1] transition-colors"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Return
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
