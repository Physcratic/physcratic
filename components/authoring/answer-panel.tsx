"use client";
import { BlocksEditor, Field, inputClass, NumberInput } from "./editor-fields";
import type { EditorDraft } from "@/lib/problem-authoring-editor";
type Entry = EditorDraft["privateParts"][number];
/** A line the checker reads: a symbol, != and a number. Test values where the symbol equals that number are skipped. */
export const EXCLUSION_EXAMPLE = "x != 0";
export function AnswerPanel({
  entry,
  mode,
  onChange,
  onMode,
  compact = false,
  boxOwns = false,
  solutionElsewhere = false,
  hintsElsewhere = false,
  manualLabel,
  placeholder,
}: {
  compact?: boolean;
  /** Simple's answer box owns the expected value, units, expected expression and symbols, so they are not edited here. */
  boxOwns?: boolean;
  /** Simple edits the worked solution in its own field, so it is not shown here. */
  solutionElsewhere?: boolean;
  /** Simple edits the hints on another step, so they are not shown here. */
  hintsElsewhere?: boolean;
  manualLabel?: string;
  /** Shown as the choice while no answer type has been picked. */
  placeholder?: string;
  entry: Entry;
  mode: "numeric" | "expression" | "manual";
  onChange: (entry: Entry) => void;
  onMode: (mode: "numeric" | "expression" | "manual") => void;
}) {
  const key = entry.key;
  const explanationFields = <>
      {!hintsElsewhere && <BlocksEditor
        scope="solution"
        label="Hints"
        tone="hint"
        blocks={entry.hints}
        onChange={(hints) => onChange({ ...entry, hints })}
      />}
      {!solutionElsewhere && <BlocksEditor
        scope="solution"
        label="Worked solution"
        tone="solution"
        blocks={entry.solution}
        onChange={(solution) => onChange({ ...entry, solution })}
      />}
  </>;
  return (
    <div className="space-y-6">
      <Field label="Answer type">
        {(id) => (
          <select
            id={id}
            className={inputClass}
            value={placeholder ? "" : mode}
            onChange={(e) => onMode(e.target.value as typeof mode)}
          >
            {placeholder && <option value="" disabled>{placeholder}</option>}
            <option value="manual">{manualLabel ?? "Manual / ungraded"}</option>
            <option value="numeric">Numeric with units</option>
            <option value="expression">Expression</option>
          </select>
        )}
      </Field>
      {key?.kind === "numeric" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["value", "Expected value"],
              ["absTol", "Absolute tolerance"],
              ["relTol", "Relative tolerance"],
            ] as const
          ).filter(([name]) => !(boxOwns && name === "value")).map(([name, label]) => (
            <Field key={name} label={label}>
              {(id) => (
                <NumberInput
                  id={id}
                  value={key[name]}
                  nonnegative={name !== "value"}
                  onValue={(value) =>
                    onChange({ ...entry, key: { ...key, [name]: value } })
                  }
                />
              )}
            </Field>
          ))}
          {!boxOwns && <Field label="Units">
            {(id) => (
              <input
                id={id}
                className={inputClass}
                maxLength={80}
                value={key.units}
                onChange={(e) =>
                  onChange({ ...entry, key: { ...key, units: e.target.value } })
                }
              />
            )}
          </Field>}
        </div>
      )}
      {key?.kind === "expression" && (
        <div className="space-y-5">
          {!boxOwns && <Field
            label="Expected expression"
          >
            {(id) => (
              <input
                id={id}
                className={inputClass}
                value={key.expected}
                maxLength={180}
                onChange={(e) =>
                  onChange({
                    ...entry,
                    key: { ...key, expected: e.target.value },
                  })
                }
              />
            )}
          </Field>}
          <Field label="Angle convention">
            {(id) => (
              <select
                id={id}
                className={inputClass}
                value={key.angleUnit}
                onChange={(e) =>
                  onChange({
                    ...entry,
                    key: {
                      ...key,
                      angleUnit: e.target.value as "radians" | "degrees",
                    },
                  })
                }
              >
                <option value="radians">Radians</option>
                <option value="degrees">Degrees</option>
              </select>
            )}
          </Field>
          {key.variables.map((variable, index) => (
            <fieldset key={index} className="space-y-3 rounded-md border p-3">
              <legend className="px-1 text-sm font-medium">
                Variable {index + 1}, real
              </legend>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Symbol" help={boxOwns ? "Set by the final answer above." : undefined}>
                  {(id) => (
                    <input
                      id={id}
                      className={inputClass}
                      maxLength={32}
                      readOnly={boxOwns || undefined}
                      value={variable.name}
                      onChange={(e) =>
                        onChange({
                          ...entry,
                          key: {
                            ...key,
                            variables: key.variables.map((v, i) =>
                              i === index ? { ...v, name: e.target.value } : v,
                            ),
                          },
                        })
                      }
                    />
                  )}
                </Field>
                {(["min", "max"] as const).map((name) => (
                  <Field
                    key={name}
                    label={
                      name === "min"
                        ? "Minimum (optional)"
                        : "Maximum (optional)"
                    }
                  >
                    {(id) => (
                      <NumberInput
                        id={id}
                        value={variable[name]}
                        onValue={(value) =>
                          onChange({
                            ...entry,
                            key: {
                              ...key,
                              variables: key.variables.map((v, i) =>
                                i === index
                                  ? { ...v, [name]: value ?? undefined }
                                  : v,
                              ),
                            },
                          })
                        }
                      />
                    )}
                  </Field>
                ))}
              </div>
              <div className="flex flex-wrap gap-4">
                {(["positive", "nonnegative", "nonzero"] as const).map(
                  (assumption) => (
                    <label
                      key={assumption}
                      className="flex min-h-11 items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={variable.assumptions.includes(assumption)}
                        onChange={(e) =>
                          onChange({
                            ...entry,
                            key: {
                              ...key,
                              variables: key.variables.map((v, i) =>
                                i === index
                                  ? {
                                      ...v,
                                      assumptions: e.target.checked
                                        ? [...v.assumptions, assumption]
                                        : v.assumptions.filter(
                                            (a) => a !== assumption,
                                          ),
                                    }
                                  : v,
                              ),
                            },
                          })
                        }
                      />
                      {assumption}
                    </label>
                  ),
                )}
              </div>
              {!boxOwns && <button
                type="button"
                className="min-h-11 text-sm underline"
                onClick={() =>
                  onChange({
                    ...entry,
                    key: {
                      ...key,
                      variables: key.variables.filter((_, i) => i !== index),
                    },
                  })
                }
              >
                Remove variable {index + 1}
              </button>}
            </fieldset>
          ))}
          {!boxOwns && <button
            type="button"
            disabled={key.variables.length >= 20}
            className="min-h-11 text-sm underline"
            onClick={() =>
              onChange({
                ...entry,
                key: {
                  ...key,
                  variables: [
                    ...key.variables,
                    { name: "", domain: "real", assumptions: [] },
                  ],
                },
              })
            }
          >
            + Add variable
          </button>}
          <Field
            label="Values to leave out"
            help={`One per line, for example ${EXCLUSION_EXAMPLE}`}
          >
            {(id) => (
              <textarea
                id={id}
                className={inputClass}
                rows={2}
                value={key.exclusions.join("\n")}
                onChange={(e) =>
                  onChange({
                    ...entry,
                    key: {
                      ...key,
                      exclusions: e.target.value
                        ? e.target.value.split("\n")
                        : [],
                    },
                  })
                }
              />
            )}
          </Field>
        </div>
      )}
      {compact ? <details className="rounded-lg border p-4"><summary className="min-h-11 cursor-pointer text-sm font-medium">Optional hints and worked solution</summary><div className="space-y-5 pt-4">{explanationFields}</div></details> : explanationFields}
    </div>
  );
}
