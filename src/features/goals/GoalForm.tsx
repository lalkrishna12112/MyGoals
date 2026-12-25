import { useState } from "react";
import { GoalInputSchema } from "./validation";
import type { Goal, GoalInput, PillarRecord } from "./model";

type Props = {
  pillars: PillarRecord[];
  initial?: Goal;
  onSave: (input: GoalInput) => Promise<void>;
  onCancel?: () => void;
};

export function GoalForm({ pillars, initial, onSave, onCancel }: Props) {
  const [pillarId, setPillarId] = useState(
    initial?.pillarId ?? pillars[0]?.id ?? "",
  );
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [priority, setPriority] = useState(String(initial?.priority ?? 3));
  const [targetDate, setTargetDate] = useState(initial?.targetDate ?? "");
  const [targetValue, setTargetValue] = useState(
    initial?.targetValue?.toString() ?? "",
  );
  const [progressValue, setProgressValue] = useState(
    initial?.progressValue?.toString() ?? "",
  );
  const [targetUnit, setTargetUnit] = useState(initial?.targetUnit ?? "");
  const [nextAction, setNextAction] = useState(initial?.nextAction ?? "");
  const [nextActionMinutes, setNextActionMinutes] = useState(
    String(initial?.nextActionMinutes ?? 10),
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = GoalInputSchema.safeParse({
      pillarId,
      title,
      description,
      priority: Number(priority),
      targetDate: targetDate || null,
      targetValue: targetValue === "" ? null : Number(targetValue),
      progressValue: progressValue === "" ? null : Number(progressValue),
      targetUnit: targetUnit.trim() || null,
      nextAction,
      nextActionMinutes: Number(nextActionMinutes),
      notes,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the goal details.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(parsed.data);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not save this goal.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="goal-form-panel panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">LONG-TERM DIRECTION</span>
          <h2>{initial ? "Edit goal" : "Create a goal"}</h2>
        </div>
      </div>
      <form onSubmit={(event) => void submit(event)}>
        <label>
          Goal title
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={100}
            required
            placeholder="A meaningful outcome"
          />
        </label>
        <label>
          Life pillar
          <select
            value={pillarId}
            onChange={(event) => setPillarId(event.target.value)}
            required
          >
            {pillars.map((pillar) => (
              <option key={pillar.id} value={pillar.id}>
                {pillar.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Why does this matter? <span className="optional">(optional)</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={500}
            rows={2}
          />
        </label>
        <div className="form-row">
          <label>
            Priority
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
            >
              {[1, 2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>
                  {value} ·{" "}
                  {value === 1 ? "lower" : value === 5 ? "higher" : "steady"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Target date <span className="optional">(optional)</span>
            <input
              type="date"
              value={targetDate}
              onChange={(event) => setTargetDate(event.target.value)}
            />
          </label>
        </div>
        <fieldset className="measure-fields">
          <legend>Optional measurable progress</legend>
          <div className="form-row">
            <label>
              Target value
              <input
                type="number"
                min="0.01"
                step="any"
                value={targetValue}
                onChange={(event) => setTargetValue(event.target.value)}
                placeholder="e.g. 12"
              />
            </label>
            <label>
              Current value
              <input
                type="number"
                min="0"
                step="any"
                value={progressValue}
                onChange={(event) => setProgressValue(event.target.value)}
                placeholder="e.g. 2"
              />
            </label>
          </div>
          <label>
            Unit
            <input
              value={targetUnit}
              onChange={(event) => setTargetUnit(event.target.value)}
              maxLength={24}
              placeholder="sessions, projects, INR…"
            />
          </label>
        </fieldset>
        <label>
          Next practical action <span className="optional">(optional)</span>
          <input
            value={nextAction}
            onChange={(event) => setNextAction(event.target.value)}
            maxLength={120}
            placeholder="This can be suggested as a daily mission"
          />
        </label>
        <label>
          Action duration in minutes
          <input
            type="number"
            min={5}
            max={120}
            value={nextActionMinutes}
            onChange={(event) => setNextActionMinutes(event.target.value)}
          />
        </label>
        <label>
          Private notes <span className="optional">(optional)</span>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={2000}
            rows={2}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="mission-actions">
          <button className="primary" disabled={saving}>
            {saving ? "Saving…" : initial ? "Save goal" : "Create goal"}
          </button>
          {onCancel && (
            <button type="button" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
