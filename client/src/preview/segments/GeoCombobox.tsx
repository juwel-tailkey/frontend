import { useEffect, useId, useMemo, useRef, useState } from "react";

import type { GeoOptions } from "./geoValues";

function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

type Item = { kind: "option"; value: string; sessions: number | null } | { kind: "custom"; value: string };

/**
 * Searchable dropdown for Country and City. Lists the values found in the
 * project's GA4 data first (with session counts); anything typed can still be
 * used, so a value GA hasn't recorded yet is never blocked.
 */
export function GeoCombobox({
  kind,
  value,
  onChange,
  options,
  onSearch,
  invalid,
  placeholder,
  ariaLabel
}: {
  kind: "country" | "city";
  value: string;
  onChange: (value: string) => void;
  options: GeoOptions;
  onSearch?: (text: string) => void;
  invalid?: boolean;
  placeholder?: string;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) setQuery(value);
  }, [value, open]);

  const typed = open ? query : "";
  const items = useMemo<Item[]>(() => {
    const q = fold(typed.trim());
    const matches = options.options.filter((o) => !q || fold(o.value).includes(q));
    // Starts-with matches first, then the rest, keeping data order (sessions) within each.
    const ranked = q ? [...matches.filter((o) => fold(o.value).startsWith(q)), ...matches.filter((o) => !fold(o.value).startsWith(q))] : matches;
    const list: Item[] = ranked.slice(0, 300).map((o) => ({ kind: "option", value: o.value, sessions: o.sessions }));
    const exact = options.options.some((o) => o.value === typed.trim());
    // A typed value that isn't listed can still be used: offered last when there are matches, first when there aren't.
    if (typed.trim() && !exact) {
      if (list.length) list.push({ kind: "custom", value: typed.trim() });
      else list.unshift({ kind: "custom", value: typed.trim() });
    }
    return list;
  }, [options.options, typed]);

  useEffect(() => setActive(0), [typed, open]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function choose(next: string) {
    onChange(next);
    setQuery(next);
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === "Enter") {
      if (open && items[active]) {
        event.preventDefault();
        choose(items[active].value);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
      setQuery(value);
    }
  }

  const inData = items.filter((i) => i.kind === "option" && i.sessions != null);
  const notInData = items.filter((i) => i.kind === "option" && i.sessions == null);
  const custom = items.find((i) => i.kind === "custom");
  const shownData = options.options.filter((o) => o.sessions != null).length;

  function row(item: Item) {
    const index = items.indexOf(item);
    const selected = item.value === value;
    return (
      <div
        key={`${item.kind}-${item.value}`}
        id={`${listId}-${index}`}
        data-index={index}
        role="option"
        aria-selected={selected}
        className={`tkp-combo-option${index === active ? " is-active" : ""}${selected ? " is-selected" : ""}`}
        onMouseDown={(e) => e.preventDefault()}
        onMouseEnter={() => setActive(index)}
        onClick={() => choose(item.value)}
      >
        {item.kind === "custom" ? (
          <>
            <span>Use “{item.value}”</span>
            <small>{kind === "city" && options.source === "none" ? "typed value" : `not in the ${kind} list`}</small>
          </>
        ) : (
          <>
            <span>{item.value}</span>
            {item.sessions != null ? <small>{item.sessions.toLocaleString("en-US")} sessions</small> : null}
          </>
        )}
      </div>
    );
  }

  const dataLabel =
    options.source === "country-sessions"
      ? `Top countries in your GA4 data · last 90 days`
      : `In your GA4 data${kind === "city" && options.total && options.total > shownData ? ` · top ${shownData} of ${options.total.toLocaleString("en-US")}, type to search` : ""}`;

  return (
    <div className={`tkp-combo${open ? " is-open" : ""}`}>
      <input
        ref={inputRef}
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
        aria-invalid={invalid}
        className={invalid ? "is-error" : undefined}
        value={open ? query : value}
        placeholder={placeholder}
        onFocus={() => {
          setQuery(value);
          setOpen(true);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          onSearch?.(e.target.value);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          // Keep what was typed, so a value that isn't listed yet is never lost.
          if (query.trim() && query.trim() !== value) onChange(query.trim());
          setOpen(false);
        }}
      />
      <span className="tkp-combo-caret" aria-hidden>
        ▾
      </span>
      {open ? (
        <div className="tkp-combo-list" role="listbox" id={listId} ref={listRef}>
          {custom && items[0] === custom ? row(custom) : null}
          {inData.length ? <p className="tkp-combo-group">{dataLabel}</p> : null}
          {inData.map(row)}
          {notInData.length ? <p className="tkp-combo-group">{inData.length ? "Other countries · no sessions recorded" : "All countries"}</p> : null}
          {notInData.map(row)}
          {custom && items[0] !== custom ? row(custom) : null}
          {options.loading ? <p className="tkp-combo-note">Loading values from your GA4 data…</p> : null}
          {!options.loading && kind === "city" && options.source === "none" ? (
            <p className="tkp-combo-note">
              Type the city as GA4 records it. The full city list loads from your GA4 data once <code>/api/segments/values</code> exists.
            </p>
          ) : null}
          {!options.loading && items.length === 0 && !(kind === "city" && options.source === "none") ? (
            <p className="tkp-combo-note">No matches.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
