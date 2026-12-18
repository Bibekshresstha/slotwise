import { PALETTE } from '../../../shared/constants';

/** Native radio buttons styled as swatches, so arrow keys and screen readers work out of the box. */
export function ColorPicker({ value, onChange, error, legend = 'Colour' }: { value: string; onChange: (hex: string) => void; error?: string; legend?: string }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {PALETTE.map((c) => (
          <label key={c.hex} className="relative cursor-pointer" title={c.name}>
            <input
              type="radio"
              name={`color-${legend}`}
              value={c.hex}
              checked={value === c.hex}
              onChange={() => onChange(c.hex)}
              className="peer sr-only"
            />
            <span className="sr-only">{c.name}</span>
            <span
              aria-hidden="true"
              className="grid size-9 place-items-center rounded-full ring-offset-2 peer-checked:ring-2 peer-checked:ring-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-juniper"
              style={{ backgroundColor: c.hex }}
            >
              {value === c.hex && (
                <svg viewBox="0 0 16 16" className="size-4 text-white">
                  <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
          </label>
        ))}
      </div>
      {error && <p className="mt-1.5 text-[0.8125rem] font-medium text-danger">{error}</p>}
    </fieldset>
  );
}
