import { useState } from "react";
import { CalendarClock, Check, Pencil, RotateCcw, X } from "lucide-react";
import type { DailyMission } from "./types";

export type MissionEdit = Pick<
  DailyMission,
  "title" | "description" | "estimatedMinutes"
>;

type Props = {
  mission: DailyMission;
  saving: boolean;
  onComplete: () => void;
  onSkip: () => void;
  onRestore: () => void;
  onEdit: (edit: MissionEdit) => Promise<void>;
  onReschedule: (date: string) => Promise<void>;
};

export function MissionCard({
  mission,
  saving,
  onComplete,
  onSkip,
  onRestore,
  onEdit,
  onReschedule,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [title, setTitle] = useState(mission.title);
  const [description, setDescription] = useState(mission.description);
  const [minutes, setMinutes] = useState(String(mission.estimatedMinutes));
  const [newDate, setNewDate] = useState(mission.scheduledDate);
  const [error, setError] = useState("");

  async function saveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      await onEdit({ title, description, estimatedMinutes: Number(minutes) });
      setEditing(false);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not save this mission.",
      );
    }
  }

  async function saveDate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      await onReschedule(newDate);
      setRescheduling(false);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not reschedule this mission.",
      );
    }
  }

  return (
    <article
      className={`mission-card mission-card--${mission.status}`}
      aria-labelledby={`mission-${mission.id}`}
    >
      <div className="mission-card__topline">
        <span className="pillar-tag">{mission.pillar}</span>
        <span className="mission-duration">
          {mission.estimatedMinutes} min · Level {mission.difficulty}
        </span>
      </div>
      <h3 id={`mission-${mission.id}`}>{mission.title}</h3>
      {mission.description && <p>{mission.description}</p>}
      {mission.status === "completed" && (
        <p className="mission-state">Completed</p>
      )}
      {mission.status === "skipped" && (
        <p className="mission-state">Skipped · no progress lost</p>
      )}

      {editing && (
        <form
          className="mission-inline-form"
          onSubmit={(event) => void saveEdit(event)}
        >
          <label>
            Mission title
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={100}
              required
            />
          </label>
          <label>
            Short description
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={300}
              rows={2}
            />
          </label>
          <label>
            Estimated minutes
            <input
              type="number"
              min={5}
              max={120}
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
              required
            />
          </label>
          <div className="mission-actions">
            <button className="primary" disabled={saving}>
              Save changes
            </button>
            <button type="button" onClick={() => setEditing(false)}>
              <X size={17} />
              Cancel
            </button>
          </div>
        </form>
      )}

      {rescheduling && (
        <form
          className="mission-inline-form"
          onSubmit={(event) => void saveDate(event)}
        >
          <label>
            New date
            <input
              type="date"
              value={newDate}
              onChange={(event) => setNewDate(event.target.value)}
              required
            />
          </label>
          <div className="mission-actions">
            <button className="primary" disabled={saving}>
              Save date
            </button>
            <button type="button" onClick={() => setRescheduling(false)}>
              <X size={17} />
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="mission-actions">
        {mission.status !== "completed" && (
          <button className="primary" disabled={saving} onClick={onComplete}>
            <Check size={17} />
            {mission.status === "skipped" ? "Complete instead" : "Complete"}
          </button>
        )}
        {mission.status === "pending" && (
          <button disabled={saving} onClick={onSkip}>
            Skip
          </button>
        )}
        {mission.status === "skipped" && (
          <button disabled={saving} onClick={onRestore}>
            <RotateCcw size={17} />
            Restore
          </button>
        )}
        <button
          disabled={saving}
          onClick={() => {
            setEditing((current) => !current);
            setRescheduling(false);
          }}
          aria-label={`Edit ${mission.title}`}
        >
          <Pencil size={17} />
          Edit
        </button>
        <button
          disabled={saving}
          onClick={() => {
            setRescheduling((current) => !current);
            setEditing(false);
          }}
          aria-label={`Reschedule ${mission.title}`}
        >
          <CalendarClock size={17} />
          Reschedule
        </button>
      </div>
    </article>
  );
}
