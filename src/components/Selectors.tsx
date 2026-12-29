import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown } from 'lucide-react'
import { clsx } from 'clsx'
import { RAIL_CHAINS, railChain, type RailChain, type RailChainId } from '@/lib/chains'
import { POPOVER_VARIANTS } from '@/lib/motion'
import { TOKENS, type TokenMeta, type TokenSymbol } from '@/lib/tokens'

interface DropdownItem<T extends string | number> {
  value: T
  label: string
  sublabel?: string
  icon?: ReactNode
}

function CustomSelect<T extends string | number>({
  value,
  onChange,
  items,
  label,
  placeholder = 'Select',
  compact = false,
  prefix,
}: {
  value: T
  onChange: (next: T) => void
  items: readonly DropdownItem<T>[]
  label: string
  placeholder?: string
  compact?: boolean
  prefix?: string
}) {
  const [open, setOpen] = useState(false)
  const [alignRight, setAlignRight] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  const selectedIndex = Math.max(0, items.findIndex((i) => i.value === value))
  const selected = items.find((i) => i.value === value)

  useEffect(() => {
    if (open) document.getElementById(listId + '-' + activeIndex)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, listId, open])

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    function onEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onEscape)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onEscape)
    }
  }, [open])

  function toggle() {
    if (!open) {
      const bounds = rootRef.current?.getBoundingClientRect()
      setAlignRight(Boolean(compact && bounds && bounds.left + 200 > window.innerWidth))
      setActiveIndex(selectedIndex)
    }
    setOpen((v) => !v)
  }

  function commit(next: T) {
    onChange(next)
    setOpen(false)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        toggle()
      }
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((idx) => (idx + 1) % items.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((idx) => (idx - 1 + items.length) % items.length)
    } else if (e.key === 'Home') {
      e.preventDefault()
      setActiveIndex(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setActiveIndex(items.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const item = items[activeIndex]
      if (item) commit(item.value)
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div ref={rootRef} className={clsx('selector relative min-w-0', compact ? 'inline-block' : 'w-full')}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? listId + '-' + activeIndex : undefined}
        onClick={toggle}
        onKeyDown={onKeyDown}
        className={clsx(
          'inner flex w-full cursor-pointer items-center gap-2.5 text-left transition-all duration-200 active:scale-[0.99]',
          compact ? 'min-h-10 rounded-xl px-3 text-xs font-semibold' : 'min-h-12 rounded-2xl px-3.5 text-sm font-semibold',
        )}
      >
        {prefix && (
          <span className="shrink-0 font-semibold" style={{ color: 'var(--subtle)' }}>
            {prefix}
          </span>
        )}
        {selected?.icon && <span className="shrink-0 inline-flex">{selected.icon}</span>}
        <span className={clsx('flex-1 truncate', compact ? 'text-sm font-semibold' : '')} style={{ color: 'var(--ink)' }}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown
          className={clsx('size-4 shrink-0 transition-transform duration-200', open && 'rotate-180')}
          style={{ color: 'var(--subtle)' }}
          aria-hidden
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            id={listId}
            role="listbox"
            aria-label={label}
            variants={POPOVER_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            className={clsx(
              'popover absolute z-40 mt-2 max-h-64 overflow-y-auto rounded-2xl p-1.5',
              compact ? 'min-w-[185px]' : 'left-0 right-0',
              compact && (alignRight ? 'right-0' : 'left-0'),
            )}
          >
            {items.map((item, idx) => {
              const isSelected = item.value === value
              const isActive = idx === activeIndex
              return (
                <li
                  key={String(item.value)}
                  role="option"
                  id={listId + '-' + idx}
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => { commit(item.value); rootRef.current?.querySelector('button')?.focus() }}
                  className={clsx(
                    'flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-150',
                    isActive || isSelected ? 'bg-white/[0.09]' : 'hover:bg-white/[0.06]',
                  )}
                  style={{ color: isSelected ? 'var(--ink)' : 'var(--ink-2)' }}
                >
                  {item.icon && <span className="shrink-0 inline-flex">{item.icon}</span>}
                  <span className="min-w-0 flex-1 truncate">
                    {item.label}
                    {item.sublabel && (
                      <span className="ml-2 text-xs font-normal" style={{ color: 'var(--subtle)' }}>
                        {item.sublabel}
                      </span>
                    )}
                  </span>
                  {isSelected && <Check className="size-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden />}
                </li>
              )
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}

export function ChainSelect({
  value,
  onChange,
  options = RAIL_CHAINS,
  label,
}: {
  value: RailChainId
  onChange: (id: RailChainId) => void
  options?: readonly RailChain[]
  label: string
}) {
  const items: DropdownItem<RailChainId>[] = options.map((c) => ({
    value: c.id,
    label: c.name,
    icon: <c.Icon size={24} className="chain-badge" variant="background" />,
  }))
  const current = railChain(value)
  return (
    <CustomSelect
      label={label}
      value={value}
      onChange={onChange}
      items={items}
      placeholder={current?.name ?? 'Select chain'}
    />
  )
}

export function TokenSelect({
  value,
  onChange,
  options,
  label,
}: {
  value: TokenSymbol
  onChange: (s: TokenSymbol) => void
  options: readonly TokenMeta[]
  label: string
}) {
  const items: DropdownItem<TokenSymbol>[] = options.map((t) => ({
    value: t.symbol,
    label: t.symbol,
    sublabel: t.name,
    icon: <t.Icon size={24} variant="branded" />,
  }))
  return (
    <CustomSelect
      label={label}
      value={value}
      onChange={onChange}
      items={items}
      placeholder={TOKENS[value].symbol}
    />
  )
}

export function FilterSelect<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: readonly { id: T; label: string }[]
}) {
  const items: DropdownItem<T>[] = options.map((o) => ({ value: o.id, label: o.label }))
  return <CustomSelect label={label} prefix={label} value={value} onChange={onChange} items={items} compact />
}
