import React from 'react';

export interface SkeletonProps {
  type?: 'text' | 'rect' | 'tile' | 'row';
  count?: number;
  className?: string;
}

export const SkeletonLoader: React.FC<SkeletonProps> = ({
  type = 'rect',
  count = 1,
  className = '',
}) => {
  const items = Array.from({ length: count });

  if (type === 'tile') {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {items.map((_, i) => (
          <div key={i} className="bg-white rounded-[8px] border border-[#E3E5E0] p-4 space-y-2 animate-pulse">
            <div className="h-3 bg-[#EFEFEA] rounded w-2/3" />
            <div className="h-6 bg-[#EFEFEA] rounded w-1/2" />
          </div>
        ))}
      </div>
    );
  }

  if (type === 'row') {
    return (
      <div className="space-y-2">
        {items.map((_, i) => (
          <div key={i} className="h-10 bg-white border border-[#E3E5E0] rounded-[6px] px-4 flex items-center justify-between animate-pulse">
            <div className="h-3 bg-[#EFEFEA] rounded w-1/4" />
            <div className="h-3 bg-[#EFEFEA] rounded w-1/6" />
            <div className="h-3 bg-[#EFEFEA] rounded w-1/12" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      {items.map((_, i) => (
        <div key={i} className="h-4 bg-[#EFEFEA] rounded-[4px] animate-pulse w-full" />
      ))}
    </div>
  );
};
