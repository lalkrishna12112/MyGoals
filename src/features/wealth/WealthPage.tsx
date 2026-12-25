import { useCallback, useEffect, useState } from "react";
import { Screen } from "../../ui/Screen";
import type { Asset, FinancialEntry, Liability } from "./model";
import {
  addAsset,
  addFinancialEntry,
  addLiability,
  deleteWealthRecord,
  listAssets,
  listFinancialEntries,
  listLiabilities,
  monthlyFinancialSummary,
} from "./repository";
import {
  calculateMonthlySavings,
  calculateNetWorth,
  calculateSavingsRate,
} from "./wealth";

const money = (value: number, currency = "INR") =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(value);

export function WealthPage({ userId }: { userId: string }) {
  const [entries, setEntries] = useState<FinancialEntry[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [liabilities, setLiabilities] = useState<Liability[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [entryOpen, setEntryOpen] = useState(false);
  const [assetOpen, setAssetOpen] = useState(false);
  const [liabilityOpen, setLiabilityOpen] = useState(false);

  const refresh = useCallback(async () => {
    setError("");
    try {
      const [nextEntries, nextAssets, nextLiabilities] = await Promise.all([
        listFinancialEntries(userId),
        listAssets(userId),
        listLiabilities(userId),
      ]);
      setEntries(nextEntries);
      setAssets(nextAssets);
      setLiabilities(nextLiabilities);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not open wealth records.",
      );
    } finally {
      setLoading(false);
    }
  }, [userId]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const month = new Date().toISOString().slice(0, 7);
  const monthly = monthlyFinancialSummary(entries, month);
  const monthlySavings = calculateMonthlySavings(
    monthly.income,
    monthly.expenses,
  );
  const savingsRate = calculateSavingsRate(monthly.income, monthlySavings);
  const assetTotal = assets.reduce((sum, item) => sum + item.currentValue, 0);
  const liabilityTotal = liabilities.reduce(
    (sum, item) => sum + item.currentBalance,
    0,
  );
  const netWorth = calculateNetWorth(assetTotal, liabilityTotal);

  async function remove(kind: "entry" | "asset" | "liability", id: string) {
    setError("");
    try {
      await deleteWealthRecord(userId, kind, id);
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not remove this record.",
      );
    }
  }

  if (loading)
    return (
      <Screen title="Wealth">
        <div className="loading-panel" role="status">
          Loading wealth records…
        </div>
      </Screen>
    );

  return (
    <Screen title="Wealth">
      <p className="page-lede">
        Manual estimates only. No bank credentials or personalized investment
        instructions.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section className="metric-grid">
        <article className="metric-card panel">
          <span>Net worth</span>
          <strong>{money(netWorth)}</strong>
          <small>assets minus liabilities</small>
        </article>
        <article className="metric-card panel">
          <span>Monthly savings</span>
          <strong>{money(monthlySavings)}</strong>
          <small>income minus expenses</small>
        </article>
        <article className="metric-card panel">
          <span>Savings rate</span>
          <strong>{savingsRate === null ? "—" : `${savingsRate}%`}</strong>
          <small>
            {monthly.income > 0 ? "for this month" : "add income to calculate"}
          </small>
        </article>
        <article className="metric-card panel">
          <span>Assets / liabilities</span>
          <strong>{money(assetTotal)}</strong>
          <small>{money(liabilityTotal)} liabilities</small>
        </article>
      </section>

      <section className="wealth-section panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">MONTHLY CASH FLOW</span>
            <h2>Income and expenses</h2>
          </div>
          <button
            className="secondary-button"
            onClick={() => setEntryOpen((open) => !open)}
          >
            {entryOpen ? "Close" : "Add record"}
          </button>
        </div>
        {entryOpen && (
          <FinancialEntryForm
            onSave={async (input) => {
              await addFinancialEntry(userId, input);
              setEntryOpen(false);
              await refresh();
            }}
          />
        )}
        {entries.length === 0 ? (
          <div className="empty-panel">
            <h3>No cash-flow records</h3>
            <p>Add income or expenses to see a simple monthly picture.</p>
          </div>
        ) : (
          <ul className="wealth-list">
            {entries.map((entry) => (
              <li key={entry.id}>
                <div>
                  <strong>{entry.entryType}</strong>
                  <span>
                    {entry.category || entry.description || "Personal record"}
                  </span>
                  <small>{entry.occurredOn}</small>
                </div>
                <div>
                  <strong>{money(entry.amount, entry.currency)}</strong>
                  <button
                    aria-label={`Delete ${entry.entryType} record`}
                    onClick={() => void remove("entry", entry.id)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="wealth-section panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">VALUATIONS</span>
            <h2>Assets</h2>
          </div>
          <button
            className="secondary-button"
            onClick={() => setAssetOpen((open) => !open)}
          >
            {assetOpen ? "Close" : "Add asset"}
          </button>
        </div>
        {assetOpen && (
          <AssetForm
            onSave={async (input) => {
              await addAsset(userId, input);
              setAssetOpen(false);
              await refresh();
            }}
          />
        )}
        {assets.length === 0 ? (
          <p className="supporting-copy">No asset values entered.</p>
        ) : (
          <ul className="wealth-list">
            {assets.map((asset) => (
              <li key={asset.id}>
                <div>
                  <strong>{asset.name}</strong>
                  <span>{asset.assetType}</span>
                  <small>{asset.valuedOn ?? "No valuation date"}</small>
                </div>
                <div>
                  <strong>{money(asset.currentValue, asset.currency)}</strong>
                  <button onClick={() => void remove("asset", asset.id)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="wealth-section panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">OUTSTANDING BALANCES</span>
            <h2>Liabilities</h2>
          </div>
          <button
            className="secondary-button"
            onClick={() => setLiabilityOpen((open) => !open)}
          >
            {liabilityOpen ? "Close" : "Add liability"}
          </button>
        </div>
        {liabilityOpen && (
          <LiabilityForm
            onSave={async (input) => {
              await addLiability(userId, input);
              setLiabilityOpen(false);
              await refresh();
            }}
          />
        )}
        {liabilities.length === 0 ? (
          <p className="supporting-copy">No liability balances entered.</p>
        ) : (
          <ul className="wealth-list">
            {liabilities.map((liability) => (
              <li key={liability.id}>
                <div>
                  <strong>{liability.name}</strong>
                  <span>{liability.liabilityType}</span>
                  <small>{liability.valuedOn ?? "No valuation date"}</small>
                </div>
                <div>
                  <strong>
                    {money(liability.currentBalance, liability.currency)}
                  </strong>
                  <button
                    onClick={() => void remove("liability", liability.id)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Screen>
  );
}

function FinancialEntryForm({
  onSave,
}: {
  onSave: (input: unknown) => Promise<void>;
}) {
  const [entryType, setEntryType] = useState("expense");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [occurredOn, setOccurredOn] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [error, setError] = useState("");
  return (
    <form
      className="wealth-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        try {
          await onSave({
            entryType,
            amount,
            currency,
            category,
            description,
            occurredOn,
          });
        } catch (reason) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Could not save the record.",
          );
        }
      }}
    >
      <div className="form-row">
        <label>
          Type
          <select
            value={entryType}
            onChange={(event) => setEntryType(event.target.value)}
          >
            <option>income</option>
            <option>expense</option>
            <option>savings</option>
            <option>investment</option>
          </select>
        </label>
        <label>
          Amount
          <input
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
        </label>
      </div>
      <div className="form-row">
        <label>
          Currency
          <input
            value={currency}
            maxLength={3}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
          />
        </label>
        <label>
          Date
          <input
            type="date"
            value={occurredOn}
            onChange={(event) => setOccurredOn(event.target.value)}
            required
          />
        </label>
      </div>
      <label>
        Category
        <input
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          maxLength={60}
        />
      </label>
      <label>
        Description
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={300}
          rows={2}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="primary">Save record</button>
    </form>
  );
}

function AssetForm({ onSave }: { onSave: (input: unknown) => Promise<void> }) {
  const [name, setName] = useState("");
  const [assetType, setAssetType] = useState("cash");
  const [value, setValue] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [valuedOn, setValuedOn] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="wealth-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        try {
          await onSave({ name, assetType, value, currency, valuedOn, notes });
        } catch (reason) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Could not save the asset.",
          );
        }
      }}
    >
      <label>
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
      </label>
      <div className="form-row">
        <label>
          Type
          <select
            value={assetType}
            onChange={(event) => setAssetType(event.target.value)}
          >
            <option>cash</option>
            <option>property</option>
            <option>investment</option>
            <option>business</option>
            <option>other</option>
          </select>
        </label>
        <label>
          Value
          <input
            type="number"
            min="0"
            step="0.01"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            required
          />
        </label>
      </div>
      <div className="form-row">
        <label>
          Currency
          <input
            value={currency}
            maxLength={3}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
          />
        </label>
        <label>
          Valuation date
          <input
            type="date"
            value={valuedOn}
            onChange={(event) => setValuedOn(event.target.value)}
            required
          />
        </label>
      </div>
      <label>
        Notes
        <textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={500}
          rows={2}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="primary">Save asset</button>
    </form>
  );
}

function LiabilityForm({
  onSave,
}: {
  onSave: (input: unknown) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [liabilityType, setLiabilityType] = useState("loan");
  const [balance, setBalance] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [valuedOn, setValuedOn] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="wealth-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        try {
          await onSave({
            name,
            liabilityType,
            balance,
            currency,
            valuedOn,
            notes,
          });
        } catch (reason) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Could not save the liability.",
          );
        }
      }}
    >
      <label>
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
      </label>
      <div className="form-row">
        <label>
          Type
          <select
            value={liabilityType}
            onChange={(event) => setLiabilityType(event.target.value)}
          >
            <option>loan</option>
            <option>credit</option>
            <option>mortgage</option>
            <option>other</option>
          </select>
        </label>
        <label>
          Balance
          <input
            type="number"
            min="0"
            step="0.01"
            value={balance}
            onChange={(event) => setBalance(event.target.value)}
            required
          />
        </label>
      </div>
      <div className="form-row">
        <label>
          Currency
          <input
            value={currency}
            maxLength={3}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
          />
        </label>
        <label>
          Valuation date
          <input
            type="date"
            value={valuedOn}
            onChange={(event) => setValuedOn(event.target.value)}
            required
          />
        </label>
      </div>
      <label>
        Notes
        <textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={500}
          rows={2}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="primary">Save liability</button>
    </form>
  );
}
