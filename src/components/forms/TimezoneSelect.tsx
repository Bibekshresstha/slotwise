import type { SelectHTMLAttributes } from 'react';
import { Select } from '../ui/Field';

const zones: string[] = (() => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'Europe/London', 'Australia/Sydney'];
  }
})();

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles';
}

export function TimezoneSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const list = zones.includes(String(props.value)) ? zones : [String(props.value), ...zones];
  return (
    <Select {...props}>
      {list.map((z) => (
        <option key={z} value={z}>
          {z.replace(/_/g, ' ')}
        </option>
      ))}
    </Select>
  );
}
