import { useId, type InputHTMLAttributes } from "react";
import { cx } from "../util.ts";
import { SearchIcon } from "./icons.tsx";

export type SearchFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  /** Erişilebilir ad (sözlükten); görsel olarak ikon ve placeholder yeterli. */
  label: string;
};

/** Arama alanı: `type="search"` (mobil klavyede "Ara", Esc ile temizleme). */
export function SearchField({ label, id, className, ...rest }: SearchFieldProps) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className={cx("cma-search", className)}>
      <label htmlFor={inputId} className="visually-hidden">
        {label}
      </label>
      <span className="cma-search__icon" aria-hidden="true">
        <SearchIcon />
      </span>
      <input id={inputId} type="search" className="cma-search__input" {...rest} />
    </div>
  );
}
