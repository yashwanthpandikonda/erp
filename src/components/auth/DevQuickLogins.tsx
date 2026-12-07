import React from 'react';

interface DevQuickLoginsProps {
  onSelect: (mobile: string, password: string) => void;
}

export const DevQuickLogins: React.FC<DevQuickLoginsProps> = ({ onSelect }) => {
  return (
    <details className="mt-6 text-xs text-[#5C6670] border border-[#E3E5E0] rounded-[10px] bg-white p-3 shadow-xs">
      <summary className="cursor-pointer font-semibold select-none text-[#17202A]">
        Development Quick Logins
      </summary>
      <div className="mt-2 space-y-1.5 pt-2 border-t border-[#E3E5E0]">
        <p className="text-[11px] text-[#5C6670]">Click to auto-fill credentials for testing:</p>
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => onSelect('7009100026', 'Password@2026')}
            className="p-1.5 text-left border border-[#E3E5E0] rounded hover:bg-[#F3F4F1] cursor-pointer font-mono"
          >
            <span className="font-bold block text-[#13283A]">Super Admin</span> 7009100026
          </button>
          <button
            type="button"
            onClick={() => onSelect('7009100027', 'Password@2026')}
            className="p-1.5 text-left border border-[#E3E5E0] rounded hover:bg-[#F3F4F1] cursor-pointer font-mono"
          >
            <span className="font-bold block text-[#13283A]">Branch Admin</span> 7009100027
          </button>
          <button
            type="button"
            onClick={() => onSelect('7009100029', 'Password@2026')}
            className="p-1.5 text-left border border-[#E3E5E0] rounded hover:bg-[#F3F4F1] cursor-pointer font-mono"
          >
            <span className="font-bold block text-[#13283A]">Manager</span> 7009100029
          </button>
          <button
            type="button"
            onClick={() => onSelect('7009100033', 'Password@2026')}
            className="p-1.5 text-left border border-[#E3E5E0] rounded hover:bg-[#F3F4F1] cursor-pointer font-mono"
          >
            <span className="font-bold block text-[#13283A]">Team Leader</span> 7009100033
          </button>
          <button
            type="button"
            onClick={() => onSelect('7009100035', 'Password@2026')}
            className="p-1.5 text-left border border-[#E3E5E0] rounded hover:bg-[#F3F4F1] cursor-pointer font-mono col-span-2"
          >
            <span className="font-bold block text-[#13283A]">Caller</span> 7009100035
          </button>
        </div>
      </div>
    </details>
  );
};

export default DevQuickLogins;
