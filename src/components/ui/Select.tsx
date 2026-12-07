import React from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options?: SelectOption[];
  error?: string;
  helperText?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(({
  label,
  options,
  children,
  error,
  helperText,
  className = '',
  id,
  ...props
}, ref) => {
  const selectId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  return (
    <div className="w-full space-y-1">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-medium text-[#5C6670]">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        className={`w-full bg-white text-[#17202A] text-sm rounded-[6px] border ${
          error ? 'border-[#A8271F] focus:border-[#A8271F]' : 'border-[#E3E5E0] focus:border-[#1F3A56]'
        } px-3 py-2 h-9.5 focus:outline-none transition-colors disabled:bg-[#F3F4F1] disabled:text-[#5C6670] disabled:cursor-not-allowed cursor-pointer ${className}`}
        {...props}
      >
        {options ? (
          options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))
        ) : (
          children
        )}
      </select>
      {error ? (
        <p className="text-xs text-[#A8271F] mt-0.5">{error}</p>
      ) : helperText ? (
        <p className="text-xs text-[#5C6670] mt-0.5">{helperText}</p>
      ) : null}
    </div>
  );
});

Select.displayName = 'Select';
