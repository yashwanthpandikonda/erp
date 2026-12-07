import React from 'react';
import { Button } from './Button';

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  icon?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  action,
  icon,
  className = '',
}) => {
  return (
    <div
      className={`bg-white rounded-[8px] border border-[#E3E5E0] p-8 sm:p-12 text-center max-w-md mx-auto my-4 space-y-3 ${className}`}
    >
      {icon && (
        <div className="w-10 h-10 rounded-full bg-[#F3F4F1] border border-[#E3E5E0] text-[#5C6670] mx-auto flex items-center justify-center">
          {icon}
        </div>
      )}
      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-[#17202A]">{title}</h4>
        {description && <p className="text-xs text-[#5C6670]">{description}</p>}
      </div>
      {action && (
        <div className="pt-2">
          <Button variant="primary" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        </div>
      )}
    </div>
  );
};
