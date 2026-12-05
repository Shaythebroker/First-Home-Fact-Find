import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatAud } from "@/lib/capacity";
import type { Scheme, StateCode } from "@/lib/funding";
import { localityLabel, searchLocalities, type Locality } from "@/lib/localities";
import { portalSearches, qualifyingCeiling } from "@/lib/property-examples";

type Props = {
  budget: number;
  capacity: number;
  scheme: Scheme;
  onPickState: (state: StateCode, suburb: string) => void;
  notice?: string | null;
};

export function SuburbSearch({ budget, capacity, scheme, onPickState, notice }: Props) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [selected, setSelected] = useState<Locality | null>(null);
  const matches = useMemo(() => searchLocalities(query), [query]);
  const search = useMemo(() => {
    if (!selected) return null;
    const ceiling = qualifyingCeiling(capacity, scheme, selected.state);
    const maxPrice = ceiling > 0 && budget > 0 ? Math.min(budget, ceiling) : ceiling;
    if (maxPrice <= 0) return { maxPrice: 0, rea: "", domain: "" };
    return { maxPrice, ...portalSearches(selected, maxPrice) };
  }, [selected, budget, capacity, scheme]);

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, []);

  function choose(locality: Locality) {
    setSelected(locality);
    setQuery(localityLabel(locality));
    setOpen(false);
    onPickState(locality.state, locality.suburb);
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="suburb-search-title">
      <div>
        <h2
          id="suburb-search-title"
          className="brand-text mt-1 w-fit font-display text-3xl leading-[1.05] tracking-tight sm:text-4xl"
        >
          What can I purchase?
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Search a suburb or postcode. This opens the homes actually for sale there, up to the
          price this borrowing can cover.
        </p>
      </div>

      <div ref={rootRef} className="relative">
        <label className="block" htmlFor="suburb-search">
          <span className="text-sm font-medium">Suburb or postcode</span>
          <input
            id="suburb-search"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            placeholder="Parramatta or 2150"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              setOpen(true);
              if (selected && event.target.value !== localityLabel(selected)) setSelected(null);
            }}
            onFocus={() => {
              if (query.trim().length >= 2) setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                if (matches.length === 0) return;
                setOpen(true);
                setActive((index) => Math.min(matches.length - 1, index + 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((index) => Math.max(0, index - 1));
              } else if (event.key === "Enter" && open && matches[active]) {
                event.preventDefault();
                choose(matches[active]);
              } else if (event.key === "Escape") {
                setOpen(false);
              }
            }}
            className="mt-1.5 min-h-12 w-full rounded-control border border-line bg-surface px-3 text-base outline-none focus:border-navy"
          />
        </label>
        {open && query.trim().length >= 2 ? (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-control border border-line bg-surface py-1 shadow-[0_12px_40px_rgb(0_0_0/0.08)]"
          >
            {matches.length === 0 ? (
              <li className="px-3 py-3 text-sm text-muted">No Australian suburb or postcode matches that.</li>
            ) : (
              matches.map((locality, index) => (
                <li key={`${locality.state}-${locality.postcode}-${locality.suburb}`} role="option" aria-selected={index === active}>
                  <button
                    type="button"
                    className={`flex min-h-11 w-full items-center justify-between px-3 text-left text-sm ${index === active ? "bg-paper" : ""}`}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(locality)}
                  >
                    <span className="font-medium">{locality.suburb}</span>
                    <span className="text-muted">
                      {locality.state} {locality.postcode}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>

      {notice ? <p className="text-sm leading-relaxed text-muted">{notice}</p> : null}

      {search && selected ? (
        search.maxPrice <= 0 ? (
          <p className="text-sm leading-relaxed text-muted">
            This borrowing does not cover a purchase on the current scheme yet.
          </p>
        ) : (
          <div className="rounded-card border border-line bg-surface p-5 sm:p-6">
            <h3 className="font-display text-lg font-extrabold tracking-tight">
              Homes for sale in {selected.suburb}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Individual listings are not copied onto this page. Open a live search for homes in{" "}
              {selected.suburb} {selected.state} {selected.postcode} up to {formatAud(search.maxPrice)}.
              That is the price this borrowing can cover. What you see there is what is actually for sale.
            </p>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <a href={search.rea} target="_blank" rel="noopener noreferrer" className="funding-cta">
                <span>realestate.com.au</span>
              </a>
              <a href={search.domain} target="_blank" rel="noopener noreferrer" className="funding-cta">
                <span>Domain</span>
              </a>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              When you find a home, type its advertised price into Proposed purchase price. The
              funding summary will show the upfront funds. A price guide is not the contract price.
            </p>
          </div>
        )
      ) : null}
    </section>
  );
}
