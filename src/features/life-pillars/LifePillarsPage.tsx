import { useCallback, useEffect, useState } from "react";
import { Screen } from "../../ui/Screen";
import type { LifePillarLog, LifePillarLogType } from "./model";
import {
  createLifePillarLog,
  deleteLifePillarLog,
  listLifePillarLogs,
} from "./repository";

const modules: Array<{
  type: LifePillarLogType;
  title: string;
  description: string;
}> = [
  {
    type: "career",
    title: "Career",
    description:
      "Skills, learning, portfolio, interviews and career reflection.",
  },
  {
    type: "business",
    title: "Business",
    description:
      "Ideas, customer interviews, validation experiments and launch work.",
  },
  {
    type: "health",
    title: "Health",
    description:
      "Walking, exercise, mobility and recovery reflections—not medical advice.",
  },
  {
    type: "communication",
    title: "Communication",
    description:
      "Speaking practice, confidence and practical English-learning notes.",
  },
  {
    type: "relationships",
    title: "Relationships",
    description:
      "Private family and friend intentions; keep details about other people minimal.",
  },
  {
    type: "travel",
    title: "Travel",
    description: "Destinations, target dates, notes and savings targets.",
  },
];

export function LifePillarsPage({ userId }: { userId: string }) {
  const [selected, setSelected] = useState<LifePillarLogType>("career");
  const [records, setRecords] = useState<LifePillarLog[]>([]);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [occurredOn, setOccurredOn] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [minutes, setMinutes] = useState("");
  const [amount, setAmount] = useState("");
  const [confidence, setConfidence] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try {
      setRecords(await listLifePillarLogs(userId, selected));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not load these records.",
      );
    }
  }, [selected, userId]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      await createLifePillarLog(userId, selected, {
        title,
        details,
        occurredOn,
        minutes: minutes ? Number(minutes) : null,
        targetAmount: amount ? Number(amount) : null,
        confidence: confidence ? Number(confidence) : null,
        status: "active",
      });
      setTitle("");
      setDetails("");
      setMinutes("");
      setAmount("");
      setConfidence("");
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not save this record.",
      );
    }
  }

  const module = modules.find((item) => item.type === selected)!;
  return (
    <Screen title="Life pillars">
      <p className="page-lede">
        Keep optional records simple and private. These modules do not replace
        the daily task tracker.
      </p>
      <div className="life-module-tabs" role="tablist">
        {modules.map((item) => (
          <button
            key={item.type}
            role="tab"
            aria-selected={selected === item.type}
            className={selected === item.type ? "is-selected" : ""}
            onClick={() => setSelected(item.type)}
          >
            {item.title}
          </button>
        ))}
      </div>
      <section className="panel life-module-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">OPTIONAL MODULE</span>
            <h2>{module.title}</h2>
          </div>
        </div>
        <p>{module.description}</p>
        <form
          className="life-module-form"
          onSubmit={(event) => void save(event)}
        >
          <label>
            Title / milestone
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              required
            />
          </label>
          <label>
            Details
            <textarea
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              maxLength={1000}
              rows={3}
            />
          </label>
          <div className="form-row">
            <label>
              Date
              <input
                type="date"
                value={occurredOn}
                onChange={(event) => setOccurredOn(event.target.value)}
                required
              />
            </label>
            {selected === "health" ||
            selected === "communication" ||
            selected === "career" ? (
              <label>
                Minutes
                <input
                  type="number"
                  min="1"
                  max="600"
                  value={minutes}
                  onChange={(event) => setMinutes(event.target.value)}
                />
              </label>
            ) : selected === "travel" ? (
              <label>
                Target amount
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </label>
            ) : (
              <label>
                Confidence <span className="optional">(1–5)</span>
                <input
                  type="number"
                  min="1"
                  max="5"
                  value={confidence}
                  onChange={(event) => setConfidence(event.target.value)}
                />
              </label>
            )}
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="primary">Save record</button>
        </form>
      </section>
      <section className="life-record-history">
        <div className="section-heading">
          <div>
            <span className="eyebrow">HISTORY</span>
            <h2>{module.title} records</h2>
          </div>
        </div>
        {records.length === 0 ? (
          <div className="empty-panel">
            <h3>No records yet</h3>
            <p>
              This module is optional. Add only what helps you move forward.
            </p>
          </div>
        ) : (
          <ul className="wealth-list">
            {records.map((record) => (
              <li key={record.id}>
                <div>
                  <strong>{record.title}</strong>
                  {record.details && <span>{record.details}</span>}
                  <small>
                    {record.occurredOn}
                    {record.minutes ? ` · ${record.minutes} min` : ""}
                    {record.targetAmount !== null
                      ? ` · target ${record.targetAmount}`
                      : ""}
                    {record.confidence !== null
                      ? ` · confidence ${record.confidence}/5`
                      : ""}
                  </small>
                </div>
                <button
                  onClick={() =>
                    void deleteLifePillarLog(userId, record.id).then(refresh)
                  }
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Screen>
  );
}
