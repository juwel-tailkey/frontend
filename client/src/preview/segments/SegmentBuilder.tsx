import { forwardRef, useEffect, useMemo, useState } from "react";

import { createSegment, updateSegment } from "../../api/segments";
import { SEGMENT_ATTRIBUTES, SEGMENT_COLORS, getAttributeDef } from "../../constants/segmentAttributes";
import type {
  SegmentCondition,
  SegmentConditionAttribute,
  SegmentConditionOperator,
  SegmentRecord,
  SegmentStatus
} from "../../types";
import { Pill } from "../ui";
import { useAudienceEstimate } from "./estimate";
import { GeoCombobox } from "./GeoCombobox";
import { useCityOptions, useCountryOptions, type GeoOptions } from "./geoValues";

/* The four attributes are what the GA4 export gives us (see SegmentService::ATTRIBUTES). */

export const OPERATOR_TEXT: Record<SegmentConditionOperator, string> = {
  ">": "is greater than",
  ">=": "is at least",
  "<": "is less than",
  "<=": "is at most",
  "=": "is",
  "!=": "is not"
};

const OPERATOR_SYMBOL: Record<SegmentConditionOperator, string> = { ">": ">", ">=": "≥", "<": "<", "<=": "≤", "=": "=", "!=": "≠" };

const ATTRIBUTE_HELP: Record<SegmentConditionAttribute, string> = {
  sessions: "Sessions the person had in the report’s date range",
  device_type: "Device used in the session",
  country: "Countries from your GA4 data are listed first, with sessions",
  city: "Cities from your GA4 data, narrowed to the country you picked"
};

const ATTRIBUTE_SHORT: Record<SegmentConditionAttribute, string> = {
  sessions: "Sessions",
  device_type: "Device",
  country: "Country",
  city: "City"
};

export type DraftCondition = { attribute: SegmentConditionAttribute; operator: SegmentConditionOperator; value: string };

export function newCondition(attribute: SegmentConditionAttribute = "sessions"): DraftCondition {
  const def = getAttributeDef(attribute);
  return {
    attribute,
    operator: attribute === "sessions" ? ">" : def.operators[0],
    value: def.valueType === "select" ? def.options?.[0]?.value ?? "" : attribute === "sessions" ? "1" : ""
  };
}

function valueLabel(condition: SegmentCondition): string {
  const def = getAttributeDef(condition.attribute);
  return def.valueType === "select"
    ? def.options?.find((option) => option.value === String(condition.value))?.label ?? String(condition.value)
    : String(condition.value);
}

/** "Sessions > 1 · Device = Mobile · Country = Japan" */
export function summarize(conditions: SegmentCondition[]): string {
  if (!conditions.length) return "No conditions";
  return conditions.map((c) => `${ATTRIBUTE_SHORT[c.attribute]} ${OPERATOR_SYMBOL[c.operator]} ${valueLabel(c)}`).join(" · ");
}

/** Same checks as the current Segment inputs page, plus a whole-number check for sessions. */
function problemsWith(name: string, conditions: DraftCondition[]): { name?: string; rows: Record<number, string> } {
  const rows: Record<number, string> = {};
  conditions.forEach((condition, index) => {
    const def = getAttributeDef(condition.attribute);
    const value = condition.value.trim();
    if (value === "") rows[index] = `${def.label} needs a value.`;
    else if (def.valueType === "number" && (Number.isNaN(Number(value)) || Number(value) < 0)) rows[index] = `${def.label} needs a number of 0 or more.`;
  });
  return { name: name.trim() ? undefined : "Give the segment a name.", rows };
}

function toPayload(conditions: DraftCondition[]): SegmentCondition[] {
  return conditions.map((condition) => {
    const def = getAttributeDef(condition.attribute);
    return {
      attribute: condition.attribute,
      operator: condition.operator,
      value: def.valueType === "number" ? Number(condition.value) : condition.value.trim()
    };
  });
}

function nextColour(segments: SegmentRecord[]): string {
  const used = new Set(segments.map((s) => s.color));
  return SEGMENT_COLORS.find((c) => !used.has(c)) ?? SEGMENT_COLORS[segments.length % SEGMENT_COLORS.length];
}

type Props = {
  editing: SegmentRecord | null;
  segments: SegmentRecord[];
  onSaved: (record: SegmentRecord, status: SegmentStatus) => void | Promise<void>;
  onCancel: () => void;
  onDelete?: (record: SegmentRecord) => void;
};

/**
 * The prototype's segment builder, limited to the four GA4 attributes.
 * Saves through the existing segments API (POST /api/segments, PUT /api/segments/{id}).
 */
export const SegmentBuilder = /* @__PURE__ */ forwardRef<HTMLInputElement, Props>(function SegmentBuilder({ editing, segments, onSaved, onCancel, onDelete }, nameRef) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(SEGMENT_COLORS[0]);
  const [conditions, setConditions] = useState<DraftCondition[]>([newCondition()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showProblems, setShowProblems] = useState(false);

  // Load the segment being edited, or start a fresh one.
  useEffect(() => {
    setName(editing?.name ?? "");
    setColor(editing?.color || nextColour(segments));
    setConditions(
      editing?.conditions.length
        ? editing.conditions.map((c) => ({ attribute: c.attribute, operator: c.operator, value: String(c.value) }))
        : [newCondition()]
    );
    setError(null);
    setShowProblems(false);
    // segments only seeds the default colour for a new segment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const problems = problemsWith(name, conditions);
  const complete = Object.keys(problems.rows).length === 0;
  const payloadConditions = useMemo(() => (complete ? toPayload(conditions) : null), [complete, conditions]);
  const estimate = useAudienceEstimate(payloadConditions);
  const countryOptions = useCountryOptions();
  // Cities are narrowed to the country the segment already picks, if any.
  const countryScope = conditions.find((c) => c.attribute === "country" && c.operator === "=" && c.value.trim())?.value.trim() ?? null;

  function update(index: number, patch: Partial<DraftCondition>) {
    setConditions((list) =>
      list.map((condition, i) => {
        if (i !== index) return condition;
        if (patch.attribute && patch.attribute !== condition.attribute) return newCondition(patch.attribute);
        return { ...condition, ...patch };
      })
    );
  }

  async function save(status: SegmentStatus) {
    if (problems.name || !complete) {
      setShowProblems(true);
      setError(problems.name ?? Object.values(problems.rows)[0]);
      return;
    }
    setSaving(true);
    setError(null);
    const input = { name: name.trim(), color, status, conditions: toPayload(conditions) };
    try {
      const record = editing ? await updateSegment(editing.id, input) : await createSegment(input);
      await onSaved(record, status);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Unable to save segment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="tkp-grid tkp-grid-21">
      <section className="card page-impact-card tkp-card">
        <div className="page-impact-header">
          <div>
            <h2>{editing ? "Edit segment" : "New segment"}</h2>
            <p className="attribution-report-description">Combine conditions to define who is in this audience. Active segments apply across all reports.</p>
          </div>
        </div>

        <div className="tkp-form tkp-seg-head">
          <label>
            <span>Segment name</span>
            <input
              ref={nameRef}
              value={name}
              placeholder="e.g. Engaged mobile users"
              aria-invalid={showProblems && Boolean(problems.name)}
              className={showProblems && problems.name ? "is-error" : undefined}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="tkp-seg-colours" role="radiogroup" aria-label="Segment colour">
            <span>Colour</span>
            <div>
              {SEGMENT_COLORS.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={option === color}
                  aria-label={`Colour ${option}`}
                  className={option === color ? "is-on" : undefined}
                  style={{ background: option }}
                  onClick={() => setColor(option)}
                />
              ))}
            </div>
          </div>
        </div>

        <p className="tkp-seg-label">Include people where</p>
        <div className="tkp-conds">
          {conditions.map((condition, index) => {
            const def = getAttributeDef(condition.attribute);
            const rowProblem = showProblems ? problems.rows[index] : undefined;
            return (
              <div key={index} className="tkp-cond-wrap">
                <div className="tkp-cond">
                  <span className="tkp-cond-and">{index > 0 ? <Pill tone="navy">AND</Pill> : null}</span>
                  <select
                    aria-label="Condition attribute"
                    value={condition.attribute}
                    onChange={(e) => update(index, { attribute: e.target.value as SegmentConditionAttribute })}
                  >
                    {SEGMENT_ATTRIBUTES.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.value === "device_type" ? "Device type" : a.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Operator"
                    value={condition.operator}
                    onChange={(e) => update(index, { operator: e.target.value as SegmentConditionOperator })}
                  >
                    {def.operators.map((op) => (
                      <option key={op} value={op}>
                        {OPERATOR_TEXT[op]}
                      </option>
                    ))}
                  </select>
                  {condition.attribute === "country" ? (
                    <GeoCombobox
                      kind="country"
                      ariaLabel="Country"
                      value={condition.value}
                      onChange={(value) => update(index, { value })}
                      options={countryOptions}
                      invalid={Boolean(rowProblem)}
                      placeholder="Choose a country"
                    />
                  ) : condition.attribute === "city" ? (
                    <CityValue
                      value={condition.value}
                      onChange={(value) => update(index, { value })}
                      country={countryScope}
                      invalid={Boolean(rowProblem)}
                    />
                  ) : def.valueType === "select" ? (
                    <select aria-label="Value" value={condition.value} onChange={(e) => update(index, { value: e.target.value })}>
                      {def.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      aria-label="Value"
                      type={def.valueType === "number" ? "number" : "text"}
                      min={def.valueType === "number" ? 0 : undefined}
                      value={condition.value}
                      placeholder={def.placeholder}
                      aria-invalid={Boolean(rowProblem)}
                      className={rowProblem ? "is-error" : undefined}
                      onChange={(e) => update(index, { value: e.target.value })}
                    />
                  )}
                  <button
                    type="button"
                    className="tkp-icon-button"
                    aria-label="Remove condition"
                    disabled={conditions.length < 2}
                    onClick={() => setConditions((list) => list.filter((_, i) => i !== index))}
                  >
                    ✕
                  </button>
                </div>
                <small className={`tkp-cond-help${rowProblem ? " is-error" : ""}`}>{rowProblem ?? ATTRIBUTE_HELP[condition.attribute]}</small>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className="tkp-link-button tkp-cond-add"
          onClick={() => setConditions((list) => [...list, { ...newCondition("device_type"), value: "mobile" }])}
        >
          + Add condition
        </button>
        <p className="tkp-note">Segments can use the four attributes your GA4 export provides: sessions, device type, country and city.</p>

        {error ? (
          <p className="tkp-form-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="tkp-seg-actions">
          {editing && onDelete ? (
            <button type="button" className="tkp-link-button tkp-danger" onClick={() => onDelete(editing)} disabled={saving}>
              Delete segment
            </button>
          ) : null}
          <button type="button" className="tkp-link-button tkp-plain" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="secondary-button" onClick={() => save("draft")} disabled={saving}>
            Save draft
          </button>
          <button type="button" className="primary-button" onClick={() => save("active")} disabled={saving}>
            {saving ? "Saving…" : "Activate segment"}
          </button>
        </div>
      </section>

      <EstimateCard state={estimate} />
    </div>
  );
});

function EstimateCard({ state }: { state: ReturnType<typeof useAudienceEstimate> }) {
  return (
    <section className="card page-impact-card tkp-card tkp-estimate">
      <div className="page-impact-header">
        <div>
          <h2>Audience estimate</h2>
        </div>
      </div>
      {state.status === "ready" ? (
        <>
          <small>Estimated audience</small>
          <strong className="tkp-estimate-num">{state.estimate.users.toLocaleString("en-US")}</strong>
          <p className="tkp-muted">
            {state.estimate.totalUsers > 0 ? `${((state.estimate.users / state.estimate.totalUsers) * 100).toFixed(1)}% of all users` : "—"} in the last{" "}
            {state.estimate.days} days
          </p>
          <div className="tkp-share-bar tkp-estimate-bar">
            <i style={{ width: `${state.estimate.totalUsers > 0 ? Math.min(100, (state.estimate.users / state.estimate.totalUsers) * 100) : 0}%` }} />
          </div>
          {state.estimate.users < 1000 ? (
            <div className="tkp-sample-banner tkp-estimate-warn">
              <div>
                <b>Small segment</b>
                <p>Very few users match, so results for this segment may be less reliable. Consider removing a condition.</p>
              </div>
            </div>
          ) : null}
          <p className="tkp-note">Source: GA4 via BigQuery</p>
        </>
      ) : state.status === "unavailable" ? (
        <>
          <small>Estimated audience</small>
          <strong className="tkp-estimate-num tkp-muted">Not available yet</strong>
          <p className="tkp-note">
            Waiting on <code>POST /api/segments/estimate</code>. Once it exists, this shows how many users match as you edit.
          </p>
        </>
      ) : state.status === "incomplete" ? (
        <p className="tkp-muted">Fill in every condition to see an estimate.</p>
      ) : state.status === "error" ? (
        <p className="tkp-form-error">{state.message}</p>
      ) : (
        <p className="tkp-muted">Estimating…</p>
      )}
    </section>
  );
}

function CityValue({
  value,
  onChange,
  country,
  invalid
}: {
  value: string;
  onChange: (value: string) => void;
  country: string | null;
  invalid: boolean;
}) {
  const [search, setSearch] = useState("");
  const options: GeoOptions = useCityOptions(country, search);
  return (
    <GeoCombobox
      kind="city"
      ariaLabel="City"
      value={value}
      onChange={onChange}
      options={options}
      onSearch={setSearch}
      invalid={invalid}
      placeholder={country ? `Choose a city in ${country}` : "Choose a city"}
    />
  );
}
