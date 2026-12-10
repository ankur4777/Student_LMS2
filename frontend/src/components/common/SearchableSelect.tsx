"use client";
import { Children, isValidElement, useId, useRef, useState, useEffect, type ReactNode, type SelectHTMLAttributes } from "react";
import { matchesSelectSearch } from "../../utils/selectSearch";

type Props = SelectHTMLAttributes<HTMLSelectElement> & { searchLabel: string; alwaysSearch?: boolean; compactSearch?: boolean };
type OptionProps = { value?: string | number; children?: ReactNode; "data-search"?: string };
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  return Children.toArray(node).map(child => isValidElement<OptionProps>(child) ? textOf(child.props.children) : String(child ?? "")).join(" ");
}

export default function SearchableSelect({ searchLabel, alwaysSearch = false, compactSearch = false, children, ...props }: Props) {
  const generatedId = useId();
  const id = props.id || generatedId;
  const select = useRef<HTMLSelectElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => { if (compactSearch && searchOpen) searchInput.current?.focus(); }, [compactSearch, searchOpen]);
  const options = Children.toArray(children).filter(child => isValidElement<OptionProps>(child) && child.type === "option");
  const source = options.map(option => isValidElement<OptionProps>(option) ? String(option.props.value ?? textOf(option.props.children)) : "").join("|");
  const [search, setSearch] = useState({ source, value: "" });
  const query = search.source === source ? search.value : "";
  const selected = String(props.value ?? "");
  const matches = options.filter(option => isValidElement<OptionProps>(option) && String(option.props.value ?? textOf(option.props.children)) !== "" && matchesSelectSearch(`${textOf(option.props.children)} ${option.props["data-search"] || ""}`, query));
  const limited = new Set(matches.slice(0, 100));
  const visible = options.filter(option => {
    if (!isValidElement<OptionProps>(option)) return false;
    const value = String(option.props.value ?? textOf(option.props.children));
    return value === "" || value === selected || limited.has(option);
  });
  const canSearch = alwaysSearch || options.length > 9 || Boolean(query);
  const showSearch = canSearch && (!compactSearch || searchOpen);
  const searchField = showSearch && <div className="input-group mb-2">
      <input ref={searchInput} id={`${id}-search`} type="search" className="form-control" aria-label={searchLabel} placeholder={searchLabel} disabled={props.disabled} value={query}
        onChange={event => setSearch({ source, value: event.target.value })}
        onKeyDown={event => {
          if (event.key === "Enter") event.preventDefault();
          if (event.key === "ArrowDown") { event.preventDefault(); select.current?.focus(); }
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setSearch({ source, value: "" }); if(compactSearch) {setSearchOpen(false); select.current?.focus();} }
        }} />
      {query && <button type="button" className="btn btn-outline-secondary" aria-label={`Clear ${searchLabel.toLowerCase()}`} onClick={() => setSearch({ source, value: "" })}>Clear</button>}
    </div>;
  const selectField = <select {...props} ref={select} id={id} aria-label={props["aria-label"] || searchLabel.replace(/^Search /, "Select ")}
      aria-describedby={[props["aria-describedby"], showSearch ? `${id}-matches` : ""].filter(Boolean).join(" ") || undefined}
      onChange={event => { setSearch({ source, value: "" }); if(compactSearch) setSearchOpen(false); props.onChange?.(event); }}>
      {visible}
    </select>;
  return <div className={compactSearch ? "compact-search-select" : undefined}>
    {!compactSearch && searchField}
    {compactSearch ? <div className="compact-search-select-row">{selectField}{canSearch && <button type="button" className="compact-search-toggle" disabled={props.disabled} aria-label={searchLabel} title={searchLabel} aria-expanded={showSearch} aria-controls={showSearch ? `${id}-search` : undefined} onClick={()=>{if(searchOpen){setSearch({source,value:""});setSearchOpen(false);}else setSearchOpen(true);}}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg></button>}</div> : selectField}
    {compactSearch && searchField}
    {showSearch && <small id={`${id}-matches`} className="d-block text-muted mt-1" role="status">
      {matches.length === 0 ? "No matches found. Clear or change your search." : matches.length > 100 ? `${matches.length} matches. Showing the first 100; type more to narrow the list.` : query ? `${matches.length} matches` : "Type to narrow the list."}
      {query && selected && !matches.some(option => isValidElement<OptionProps>(option) && String(option.props.value) === selected) && " Current selection is kept until you choose another option."}
    </small>}
  </div>;
}
