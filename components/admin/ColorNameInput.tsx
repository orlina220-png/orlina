'use client';

import { useMemo, useState, type KeyboardEvent } from 'react';
import { PRODUCT_COLORS, productColorSwatchStyle } from '@/lib/product-colors';

type Language = 'en' | 'ar';

export function ColorNameInput({ id, value, language, onChange, placeholder, inputRef }: {
  id: string;
  value: string;
  language: Language;
  onChange: (value: string) => void;
  placeholder: string;
  inputRef?: (input: HTMLInputElement | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const filteredColors = useMemo(() => {
    const query = value.trim().toLocaleLowerCase();
    return PRODUCT_COLORS.filter((color) => !query || [color.nameEn, color.nameAr, ...color.aliases]
      .some((name) => name.toLocaleLowerCase().includes(query)));
  }, [value]);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.min(index + 1, filteredColors.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (activeIndex >= 0 && filteredColors[activeIndex]) {
        const color = filteredColors[activeIndex];
        onChange(language === 'en' ? color.nameEn : color.nameAr);
      }
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  return <div className="color-name-combobox">
    <input
      id={id}
      ref={inputRef}
      type="text"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open}
      aria-controls={`${id}-options`}
      aria-activedescendant={open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
      value={value}
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      onChange={(event) => { onChange(event.target.value); setOpen(true); setActiveIndex(-1); }}
      onFocus={() => { setOpen(true); setActiveIndex(-1); }}
      onBlur={() => setOpen(false)}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      autoComplete="off"
      required={language === 'en'}
    />
    {open && <div id={`${id}-options`} className="color-name-options" role="listbox" aria-label={language === 'ar' ? 'اقتراحات الألوان' : 'Colour suggestions'}>
      {filteredColors.length ? filteredColors.map((color, index) => {
        const label = language === 'en' ? color.nameEn : color.nameAr;
        const secondary = language === 'en' ? color.nameAr : color.nameEn;
        return <button
          type="button"
          id={`${id}-option-${index}`}
          role="option"
          aria-selected={value === label}
          className={`color-name-option${activeIndex === index ? ' is-active' : ''}`}
          key={color.nameEn}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => { onChange(label); setOpen(false); setActiveIndex(-1); }}
        >
          <span className="color-name-preview" style={productColorSwatchStyle(color.nameEn, color.hex)} />
          <span><strong>{label}</strong><small>{secondary}</small></span>
        </button>;
      }) : <p className="color-name-no-results">{language === 'ar' ? 'لا توجد اقتراحات. يمكنكِ استخدام الاسم الذي كتبتيه.' : 'No suggestions. You can keep your custom colour name.'}</p>}
    </div>}
  </div>;
}
