import { clsx } from 'clsx';
import { useId } from 'react';
import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, ReactNode } from 'react';

interface BaseProps {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
}

type InputProps = BaseProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'children'> & { as?: 'input'; children?: never };
type SelectProps = BaseProps & SelectHTMLAttributes<HTMLSelectElement> & { as: 'select'; children: ReactNode };
type TextareaProps = BaseProps & TextareaHTMLAttributes<HTMLTextAreaElement> & { as: 'textarea' };

type CustomProps = BaseProps & { as: 'custom'; children: ReactNode };
type Props = InputProps | SelectProps | TextareaProps | CustomProps;

const inputClass = (error?: string) => clsx(
  'w-full rounded-lg border px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white',
  'focus:outline-none focus:ring-2 transition-colors',
  error
    ? 'border-red-400 dark:border-red-500 focus:ring-red-400'
    : 'border-gray-300 dark:border-gray-600 focus:ring-erp-primary focus:border-erp-primary'
);

export function FormField(props: Props) {
  const { label, error, hint, required, className } = props;

  const generatedId = useId();
  const id = props.as === 'custom' ? generatedId : props.id ?? generatedId;
  const labelEl = (
    <label htmlFor={props.as === "custom" ? undefined : id} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
      {label}
      {required && <span className="text-red-500 ms-0.5">*</span>}
    </label>
  );

  let inputEl: ReactNode;
  if (props.as === 'custom') {
    inputEl = props.children;
  } else if (props.as === 'select') {
    const { as: _, label: _l, error: _e, hint: _h, required: _r, className: _c, ...selectRest } = props;
    inputEl = (
      <select id={id} required={required} className={inputClass(error)} {...selectRest as SelectHTMLAttributes<HTMLSelectElement>}>
        {props.children}
      </select>
    );
  } else if (props.as === 'textarea') {
    const { as: _, label: _l, error: _e, hint: _h, required: _r, className: _c, ...taRest } = props;
    inputEl = <textarea id={id} required={required} className={clsx(inputClass(error), 'resize-y min-h-[80px]')} {...taRest as TextareaHTMLAttributes<HTMLTextAreaElement>} />;
  } else {
    const { as: _, label: _l, error: _e, hint: _h, required: _r, className: _c, children: _children, ...inputRest } = props;
    inputEl = <input id={id} required={required} className={inputClass(error)} {...inputRest as InputHTMLAttributes<HTMLInputElement>} />;
  }

  return (
    <div className={clsx('space-y-1', className)}>
      {labelEl}
      {inputEl}
      {hint && !error && <p className="text-xs text-gray-600 dark:text-gray-300">{hint}</p>}
      {error && <p className="text-xs text-red-500 dark:text-red-400">{error}</p>}
    </div>
  );
}
