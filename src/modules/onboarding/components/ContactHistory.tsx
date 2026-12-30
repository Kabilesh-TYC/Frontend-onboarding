import { useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Alert, Button, Checkbox, Drawer, Empty, Spin } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { formatContact, formatDateTime, loadErrorText } from "../format";
import { optionLabel } from "../meta";
import { airportAnswersQuery } from "../queries/airports";
import { answerSetVsPreviousQuery } from "../queries/answerSets";
import type { AnswerSet, AnswerSetListItem, Contact, Meta } from "../types";
import ActionModal from "./ActionModal";

/**
 * The contact changes of an airport: each confirmed answer version against the one before it (PRD API §11.3
 * `compareTo=previous`), newest first, with only the contact categories that changed, as a side-by-side diff. Read
 * when the drawer opens, with the airport's current contacts.
 *
 * With `canRestore` (B83) every contact a version removed (Before) or added (After) has a checkbox, unless the airport
 * has it now; the same contact ticked in two versions is one pick. "Restore selected" shows each touched category's
 * current contacts, ticked to keep (untick to drop), then the picked ones added after them, and saves the result as a
 * new confirmed version through §11.9 POST /airports/{id}/answer-sets (only the touched categories are sent;
 * everything else is copied from the current answers).
 */

type Version = {
  set: AnswerSetListItem;
  first: boolean;
  changes: { category: string; before: Contact[]; after: Contact[] }[];
};

/** One row of a side-by-side diff; an empty side is null. */
type DiffRow = { before: Contact | null; after: Contact | null };

type Side = "before" | "after";

/** A ticked contact from the history, to add to its category's current contacts. */
type HistoryPick = { category: string; contact: Contact };

/** The fields a contact is sent with (§11.1 ContactInput). */
type ContactInput = Pick<Contact, "organizationName" | "contactPerson" | "email" | "phone">;

/** The most contacts a category holds (§11.4). */
const MAX_CONTACTS = 160;

const toInput = ({ organizationName, contactPerson, email, phone }: Contact): ContactInput => ({
  organizationName,
  contactPerson,
  email,
  phone,
});

/**
 * The rows of one category: the contacts kept on both sides first, then each removed contact beside an added one (a
 * replacement reads across the row), the rest alone on their side.
 */
const diffRows = (before: Contact[], after: Contact[]): DiffRow[] => {
  const was = new Set(before.map(formatContact));
  const now = new Set(after.map(formatContact));
  const removed = before.filter((contact) => !now.has(formatContact(contact)));
  const added = after.filter((contact) => !was.has(formatContact(contact)));
  const kept = before
    .filter((contact) => now.has(formatContact(contact)))
    .map((contact) => ({ before: contact, after: contact }));
  const changed = Array.from({ length: Math.max(removed.length, added.length) }, (_, index) => ({
    before: removed[index] ?? null,
    after: added[index] ?? null,
  }));
  return [...kept, ...changed];
};

/** A contact in its category, by what it says: the same contact in two versions is one pick. */
const pickKey = (category: string, contact: Contact) => `${category}|${formatContact(contact)}`;

/**
 * One side of a row: red when it left, green when it came, plain when kept, a hatched blank when nothing is there; a
 * checkbox on a contact that can be restored.
 */
const Cell = ({
  contact,
  kept,
  side,
  checked,
  onCheck,
}: {
  contact: Contact | null;
  kept: boolean;
  side: Side;
  checked: boolean;
  onCheck: ((checked: boolean) => void) | null;
}) => {
  if (contact === null) {
    return (
      <div className="bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(241_245_249)_6px_7px)] bg-slate-50/60" />
    );
  }
  const style = kept ? "text-slate-600" : side === "before" ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800";
  const text = <span className="min-w-0 break-all">{formatContact(contact)}</span>;
  if (kept || !onCheck) return <div className={`px-3 py-1.5 ${style}`}>{text}</div>;
  return (
    <label className={`flex cursor-pointer items-start gap-2 px-3 py-1.5 ${style}`}>
      <Checkbox
        checked={checked}
        onChange={(event) => onCheck(event.target.checked)}
        aria-label="Restore this contact"
      />
      {text}
    </label>
  );
};

/** One contact category: its name, then the Before and After columns row by row. */
const CategoryDiff = ({
  label,
  rows,
  first,
  isPicked,
  onPick,
}: {
  label: string;
  rows: DiffRow[];
  first: boolean;
  isPicked: (contact: Contact) => boolean;
  /** Null when nothing here can be ticked; else whether a contact can be (not one the airport has now). */
  onPick: { can: (contact: Contact) => boolean; set: (contact: Contact, checked: boolean) => void } | null;
}) => (
  <div className="overflow-hidden rounded-lg border border-slate-200 text-sm">
    <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700">{label}</div>
    <div className="grid grid-cols-2 divide-x divide-slate-200 border-b border-slate-100 text-xs text-slate-400">
      <div className="px-3 py-1">{first ? "Before (nothing yet)" : "Before"}</div>
      <div className="px-3 py-1">After</div>
    </div>
    <div className="divide-y divide-slate-100">
      {rows.map((row, index) => {
        const kept = row.before !== null && row.before === row.after;
        return (
          <div key={index} className="grid grid-cols-2 divide-x divide-slate-200">
            {(["before", "after"] as const).map((side) => {
              const contact = row[side];
              const can = contact !== null && onPick !== null && onPick.can(contact);
              return (
                <Cell
                  key={side}
                  contact={contact}
                  kept={kept}
                  side={side}
                  checked={contact !== null && isPicked(contact)}
                  onCheck={can && contact ? (checked) => onPick.set(contact, checked) : null}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  </div>
);

type Props = {
  open: boolean;
  onClose: () => void;
  airportId: string;
  answerSets: AnswerSetListItem[];
  meta: Meta | null;
  /** `answers.edit` on a live airport: the checkboxes and "Restore selected". */
  canRestore: boolean;
  /** After a restore: the page reloads (and with it the answer sets this drawer reads). */
  onRestored: () => void;
};

/** One confirmed version's contact changes against the version before it (all its contacts for the first one). */
const versionOf = (set: AnswerSetListItem, data: AnswerSet): Version => {
  const first = !data.comparison?.againstAnswerSetId;
  const changes = first
    ? Object.entries(
        data.contacts.reduce<Record<string, Contact[]>>((byCategory, contact) => {
          (byCategory[contact.category] ??= []).push(contact);
          return byCategory;
        }, {}),
      ).map(([category, after]) => ({ category, before: [], after }))
    : (data.comparison?.contacts ?? [])
        .filter((row) => row.changed)
        .map((row) => ({ category: row.category, before: row.current, after: row.received }));
  return { set, first, changes };
};

export default function ContactHistory({ open, onClose, airportId, answerSets, meta, canRestore, onRestored }: Props) {
  const [picks, setPicks] = useState<Map<string, HistoryPick>>(new Map());
  // The confirm step: per touched category, the current contacts kept (by pickKey); all of them to start with.
  const [keeping, setKeeping] = useState<Set<string> | null>(null);

  const confirmed = answerSets
    .filter((set) => set.status === "confirmed" && set.versionNumber !== null)
    .sort((a, b) => (b.versionNumber ?? 0) - (a.versionNumber ?? 0));
  // Read while the drawer is open: the airport's current answers and each confirmed version against the one before.
  const currentResult = useQuery({ ...airportAnswersQuery(airportId), enabled: open });
  const versionResults = useQueries({
    queries: confirmed.map((set) => ({ ...answerSetVsPreviousQuery(set.id), enabled: open })),
  });
  const current = currentResult.data ?? null;
  const error = loadErrorText(currentResult.error, ...versionResults.map((result) => result.error));
  const loadedSets = versionResults.map((result) => result.data);
  const versions: Version[] | null =
    currentResult.isSuccess && loadedSets.every((data): data is AnswerSet => data !== undefined)
      ? loadedSets.map((data, index) => versionOf(confirmed[index], data))
      : null;

  // Another current version loaded (another admin's save): the ticks were made against the old one, so they go.
  const currentId = current?.id ?? null;
  const [picksFor, setPicksFor] = useState(currentId);
  if (picksFor !== currentId) {
    setPicksFor(currentId);
    setPicks(new Map());
    setKeeping(null);
  }

  /** Closing drops the ticked contacts, so the drawer opens afresh. */
  const close = () => {
    setPicks(new Map());
    onClose();
  };

  const shown = versions?.filter((version) => version.changes.length > 0) ?? [];
  const picked = [...picks.values()];
  const categoryLabel = (category: string) => optionLabel(meta?.contactCategories, category);

  const currentOf = (category: string) => current?.contacts.filter((contact) => contact.category === category) ?? [];
  const isCurrent = (category: string, contact: Contact) =>
    currentOf(category).some((item) => formatContact(item) === formatContact(contact));

  // Something to restore: a removed or added contact the airport does not have now.
  const restorable = shown.some(({ changes }) =>
    changes.some(({ category, before, after }) =>
      diffRows(before, after).some(
        (row) =>
          row.before !== row.after &&
          [row.before, row.after].some((contact) => contact !== null && !isCurrent(category, contact)),
      ),
    ),
  );

  const pick = (category: string, contact: Contact, checked: boolean) =>
    setPicks((previous) => {
      const next = new Map(previous);
      const key = pickKey(category, contact);
      if (checked) next.set(key, { category, contact });
      else next.delete(key);
      return next;
    });

  // The touched categories, each with its current contacts and what it would hold: the kept current ones, then the picks.
  const categories = [...new Set(picked.map((item) => item.category))];
  const results = categories.map((category) => {
    // Each current contact once (a type can hold the same one twice); kept ones are saved once too.
    const now = currentOf(category).filter(
      (contact, index, all) => all.findIndex((item) => formatContact(item) === formatContact(contact)) === index,
    );
    const added = picked.filter((item) => item.category === category).map((item) => item.contact);
    const kept = now.filter((contact) => keeping?.has(pickKey(category, contact)) ?? true);
    return { category, now, added, list: [...kept, ...added] };
  });
  const overLimit = results.filter((result) => result.list.length > MAX_CONTACTS);

  const openConfirm = () =>
    setKeeping(new Set(categories.flatMap((category) => currentOf(category).map((contact) => pickKey(category, contact)))));
  const toggleKeep = (key: string, checked: boolean) =>
    setKeeping((previous) => {
      const next = new Set(previous);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });

  /** The touched categories as the confirm step shows them; sent as a §11.9 admin edit. */
  const restore = async (reason: string) => {
    if (!current) return;
    await pyservices.post(`/onboarding/airports/${airportId}/answer-sets`, {
      basedOnAnswerSetId: current.id,
      reason,
      contacts: Object.fromEntries(results.map((result) => [result.category, result.list.map(toInput)])),
    });
    toast.success("Contacts restored as a new version");
    setPicks(new Map());
    onRestored();
  };

  return (
    <Drawer
      title="Contact changes"
      open={open}
      onClose={close}
      width={720}
      destroyOnHidden
      footer={
        canRestore && picked.length > 0 ? (
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-slate-600">
              {picked.length} contact{picked.length === 1 ? "" : "s"} selected
            </span>
            <span className="flex gap-2">
              <Button onClick={() => setPicks(new Map())}>Clear</Button>
              <Button type="primary" onClick={openConfirm}>
                Restore selected
              </Button>
            </span>
          </div>
        ) : null
      }
    >
      {error && <Alert type="error" showIcon message={error} />}
      {!error && versions === null && (
        <div className="py-10 text-center">
          <Spin />
        </div>
      )}
      {!error && versions !== null && shown.length === 0 && <Empty description="No contacts captured yet" />}
      {canRestore && restorable && (
        <div className="mb-4 text-xs text-slate-500">
          Tick a contact on either side to bring it back. It is added to the airport's current contacts, and you choose
          which current ones to keep before saving as a new version.
        </div>
      )}
      <div className="space-y-6">
        {shown.map(({ set, first, changes }) => (
          <section key={set.id}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <Link to={`/onboarding/answer-sets/${set.id}`} className="font-medium">
                Version {set.versionNumber}
              </Link>
              <span className="text-xs text-slate-500">
                Confirmed {formatDateTime(set.reviewedAt)}
                {set.reviewedBy?.name && ` by ${set.reviewedBy.name}`}
              </span>
            </div>
            {first && <div className="mb-2 text-xs text-slate-500">First contacts captured</div>}
            <div className="space-y-3">
              {changes.map((change) => (
                <CategoryDiff
                  key={change.category}
                  label={categoryLabel(change.category)}
                  rows={diffRows(change.before, change.after)}
                  first={first}
                  isPicked={(contact) => picks.has(pickKey(change.category, contact))}
                  onPick={
                    canRestore
                      ? {
                          can: (contact) => !isCurrent(change.category, contact),
                          set: (contact, checked) => pick(change.category, contact, checked),
                        }
                      : null
                  }
                />
              ))}
            </div>
          </section>
        ))}
      </div>
      {keeping && (
        <ActionModal
          title="Restore the selected contacts"
          okText="Restore"
          width={640}
          okDisabled={overLimit.length > 0}
          errorMessages={{ stale: "The airport's answers changed meanwhile. Close this, reopen the page and try again." }}
          onSubmit={restore}
          onClose={() => setKeeping(null)}
        >
          <div className="mb-4 space-y-4 text-sm">
            {results.map((result) => (
              <div key={result.category}>
                <div className="mb-1 font-medium text-slate-800">{categoryLabel(result.category)}</div>
                <div className="text-xs text-slate-500">Current contacts (untick to drop)</div>
                {result.now.length ? (
                  <div className="mt-1 space-y-1">
                    {result.now.map((contact) => {
                      const key = pickKey(result.category, contact);
                      return (
                        <Checkbox
                          key={key}
                          checked={keeping.has(key)}
                          onChange={(event) => toggleKeep(key, event.target.checked)}
                          className={`!flex !items-start ${keeping.has(key) ? "!text-slate-800" : "!text-slate-400"}`}
                        >
                          <span className="break-all">{formatContact(contact)}</span>
                        </Checkbox>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-1 text-slate-400">None</div>
                )}
                <div className="mt-2 text-xs text-slate-500">Added from the history</div>
                <ul className="mt-1 space-y-1 text-green-800">
                  {result.added.map((contact) => (
                    <li key={formatContact(contact)} className="break-all">
                      + {formatContact(contact)}
                    </li>
                  ))}
                </ul>
                {result.list.length > MAX_CONTACTS && (
                  <Alert
                    className="!mt-2"
                    type="error"
                    showIcon
                    message={`At most ${MAX_CONTACTS} contacts; untick ${result.list.length - MAX_CONTACTS} more or pick fewer.`}
                  />
                )}
              </div>
            ))}
          </div>
        </ActionModal>
      )}
    </Drawer>
  );
}
