import React from 'react';

export interface StatTileProps {
  label: string;
  value: string | number;
  note?: string;
  onClick?: () => void;
  className?: string;
}

export const StatTile: React.FC<StatTileProps> = ({
  label,
  value,
  note,
  onClick,
  className = '',
}) => {
  const isClickable = Boolean(onClick);

  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-[8px] border border-[#E3E5E0] p-3.5 sm:p-4 text-left transition-colors ${
        isClickable ? 'cursor-pointer hover:border-[#1F3A56]' : ''
      } ${className}`}
    >
      <div className="text-xs font-normal text-[#5C6670] truncate">{label}</div>
      <div className="text-xl sm:text-2xl font-bold text-[#17202A] mt-1 tabular-nums tracking-tight">
        {value}
      </div>
      {note && (
        <div className="text-xs text-[#5C6670] mt-0.5 truncate">{note}</div>
      )}
    </div>
  );
};
