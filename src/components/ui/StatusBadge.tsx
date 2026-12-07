import React from 'react';
import { getStatusCategory, StatusCategory } from '../../styles/tokens';

export interface StatusBadgeProps {
  status: string | null | undefined;
  label?: string;
  showDot?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label: customLabel,
  showDot = true,
  size = 'md',
  className = '',
}) => {
  const { category, label: defaultLabel } = getStatusCategory(status);
  const displayLabel = customLabel || defaultLabel;

  const styleMapping: Record<StatusCategory, { bg: string; text: string; border: string; dot: string }> = {
    green: {
      bg: 'bg-[#E7F3EC]',
      text: 'text-[#1E7344]',
      border: 'border-[#E7F3EC]',
      dot: 'bg-[#1E7344]',
    },
    amber: {
      bg: 'bg-[#FBF1E1]',
      text: 'text-[#9A5B00]',
      border: 'border-[#FBF1E1]',
      dot: 'bg-[#9A5B00]',
    },
    red: {
      bg: 'bg-[#FBEBEA]',
      text: 'text-[#A8271F]',
      border: 'border-[#FBEBEA]',
      dot: 'bg-[#A8271F]',
    },
    grey: {
      bg: 'bg-[#F3F4F1]',
      text: 'text-[#5C6670]',
      border: 'border-[#E3E5E0]',
      dot: 'bg-[#5C6670]',
    },
  };

  const currentStyle = styleMapping[category];

  const sizeClasses = size === 'sm' 
    ? 'text-[11px] px-2 py-0.5 gap-1.5' 
    : 'text-xs px-2.5 py-1 gap-1.5';

  return (
    <span
      className={`inline-flex items-center font-medium rounded-full border ${currentStyle.bg} ${currentStyle.text} ${currentStyle.border} ${sizeClasses} ${className}`}
    >
      {showDot && (
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${currentStyle.dot}`} />
      )}
      <span className="truncate">{displayLabel}</span>
    </span>
  );
};
