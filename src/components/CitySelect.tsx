import { useEffect, useState } from 'react';
import { getCitiesForDistrict } from '../data/sriLankaCities';

interface CitySelectProps {
  id?: string;
  district: string;
  value: string;
  onChange: (city: string) => void;
  className?: string;
  placeholder?: string;
}

const OTHER_OPTION = '__other__';

export function CitySelect({
  id,
  district,
  value,
  onChange,
  className = 'w-full px-3 py-2.5 text-sm border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-neutral-900',
  placeholder = 'Select city / town',
}: CitySelectProps) {
  const cities = getCitiesForDistrict(district);
  const [customMode, setCustomMode] = useState(false);

  // If value exists and isn't in the selected district list, show custom input
  useEffect(() => {
    if (value && cities.length > 0 && !cities.includes(value)) {
      setCustomMode(true);
    } else if (!value) {
      setCustomMode(false);
    }
  }, [district, value, cities]);

  if (cities.length === 0 || customMode) {
    return (
      <div className="space-y-1">
        <input
          id={id}
          type="text"
          maxLength={80}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type city / town"
          className={className}
        />
        {cities.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setCustomMode(false);
              onChange('');
            }}
            className="text-[11px] text-neutral-500 hover:text-neutral-900 underline underline-offset-2 cursor-pointer"
          >
            Choose from {district} list
          </button>
        )}
      </div>
    );
  }

  return (
    <select
      id={id}
      value={value}
      onChange={(e) => {
        const next = e.target.value;
        if (next === OTHER_OPTION) {
          setCustomMode(true);
          onChange('');
        } else {
          onChange(next);
        }
      }}
      className={className}
    >
      <option value="">{placeholder}</option>
      {cities.map((city) => (
        <option key={city} value={city}>
          {city}
        </option>
      ))}
      <option value={OTHER_OPTION}>+ Other city / town...</option>
    </select>
  );
}
