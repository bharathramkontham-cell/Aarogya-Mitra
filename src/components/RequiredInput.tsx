import { useEffect, useState } from 'react';

interface RequiredProps {
  name: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label: string;
  hint?: string;
  error?: string;
  rows?: number;
  required?: boolean;
}

export function TextField(props: RequiredProps) {
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const handler = setTimeout(() => setTouched(true), 600);
    return () => clearTimeout(handler);
  }, [props.value]);

  const error = touched ? props.error : undefined;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={props.name} className="text-sm font-semibold text-slate-700">
        {props.label} {props.required ? <span className="text-red-600" aria-label="required">*</span> : null}
      </label>
      <textarea
        id={props.name}
        name={props.name}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        placeholder={props.placeholder}
        rows={props.rows ?? 3}
        required={props.required}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${props.name}-error` : undefined}
        className="min-h-[72px] w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-800 focus:border-primary-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600"
      />
      {props.hint && <p className="text-xs text-slate-500">{props.hint}</p>}
      {error && <p className="text-xs text-red-600" id={`${props.name}-error`} role="alert">{error}</p>}
    </div>
  );
}
