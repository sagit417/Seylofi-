import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, ChevronDown, ExternalLink, Info, Loader2, XCircle } from 'lucide-react'
import { clsx } from 'clsx'
import type { ActivityStatus } from '@/lib/activity'
import type { ParsedError } from '@/lib/errors'
import { DISCLOSURE_VARIANTS, EASE_SMOOTH, SPRING_PILL, SPRING_SNAPPY } from '@/lib/motion'
import { ConnectButton, useSession } from './Session'
import { safeUrl } from '@/lib/safe'

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={clsx('card form-card', className)}>{children}</section>
}

export function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="section-title">
      <h2 className="display" style={{ color: 'var(--ink)' }}>
        {title}
      </h2>
      {subtitle && (
        <p className="mt-1 max-w-prose text-sm leading-relaxed text-pretty" style={{ color: 'var(--subtle)' }}>
          {subtitle}
        </p>
      )}
    </div>
  )
}

export function Field({ label, children, right }: { label: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="label">{label}</span>
        {right}
      </div>
      {children}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('skeleton rounded-xl', className)} aria-hidden />
}

export function PageSkeleton() {
  return (
    <Card className="space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-12 w-full rounded-2xl" />
        <Skeleton className="h-12 w-full rounded-2xl" />
      </div>
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-12 w-full rounded-2xl" />
    </Card>
  )
}

type NoticeTone = 'info' | 'warn' | 'danger' | 'success'

const TONE: Record<NoticeTone, { color: string; bg: string; border: string }> = {
  info: { color: 'var(--accent)', bg: 'rgba(181,153,255,0.09)', border: 'rgba(181,153,255,0.16)' },
  warn: { color: 'var(--warn)', bg: 'rgba(232,196,109,0.09)', border: 'rgba(232,196,109,0.18)' },
  danger: { color: 'var(--danger)', bg: 'rgba(232,109,122,0.09)', border: 'rgba(232,109,122,0.18)' },
  success: { color: 'var(--success)', bg: 'rgba(141,216,159,0.09)', border: 'rgba(141,216,159,0.18)' },
}

export function Notice({ tone = 'info', children }: { tone?: NoticeTone; children: ReactNode }) {
  const Icon = tone === 'danger' ? XCircle : tone === 'warn' ? AlertTriangle : tone === 'success' ? CheckCircle2 : Info
  return (
    <motion.div
      variants={DISCLOSURE_VARIANTS}
      initial="initial"
      animate="animate"
      exit="exit"
      role={tone === 'danger' ? 'alert' : 'status'}
      className="flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-sm"
      style={{ background: TONE[tone].bg, borderColor: TONE[tone].border, color: 'var(--ink-2)' }}
    >
      <Icon className="mt-0.5 size-4 shrink-0" style={{ color: TONE[tone].color }} aria-hidden />
      <div className="min-w-0 leading-relaxed text-pretty">{children}</div>
    </motion.div>
  )
}

/** Shows a parsed error. Cancellations are neutral; everything else offers raw technical details. */
export function ErrorNotice({ error }: { error: ParsedError | null }) {
  const [open, setOpen] = useState(false)
  if (!error) return null
  const tone: NoticeTone = error.kind === 'cancelled' ? 'info' : error.kind === 'busy' ? 'warn' : 'danger'
  return (
    <motion.div variants={DISCLOSURE_VARIANTS} initial="initial" animate="animate" exit="exit">
      <Notice tone={tone}>{error.message}</Notice>
      {error.kind !== 'cancelled' && error.details && (
        <div className="mt-1.5 px-1 text-xs" style={{ color: 'var(--subtle)' }}>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex min-h-8 items-center gap-1 py-1 font-medium transition-colors hover:text-white"
          >
            <ChevronDown className={clsx('size-3.5 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
            Technical details
          </button>
          <AnimatePresence initial={false}>
            {open && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                className="overflow-hidden"
              >
                <pre className="mono mt-1 whitespace-pre-wrap break-words rounded-xl border p-3 text-[11px]" style={{ background: 'rgba(255,255,255,0.04)', borderColor: 'var(--border)' }}>
                  {error.details}
                </pre>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </motion.div>
  )
}

export function PrimaryButton({
  children,
  onClick,
  disabled,
  loading,
  type = 'button',
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  loading?: boolean
  type?: 'button' | 'submit'
}) {
  const { address } = useSession()
  if (!address) return <ConnectButton />
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {loading && (
          <motion.span
            key="spinner"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.16, ease: EASE_SMOOTH }}
            className="inline-flex"
          >
            <Loader2 className="size-4 animate-spin" aria-hidden />
          </motion.span>
        )}
      </AnimatePresence>
      <span>{children}</span>
    </button>
  )
}

export function GhostButton({
  children,
  onClick,
  disabled,
  className,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'inner inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-all duration-200 hover:bg-white/10 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40',
        className,
      )}
      style={{ color: 'var(--ink-2)' }}
    >
      {children}
    </button>
  )
}

export function ExplorerLink({ href, label = 'View on explorer' }: { href: string; label?: string }) {
  const safe = safeUrl(href)
  if (!safe) return null
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className="group inline-flex items-center gap-1 text-xs font-semibold underline-offset-2 transition-colors hover:underline"
      style={{ color: 'var(--accent)' }}
    >
      {label}
      <ExternalLink className="size-3 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
    </a>
  )
}

const STATUS_STYLE: Record<ActivityStatus, { label: string; color: string; bg: string; border: string }> = {
  pending: { label: 'Pending', color: 'var(--warn)', bg: 'rgba(232,196,109,0.12)', border: 'rgba(232,196,109,0.22)' },
  success: { label: 'Confirmed', color: 'var(--success)', bg: 'rgba(141,216,159,0.12)', border: 'rgba(141,216,159,0.22)' },
  failed: { label: 'Failed', color: 'var(--danger)', bg: 'rgba(232,109,122,0.12)', border: 'rgba(232,109,122,0.22)' },
  cancelled: { label: 'Cancelled', color: 'var(--subtle)', bg: 'rgba(148,163,184,0.13)', border: 'rgba(148,163,184,0.2)' },
}

export function StatusBadge({ status }: { status: ActivityStatus }) {
  const s = STATUS_STYLE[status]
  return (
    <motion.span
      key={status}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2, ease: EASE_SMOOTH }}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold"
      style={{ color: s.color, background: s.bg, borderColor: s.border }}
    >
      {status === 'pending' && <Loader2 className="size-3 animate-spin" aria-hidden />}
      {status === 'success' && <CheckCircle2 className="size-3" aria-hidden />}
      {status === 'failed' && <XCircle className="size-3" aria-hidden />}
      {s.label}
    </motion.span>
  )
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <div className="inner rounded-2xl px-4 py-9 text-center">
      <p className="text-sm font-semibold" style={{ color: 'var(--ink-2)' }}>
        {title}
      </p>
      {body && (
        <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-pretty" style={{ color: 'var(--subtle)' }}>
          {body}
        </p>
      )}
    </div>
  )
}

export function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5 text-sm">
      <span style={{ color: 'var(--subtle)' }}>{label}</span>
      <span className="min-w-0 truncate text-right font-medium tabular-nums" style={{ color: 'var(--ink-2)' }}>
        {value}
      </span>
    </div>
  )
}

export interface SegmentedOption<T extends string | number> {
  value: T
  label: ReactNode
  ariaLabel?: string
}

/** Smooth pill control with a Framer Motion shared-element sliding thumb. */
export function SegmentedControl<T extends string | number>({
  value,
  onChange,
  options,
  layoutId,
  ariaLabel,
  role = 'radiogroup',
  fullWidth = true,
}: {
  value: T
  onChange: (next: T) => void
  options: readonly SegmentedOption<T>[]
  layoutId: string
  ariaLabel: string
  role?: 'radiogroup' | 'tablist'
  fullWidth?: boolean
}) {
  const itemRole = role === 'tablist' ? 'tab' : 'radio'
  return (
    <div
      role={role}
      aria-label={ariaLabel}
      className={clsx('segments inner inline-flex gap-1 rounded-2xl p-1', fullWidth && 'w-full')}
    >
      {options.map((o) => {
        const active = o.value === value
        const ariaProps = role === 'tablist' ? { 'aria-selected': active } : { 'aria-checked': active }
        return (
          <button
            key={String(o.value)}
            type="button"
            role={itemRole}
            aria-label={o.ariaLabel}
            {...ariaProps}
            onClick={() => onChange(o.value)}
            className={clsx(
              'relative min-h-10 rounded-xl px-3.5 text-sm font-semibold transition-colors duration-200 active:scale-[0.98]',
              fullWidth && 'flex-1',
            )}
            style={{ color: active ? 'var(--accent-ink)' : 'var(--muted)' }}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={SPRING_PILL}
                className="absolute inset-0 rounded-xl"
                style={{
                  background: 'var(--accent-grad)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6), 0 6px 16px -8px rgba(159,123,234,0.5)',
                }}
                aria-hidden
              />
            )}
            <span className="relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
              {o.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Accessible tactile switch with spring-driven thumb motion. */
export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  description?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inner flex w-full cursor-pointer items-start justify-between gap-4 rounded-2xl p-3.5 text-left transition-colors hover:bg-white/[0.03]"
    >
      <span className="min-w-0 text-sm">
        <span className="font-semibold" style={{ color: 'var(--ink)' }}>
          {label}
        </span>
        {description && (
          <span className="mt-0.5 block text-xs leading-relaxed text-pretty" style={{ color: 'var(--subtle)' }}>
            {description}
          </span>
        )}
      </span>
      <span
        className="relative mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors duration-200"
        style={{
          background: checked ? 'var(--accent)' : 'rgba(255, 255, 255, 0.1)',
          borderColor: checked ? 'rgba(223, 213, 255, 0.7)' : 'var(--border)',
        }}
        aria-hidden
      >
        <motion.span
          layout
          transition={SPRING_SNAPPY}
          className="size-4.5 block h-[18px] w-[18px] rounded-full shadow-sm"
          style={{
            marginLeft: checked ? 'auto' : 0,
            background: checked ? '#0c0c12' : '#dbe8f9',
          }}
        />
      </span>
    </button>
  )
}
