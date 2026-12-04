import { useEffect, useId, useRef, useState } from "react";

export type FilterDropdownOption = {
  value: string;
  label: string;
  detail?: string;
};

type FilterDropdownProps = {
  label: string;
  hint?: string;
  value: string;
  options: FilterDropdownOption[];
  onChange: (value: string) => void;
  appearance?: "field" | "chip";
  showDetail?: boolean;
};

export function FilterDropdown({
  label,
  hint,
  value,
  options,
  onChange,
  appearance = "field",
  showDetail = false
}: FilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = options.find((option) => option.value === value) ?? options[0];
  const summary =
    appearance === "chip"
      ? selected
        ? showDetail && selected.detail
          ? `${selected.label} · ${selected.detail}`
          : selected.label
        : ""
      : selected
        ? selected.detail
          ? `${selected.label} · ${selected.detail}`
          : selected.label
        : "";

  useEffect(() => {
    if (!open) {
      return;
    }

    function onPointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className={`filter-dropdown${appearance === "chip" ? " is-chip" : ""}${open ? " is-open" : ""}`} ref={rootRef}>
      {appearance === "field" ? <span className="filter-dropdown-label">{label}</span> : null}
      {appearance === "field" && hint ? <span className="filter-dropdown-hint">{hint}</span> : null}
      <button
        type="button"
        className="filter-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((current) => !current)}
      >
        {appearance === "chip" ? (
          <span className="overview-chip-copy">
            <span className="overview-chip-label">{label}</span>
            <span className="overview-chip-value">{summary}</span>
          </span>
        ) : (
          <span className="filter-dropdown-summary">{summary}</span>
        )}
        <span className="filter-dropdown-chevron" aria-hidden>
          ▾
        </span>
      </button>
      {open ? (
        <ul className="filter-dropdown-menu" id={listId} role="listbox">
          {options.map((option) => {
            const isSelected = option.value === (selected?.value ?? "");

            return (
              <li key={option.value || "all"}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={isSelected ? "is-selected" : undefined}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                >
                  <span className="filter-dropdown-option-copy">
                    <strong>{option.label}</strong>
                    {option.detail ? <small>{option.detail}</small> : null}
                  </span>
                  {isSelected ? (
                    <span className="filter-dropdown-check" aria-hidden>
                      ✓
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
