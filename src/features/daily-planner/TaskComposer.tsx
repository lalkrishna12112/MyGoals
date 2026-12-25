import { useState } from "react";
import { Plus } from "lucide-react";
import { LIFE_PILLARS, type LifePillar } from "./types";
import { TaskDraftSchema, type TaskDraftInput } from "./validation";

type Props = {
  today: string;
  onCreate: (draft: TaskDraftInput) => Promise<void>;
};

export function TaskComposer({ today, onCreate }: Props) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pillar, setPillar] = useState<LifePillar>("Career");
  const [minutes, setMinutes] = useState("10");
  const [scheduledDate, setScheduledDate] = useState(today);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = TaskDraftSchema.safeParse({
      title,
      description,
      pillar,
      estimatedMinutes: minutes,
      scheduledDate,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the mission details.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onCreate(parsed.data);
      setTitle("");
      setDescription("");
      setMinutes("10");
      setScheduledDate(today);
      setOpen(false);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not add this mission.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (!open)
    return (
      <button className="add-mission-button" onClick={() => setOpen(true)}>
        <Plus size={19} />
        Add a mission
      </button>
    );

  return (
    <section className="composer panel" aria-labelledby="composer-title">
      <div className="section-heading">
        <div>
          <span className="eyebrow">YOUR PLAN</span>
          <h2 id="composer-title">Add a mission</h2>
        </div>
        <button aria-label="Close form" onClick={() => setOpen(false)}>
          ×
        </button>
      </div>
      <form onSubmit={(event) => void submit(event)}>
        <label>
          What would you like to do?
          <input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={100}
            placeholder="A small, specific action"
            required
          />
        </label>
        <label>
          Details <span className="optional">(optional)</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={300}
            rows={2}
            placeholder="Make the next step clear"
          />
        </label>
        <div className="form-row">
          <label>
            Life pillar
            <select
              value={pillar}
              onChange={(event) => setPillar(event.target.value as LifePillar)}
            >
              {LIFE_PILLARS.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            Minutes
            <input
              type="number"
              min={5}
              max={120}
              step={1}
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
              required
            />
          </label>
        </div>
        <label>
          Scheduled date
          <input
            type="date"
            value={scheduledDate}
            onChange={(event) => setScheduledDate(event.target.value)}
            required
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="mission-actions">
          <button className="primary" disabled={saving}>
            {saving ? "Adding…" : "Add mission"}
          </button>
          <button type="button" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
