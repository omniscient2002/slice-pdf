interface SegmentedControlProps<T extends string> {
  options: { id: T; label: React.ReactNode; icon?: React.ReactNode }[]
  value: T
  onChange: (val: T) => void
  disabled?: boolean
}

export function SegmentedControl<T extends string>({ options, value, onChange, disabled }: SegmentedControlProps<T>) {
  return (
    <div style={{ display: 'flex', background: 'var(--bg-base)', borderRadius: 'var(--radius-sm)', padding: 4 }}>
      {options.map((opt) => (
        <button 
          key={opt.id}
          disabled={disabled}
          style={{ 
            flex: 1, 
            padding: '10px 0', 
            borderRadius: 'var(--radius-sm)', 
            background: value === opt.id ? 'var(--bg-elevated)' : 'transparent', 
            border: value === opt.id ? '1px solid var(--accent-primary)' : '1px solid transparent', 
            color: value === opt.id ? 'var(--text-primary)' : 'var(--text-secondary)', 
            fontWeight: 500, 
            fontSize: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6
          }}
          onClick={() => onChange(opt.id)}
          aria-pressed={value === opt.id}
        >
          {opt.icon}
          {opt.label}
        </button>
      ))}
    </div>
  )
}
