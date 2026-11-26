import { forwardRef, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff } from 'lucide-react';

let modalCount = 0;
let bodyOverflowBeforeModals = '';

export function Button({ children, variant = 'primary', size = 'md', className = '', disabled, loading, icon: Icon, ...props }) {
  const base = 'motion-button inline-flex items-center justify-center font-medium rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-2 shrink-0 max-w-full';

  const variants = {
    primary: 'bg-primary text-white shadow-none hover:bg-primary-dark',
    secondary: 'bg-white text-gray-700 border border-gray-200 shadow-none hover:border-gray-300 hover:bg-gray-50 focus:ring-gray-200',
    danger: 'bg-red-600 text-white hover:bg-red-700',
    ghost: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
    outline: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-400',
  };

  const sizes = {
    sm: 'min-h-10 text-xs px-3 py-2 gap-1.5',
    md: 'min-h-11 text-sm px-4 py-2.5 gap-2',
    lg: 'min-h-12 text-sm px-6 py-3 gap-2',
  };

  return (
    <button
      type="button"
      aria-busy={loading || undefined}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <svg aria-hidden="true" focusable="false" className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      ) : Icon ? (
        <Icon className="w-4 h-4" />
      ) : null}
      {children}
    </button>
  );
}

export const Input = forwardRef(({ label, error, icon: Icon, endAdornment, className = '', containerClassName = '', ...props }, ref) => {
  const generatedId = useId();
  const id = props.id || generatedId;
  return (
    <div className={containerClassName}>
      {label && <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1.5">{label}</label>}
      <div className="relative">
        {Icon && (
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
            <Icon className="h-5 w-5" />
          </div>
        )}
        <input
          ref={ref}
          id={id}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`motion-field w-full ${Icon ? 'pl-10' : 'pl-4'} ${endAdornment ? 'pr-12' : 'pr-4'} py-2.5 rounded-lg border text-sm
            bg-white hover:border-gray-300 focus:bg-white
            ${error ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-500/20' : 'border-gray-200 focus:border-primary focus:ring-2 focus:ring-primary/15'}
            focus:outline-none placeholder:text-gray-400 ${className}`}
          {...props}
        />
        {endAdornment && <div className="absolute inset-y-0 right-1 flex items-center">{endAdornment}</div>}
      </div>
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-red-600">{error}</p>}
    </div>
  );
});
Input.displayName = 'Input';

export const PasswordInput = forwardRef(({ label = 'Mật khẩu', ...props }, ref) => {
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const id = props.id || generatedId;
  return <Input {...props} ref={ref} id={id} label={label} type={visible ? 'text' : 'password'} endAdornment={
    <button type="button" disabled={props.disabled} aria-controls={id} aria-pressed={visible}
      aria-label={`${visible ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`}
      className="icon-motion inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-500 hover:bg-primary-light hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
      onMouseDown={event => event.preventDefault()} onClick={() => setVisible(value => !value)}>
      {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
    </button>
  } />;
});
PasswordInput.displayName = 'PasswordInput';

export function Badge({ children, variant = 'default', className = '' }) {
  const variants = {
    default: 'bg-gray-100 text-gray-700 border border-gray-200',
    primary: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
    success: 'bg-emerald-50 text-emerald-700 border border-emerald-200/60',
    warning: 'bg-amber-50 text-amber-700 border border-amber-200/60',
    danger: 'bg-rose-50 text-rose-700 border border-rose-200/60',
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${variants[variant]} ${className}`}>
      {children}
    </span>
  );
}

export function Card({ children, className = '', hover = false, ...props }) {
  return (
    <div
      className={`bg-white rounded-lg border border-slate-200 shadow-none ${hover ? 'interactive-card' : ''} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function Modal({ isOpen, onClose, title, children, size = 'md', className = '', busy = false }) {
  return isOpen ? createPortal(<ModalSurface onClose={onClose} title={title} size={size} className={className} busy={busy}>{children}</ModalSurface>, document.body) : null;
}

function ModalSurface({ onClose, title, children, size, className, busy }) {
  const panel = useRef(null);
  const layer = useRef(null);
  const close = useRef(onClose);
  const headingId = useId();
  useEffect(() => { close.current = busy ? () => {} : onClose; }, [onClose, busy]);
  useEffect(() => {
    const previousFocus = document.activeElement;
    if (modalCount === 0) bodyOverflowBeforeModals = document.body.style.overflow;
    modalCount += 1;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => panel.current?.focus());
    const keydown = event => {
      if ([...document.querySelectorAll('[data-modal-layer]')].at(-1) !== layer.current) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close.current(); }
      if (event.key !== 'Tab') return;
      const elements = [...panel.current.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')].filter(element => element.getClientRects().length);
      const first = elements[0], last = elements.at(-1);
      if (!first) { event.preventDefault(); panel.current.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', keydown);
      modalCount -= 1;
      if (modalCount === 0) document.body.style.overflow = bodyOverflowBeforeModals;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  const sizes = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };

  return (
    <div ref={layer} data-modal-layer className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-hidden">
      <div
        aria-hidden="true"
        className="modal-backdrop absolute inset-0 bg-slate-950/40"
        onClick={() => !busy && onClose()}
      />
      <div
        ref={panel} role="dialog" aria-modal="true" aria-busy={busy || undefined} aria-labelledby={title ? headingId : undefined} aria-label={title ? undefined : 'Hộp thoại'} tabIndex={-1}
        className={`relative bg-white rounded-xl shadow-xl ${sizes[size]} w-full flex flex-col max-h-[calc(100dvh-2rem)] outline-none modal-enter ${className}`}
      >
        {title && (
          <div className="flex-shrink-0 flex items-center justify-between px-5 sm:px-6 py-4 border-b border-border bg-white rounded-t-xl z-10">
            <h2 id={headingId} className="text-lg sm:text-xl font-semibold text-slate-900 pr-4 min-w-0 break-words [overflow-wrap:anywhere]">{title}</h2>
            <button
              onClick={onClose}
              type="button" aria-label="Đóng hộp thoại" disabled={busy}
              className="icon-motion p-2 min-h-10 min-w-10 shrink-0 text-gray-500 hover:text-gray-700 rounded-lg hover:bg-gray-100 cursor-pointer flex items-center justify-center"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
        )}
        <div className="p-5 sm:p-6 overflow-y-auto min-h-0 flex-1 custom-scrollbar">
          {children}
        </div>
      </div>
    </div>
  );
}

export function Skeleton({ className = '', ...props }) {
  return <div className={`skeleton ${className}`} {...props} />;
}

export function Table({ columns, data, loading, emptyMessage = 'Không có dữ liệu', rowKey = '_id' }) {
  if (loading) {
    return (
      <div role="status" aria-label="Đang tải dữ liệu" aria-busy="true" className="space-y-4 p-4">
        {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
      </div>
    );
  }

  return (
    <div role="region" aria-label="Bảng dữ liệu có thể cuộn ngang" tabIndex={0} className="overflow-x-auto rounded-lg border border-border bg-white">
      <table className="w-full text-sm text-left">
        <thead className="bg-surface-muted text-gray-600 font-medium text-xs">
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col" className="px-4 sm:px-5 py-3 whitespace-nowrap">
                {col.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100/80">
          {data.length === 0 ? (
            <tr><td colSpan={columns.length} className="px-6 py-12 text-center text-gray-400 text-base">{emptyMessage}</td></tr>
          ) : (
            data.map((row, i) => (
              <tr key={row[rowKey] || i} className="hover:bg-indigo-50/30 transition-colors group">
                {columns.map((col) => (
                  <td key={col.key} className="px-4 sm:px-5 py-4 text-gray-700">
                    {col.render ? col.render(row[col.key], row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export const Select = forwardRef(({ label, error, options = [], className = '', containerClassName = '', icon: Icon, children, ...props }, ref) => {
  const generatedId = useId();
  const id = props.id || generatedId;
  return (
    <div className={containerClassName}>
      {label && <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1.5">{label}</label>}
      <div className="relative">
        {Icon && (
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
            <Icon className="h-5 w-5" />
          </div>
        )}
        <select
          ref={ref}
          id={id}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`motion-field w-full ${Icon ? 'pl-10' : 'px-4'} py-2.5 rounded-lg border text-sm
            appearance-none bg-white hover:border-gray-300 focus:bg-white cursor-pointer
            ${error ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-500/20' : 'border-gray-200 focus:border-primary focus:ring-2 focus:ring-primary/15'}
            focus:outline-none ${className}`}
          {...props}
        >
          {children
            ? children
            : options.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))
          }
        </select>
      </div>
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-red-600">{error}</p>}
    </div>
  );
});
Select.displayName = 'Select';
