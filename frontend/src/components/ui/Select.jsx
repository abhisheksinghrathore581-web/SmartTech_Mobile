import { Children, Fragment, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

function extractText(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (isValidElement(node)) return extractText(node.props?.children);
  return '';
}

function collectOptions(children, out = []) {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) {
      collectOptions(child.props?.children, out);
      return;
    }
    if (child.type === 'option') {
      const val = child.props?.value !== undefined ? String(child.props.value) : extractText(child.props?.children);
      out.push({
        value: val,
        label: extractText(child.props?.children) || val,
        disabled: Boolean(child.props?.disabled),
      });
      return;
    }
    if (child.props?.children) {
      collectOptions(child.props.children, out);
    }
  });
  return out;
}

export function Select({
  value,
  defaultValue = '',
  onChange,
  disabled = false,
  className = '',
  children,
  placeholder = 'Select...',
  searchable = true,
  searchPlaceholder = 'Search...',
  id,
  name,
  'aria-label': ariaLabel,
  required = false,
}) {
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(() => String(defaultValue ?? ''));
  const currentValue = isControlled ? String(value ?? '') : internalValue;

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchQuery, setSearchQuery] = useState('');

  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchInputRef = useRef(null);
  const searchQueryRef = useRef('');
  const listboxId = useId();

  useEffect(() => {
    searchQueryRef.current = searchQuery;
  }, [searchQuery]);

  const options = useMemo(() => collectOptions(children), [children]);
  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === currentValue) || null,
    [options, currentValue]
  );

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      if (opt.value === '' && /^--.*--$/.test(opt.label.trim())) return false;
      return opt.label.toLowerCase().includes(q);
    });
  }, [options, searchQuery]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportW = document.documentElement.clientWidth || window.innerWidth;
    const viewportH = window.innerHeight;
    const sidePad = 12;
    const maxAllowedW = Math.max(160, viewportW - sidePad * 2);

    const isMobileViewport = viewportW < 640;
    const clampedTriggerW = Math.min(rect.width, maxAllowedW);
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;

    if (isMobileViewport) {
      const left = Math.min(
        Math.max(sidePad, rect.left),
        Math.max(sidePad, viewportW - sidePad - clampedTriggerW)
      );
      setCoords({
        left,
        width: clampedTriggerW,
        minWidth: clampedTriggerW,
        maxWidth: clampedTriggerW,
        top: openUpward ? undefined : rect.bottom + 6,
        bottom: openUpward ? viewportH - rect.top + 6 : undefined,
        maxHeight: Math.max(150, Math.min(320, openUpward ? spaceAbove : spaceBelow)),
      });
      return;
    }

    const left = Math.max(sidePad, rect.left);
    const availRight = viewportW - sidePad - left;
    const alignRight = availRight < Math.max(clampedTriggerW, 200) && rect.right > 220;

    setCoords({
      left: alignRight ? undefined : left,
      right: alignRight ? Math.max(sidePad, viewportW - rect.right) : undefined,
      width: undefined,
      minWidth: clampedTriggerW,
      maxWidth: alignRight ? Math.min(maxAllowedW, rect.right - sidePad) : Math.min(maxAllowedW, availRight),
      top: openUpward ? undefined : rect.bottom + 6,
      bottom: openUpward ? viewportH - rect.top + 6 : undefined,
      maxHeight: Math.max(150, Math.min(320, openUpward ? spaceAbove : spaceBelow)),
    });
  }, []);

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      return undefined;
    }
    updatePosition();

    if (searchable && window.matchMedia?.('(pointer: fine)').matches) {
      requestAnimationFrame(() => {
        searchInputRef.current?.focus({ preventScroll: true });
      });
    }

    const handlePointerDown = (e) => {
      if (triggerRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (searchQueryRef.current) {
          setSearchQuery('');
          return;
        }
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleScrollOrResize = (e) => {
      if (e?.target && menuRef.current?.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, searchable, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const idx = filteredOptions.findIndex((o) => o.value === currentValue);
    setActiveIndex(idx >= 0 ? idx : 0);
  }, [open, filteredOptions, currentValue]);

  const commitValue = (nextVal) => {
    if (!isControlled) {
      setInternalValue(nextVal);
    }
    if (onChange) {
      onChange({ target: { value: nextVal, name } });
    }
    setOpen(false);
    triggerRef.current?.focus();
  };

  const moveHighlight = (step) => {
    if (filteredOptions.length === 0) return;
    setActiveIndex((prev) => {
      const start = prev < 0 ? (step > 0 ? -1 : 0) : prev;
      for (let i = 1; i <= filteredOptions.length; i += 1) {
        const candidate = (start + step * i + filteredOptions.length) % filteredOptions.length;
        if (!filteredOptions[candidate]?.disabled) return candidate;
      }
      return prev;
    });
  };

  const handleTriggerKeyDown = (e) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (e.key === 'ArrowDown') {
        moveHighlight(1);
      } else if (e.key === 'ArrowUp') {
        moveHighlight(-1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        const chosen = filteredOptions[activeIndex];
        if (chosen && !chosen.disabled) {
          commitValue(chosen.value);
        }
      }
    }
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveHighlight(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveHighlight(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = filteredOptions[activeIndex];
      if (chosen && !chosen.disabled) {
        commitValue(chosen.value);
      }
    }
  };

  const hasW = /(^|\s)(sm:|md:|lg:|xl:)?w-/.test(className);
  const hasH = /(^|\s)(sm:|md:|lg:|xl:)?h-/.test(className);
  const hasPx = /(^|\s)px-/.test(className);
  const hasTextSize = /(^|\s)text-(\[|xs|sm|base|lg)/.test(className);
  const hasBg = /(^|\s)bg-/.test(className);
  const hasBorder = /(^|\s)border(-|$)/.test(className);
  const hasRounded = /(^|\s)rounded/.test(className);

  const defaultParts = [
    !hasW && 'w-full',
    !hasH && 'h-10',
    !hasPx && 'px-3',
    !hasTextSize && 'text-[13.5px]',
    !hasBg && 'bg-white',
    !hasBorder && 'border border-slate-300',
    !hasRounded && 'rounded-lg',
  ]
    .filter(Boolean)
    .join(' ');

  const baseClass =
    'inline-flex items-center justify-between gap-2 text-left max-w-full min-w-0 transition-colors focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-blue-500/15';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-required={required || undefined}
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`${defaultParts} ${className} ${baseClass} ${
          disabled ? '!bg-slate-50 text-slate-500 cursor-not-allowed' : 'cursor-pointer hover:border-slate-400'
        }`}
      >
        <span className={`truncate flex-1 min-w-0 ${selectedOption ? 'text-slate-900' : 'text-slate-400'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#2563EB]' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            style={{
              position: 'fixed',
              left: coords.left !== undefined ? `${coords.left}px` : undefined,
              right: coords.right !== undefined ? `${coords.right}px` : undefined,
              width: coords.width !== undefined ? `${coords.width}px` : undefined,
              minWidth: `${coords.minWidth}px`,
              maxWidth: `${coords.maxWidth}px`,
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              maxHeight: `${coords.maxHeight}px`,
            }}
            className="z-[90] flex flex-col overflow-hidden bg-white border border-slate-200 rounded-xl shadow-lg shadow-slate-900/12 erp-fade-in"
          >
            {searchable && (
              <div className="p-2 border-b border-slate-100 bg-white shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder={searchPlaceholder}
                    aria-label="Filter dropdown options"
                    className="w-full h-8.5 pl-8 pr-7 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#2563EB]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Clear filter"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar py-1">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-2.5 text-[13px] text-slate-400 text-center">
                  {options.length === 0 ? 'No options' : 'No matching options'}
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === currentValue;
                  const isHighlighted = idx === activeIndex;
                  return (
                    <button
                      key={`${opt.value}_${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        if (!opt.disabled) commitValue(opt.value);
                      }}
                      className={`w-full text-left px-3 py-2 text-[13px] flex items-center justify-between gap-2 transition-colors ${
                        opt.disabled
                          ? 'text-slate-400 cursor-not-allowed'
                          : isSelected
                            ? 'bg-blue-50 text-[#2563EB] font-semibold cursor-pointer'
                            : isHighlighted
                              ? 'bg-slate-100 text-slate-900 cursor-pointer'
                              : 'text-slate-700 hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      <span className="whitespace-normal break-words leading-snug">{opt.label}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
