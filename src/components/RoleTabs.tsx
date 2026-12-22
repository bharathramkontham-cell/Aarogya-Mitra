import { useRef, type KeyboardEvent } from 'react';
import type { Role } from '../lib/types';

const roleOptions: { value: Role; label: string }[] = [
  { value: 'patient', label: 'Patient' },
  { value: 'caregiver', label: 'Caregiver' },
  { value: 'doctor', label: 'Doctor' },
];

export function RoleTabs({
  value,
  onChange,
  idPrefix,
  ariaLabel,
}: {
  value: Role;
  onChange: (role: Role) => void;
  idPrefix: string;
  ariaLabel: string;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | undefined;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % roleOptions.length;
    if (event.key === 'ArrowLeft') nextIndex = (index + roleOptions.length - 1) % roleOptions.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = roleOptions.length - 1;
    if (nextIndex === undefined) return;

    event.preventDefault();
    onChange(roleOptions[nextIndex].value);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1"
    >
      {roleOptions.map((role, index) => (
        <button
          key={role.value}
          ref={(element) => { tabRefs.current[index] = element; }}
          type="button"
          role="tab"
          id={`${idPrefix}-role-tab-${role.value}`}
          aria-selected={value === role.value}
          aria-controls={`${idPrefix}-role-panel`}
          tabIndex={value === role.value ? 0 : -1}
          onClick={() => onChange(role.value)}
          onKeyDown={(event) => handleKeyDown(event, index)}
          className={`min-h-[44px] rounded-xl px-2 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 ${
            value === role.value
              ? 'bg-white text-primary-800 shadow-sm'
              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
          }`}
        >
          {role.label}
        </button>
      ))}
    </div>
  );
}
