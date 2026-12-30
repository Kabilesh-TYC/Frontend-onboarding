import { useState } from "react";
import { Alert, Button, Checkbox, Input, Radio, Table, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import toast from "react-hot-toast";
import { Mail, Pencil, Phone, Plus, RotateCcw, Trash2, Undo2 } from "lucide-react";
import pyservices from "../../../pyservices/client";
import { byPerson, errorBody, formatContact, formatValue } from "../format";
import { answerLabel, optionLabel } from "../meta";
import type { AnswerSet, AnswerValue, Contact, Meta, MetaQuestion } from "../types";
import ActionModal from "./ActionModal";
import { CapturedBy, ChangeTag, LOW_CONFIDENCE_ROW } from "./AnswerSections";

/**
 * A section of an answer set as one table (B82): its answers and contacts in the email's order (each question's
 * yes/no or text, then its contact types), with the current confirmed value beside the received one, the change and
 * how it was captured. While the set waits for review and `correcting` (`answers.review`), the corrections of B81
 * (PRD API §11.4 PATCH /answer-sets/{id}):
 * - an answer: "Keep current" (when changed) and "Edit" (yes / no / not answered, or the text);
 * - contacts: on a changed type every email and phone on both sides has a checkbox of its own (the received ones
 *   ticked to start with); "Save selection" keeps the ticked current contacts, then the ticked received ones after
 *   them, each with only its ticked email and phone (the same contact ticked twice once);
 *   "Edit" opens the type's received contacts as a form.
 * Each save sends only what it changes (a contact type whole, §11.4) with the set's `lockVersion` and an optional
 * reason; the server records it as an admin edit. A stale set reloads the page instead. A row corrected on this
 * visit has "Undo", which saves back what it held before its last correction (one step at a time; kept in the
 * page only, so a reload forgets it).
 */

const STALE = { stale: "Someone else changed these answers; the page was reloaded. Try again." };

/** The most contacts a type holds (§11.4). */
const MAX_CONTACTS = 160;

type ContactField = "organizationName" | "contactPerson" | "email" | "phone";
type ContactInput = Record<ContactField, string>;

const FIELD_LABELS: Record<ContactField, string> = {
  organizationName: "Organisation",
  contactPerson: "Contact person",
  email: "Email ID",
  phone: "Phone",
};

/** A contact type's inputs, from the answer type of its question (PyServices `questions/v3.py`). */
const fieldsOf = (meta: Meta | null, category: string): ContactField[] => {
  const types = meta?.questions.find((question) => question.contactCategories.includes(category))?.answerTypes ?? [];
  if (types.includes("org_contact_list")) return ["organizationName", "contactPerson", "email", "phone"];
  if (types.includes("email_phone_list")) return ["email", "phone"];
  if (types.includes("phone_list")) return ["phone"];
  if (types.includes("email_list")) return ["email"];
  return ["email", "phone"];
};

const toInput = (contact: Partial<Contact>): ContactInput => ({
  organizationName: contact.organizationName ?? "",
  contactPerson: contact.contactPerson ?? "",
  email: contact.email ?? "",
  phone: contact.phone ?? "",
});

/** The request's contact: trimmed, empty fields left out (null). */
const toBody = (input: ContactInput) =>
  Object.fromEntries(Object.entries(input).map(([key, value]) => [key, value.trim() || null])) as Record<ContactField, string | null>;

const isEmpty = (input: ContactInput) => Object.values(input).every((value) => !value.trim());

/** A contact as the list sends it (§11.1 ContactInput). */
const asSent = (contact: Contact) => toBody(toInput(contact));

/**
 * Sends a correction and reloads the set; on a stale set it reloads too (the modal shows STALE). Other errors stay in
 * the modal, with what was typed.
 */
const patch = async (
  answerSet: AnswerSet,
  body: Record<string, unknown>,
  reason: string,
  onSaved: () => Promise<void> | void,
  lockVersion = answerSet.lockVersion,
) => {
  try {
    await pyservices.patch(`/onboarding/answer-sets/${answerSet.id}`, {
      lockVersion,
      ...body,
      ...(reason ? { reason } : {}),
    });
  } catch (err) {
    if (errorBody(err)?.code === "stale") await onSaved();
    throw err;
  }
  await onSaved();
};

/** The organisation (· person). */
const whoOf = (organization: string | null, person: string | null) => [organization, person].filter(Boolean).join(" · ");

/** A contact: who it is, then the email and the phone, each on its own line. */
const ContactLine = ({ contact, who = whoOf(contact.organizationName, contact.contactPerson) }: { contact: Contact; who?: string }) => {
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      {who && <span className="font-medium">{who}</span>}
      {contact.email && <FieldValue field="email" value={contact.email} />}
      {contact.phone && <FieldValue field="phone" value={contact.phone} />}
    </span>
  );
};

/** A contact's email or phone with its icon, on one line; it breaks only where the column is too narrow for it. */
const FieldValue = ({ field, value }: { field: TickField; value: string }) => {
  const Icon = field === "email" ? Mail : Phone;
  return (
    <span className="flex min-w-0 items-start gap-1">
      <Icon className="mt-1 h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{value}</span>
    </span>
  );
};

const None = () => <span className="text-slate-400">None</span>;

/** A "none" flag (`gha_none_available`, `atc_satco_not_applicable`): only a ticked one says something. */
const isFlag = (key: string) => /_(none_available|not_applicable)$/.test(key);
const says = (key: string, value: AnswerValue | undefined) =>
  value !== null && value !== undefined && value !== "" && !(isFlag(key) && value === false);

type AnswerRowData = {
  kind: "answer";
  key: string;
  questionKey: string;
  value: AnswerValue;
  current: AnswerValue | undefined;
  changed: boolean | undefined;
  source: string | null;
  low: boolean;
  text: boolean;
};
type ContactRowData = { kind: "contacts"; key: string; category: string; current: Contact[]; received: Contact[]; changed: boolean };
type Row = AnswerRowData | ContactRowData;

type Side = "current" | "received";

/** What can be ticked on a contact: its email and its phone, or the whole contact when it has neither. */
type TickField = "email" | "phone";
const fieldsToTick = (contact: Contact): (TickField | "all")[] => {
  const fields = (["email", "phone"] as const).filter((field) => contact[field]);
  return fields.length ? fields : ["all"];
};

/** One checkbox: a contact's side, place and field, so each line (an identical copy too) is ticked on its own. */
const tickOf = (side: Side, contact: Contact, field: TickField | "all") => `${side}:${contact.position}:${field}`;

/** A contact by what it says: the same contact ticked twice (on both sides, or a copy) is kept once. */
const idOf = (contact: Contact) => formatContact(contact);

/**
 * Whether `kept` joins `into`: the same organisation and person (at least one of them given, so separate email and
 * phone lines without a name stay apart), and no field that both have with a different value.
 */
const joins = (into: Contact, kept: Contact) =>
  Boolean(kept.organizationName || kept.contactPerson) &&
  (into.organizationName ?? null) === (kept.organizationName ?? null) &&
  (into.contactPerson ?? null) === (kept.contactPerson ?? null) &&
  (["email", "phone"] as const).every((field) => !into[field] || !kept[field] || into[field] === kept[field]);

/**
 * What a type keeps with these ticks: the ticked current contacts, then the ticked received ones, each with only its
 * ticked email and phone (its organisation and person kept); a contact with nothing ticked is left out. A kept email
 * or phone joins a kept contact of the same organisation and person that lacks it (so an email kept in one save and
 * its phone in the next make one contact), and the same contact twice is kept once.
 */
const selectedOf = (row: ContactRowData, ticked: Set<string>): Contact[] => {
  const result: Contact[] = [];
  const sides = [
    ...row.current.map((contact) => ["current", contact] as const),
    ...row.received.map((contact) => ["received", contact] as const),
  ];
  for (const [side, contact] of sides) {
    const on = fieldsToTick(contact).filter((field) => ticked.has(tickOf(side, contact, field)));
    if (!on.length) continue;
    const kept: Contact = on.includes("all")
      ? contact
      : {
          ...contact,
          email: on.includes("email") ? contact.email : null,
          phone: on.includes("phone") ? contact.phone : null,
        };
    const at = result.findIndex((item) => joins(item, kept));
    if (at >= 0) {
      result[at] = { ...result[at], email: result[at].email || kept.email, phone: result[at].phone || kept.phone };
    } else if (!result.some((item) => idOf(item) === idOf(kept))) {
      result.push(kept);
    }
  }
  return result;
};

/** The ticks a type starts with: what was received, as confirming it would keep. */
const receivedIds = (row: ContactRowData) =>
  new Set(row.received.flatMap((contact) => fieldsToTick(contact).map((field) => tickOf("received", contact, field))));

const sameIds = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((id) => b.has(id));

interface SectionReviewProps {
  /** The section's slice of the set (its answers, contacts and comparison). */
  answerSet: AnswerSet;
  meta: Meta | null;
  questions: MetaQuestion[];
  correcting: boolean;
  /** Reloads the set after a save (or a stale one). */
  onSaved: () => Promise<void> | void;
}

export const SectionReview = ({ answerSet, meta, questions, correcting, onSaved }: SectionReviewProps) => {
  // Ticks per touched contact type (contact ids); an untouched type has the received ones ticked.
  const [ticks, setTicks] = useState<Record<string, Set<string>>>({});
  const [savingSelection, setSavingSelection] = useState(false);
  // The edit forms keep the set's lockVersion from when they opened, so another save meanwhile answers 409.
  const [editingContacts, setEditingContacts] = useState<{ category: string; rows: ContactInput[]; lockVersion: number } | null>(null);
  const [keepingAnswer, setKeepingAnswer] = useState<AnswerRowData | null>(null);
  const [editingAnswer, setEditingAnswer] = useState<{ row: AnswerRowData; value: AnswerValue; lockVersion: number } | null>(null);
  // Per row (its key), what it held before each correction on this visit, the last one at the end.
  const [undo, setUndo] = useState<Record<string, Record<string, unknown>[]>>({});
  const [undoing, setUndoing] = useState<string | null>(null);
  const comparison = answerSet.comparison ?? null;
  const keyOf = (key: string) => meta?.answerKeys.find((item) => item.key === key);

  // The email's order: each question's answers (the ones the set holds that say something here or in the current
  // answers: an unticked "none" flag on both sides is left out), then its contact types (every one, so a reviewer can
  // fill an empty one).
  const rows: Row[] = questions.flatMap((question): Row[] => {
    const answers = answerSet.answers
      .filter((answer) => question.answerKeys.includes(answer.questionKey))
      .map((answer): Row => {
        const compared = comparison?.answers.find((row) => row.questionKey === answer.questionKey);
        return {
          kind: "answer",
          key: `answer-${answer.questionKey}`,
          questionKey: answer.questionKey,
          value: answer.value,
          current: compared?.current,
          changed: compared?.changed,
          source: answer.source,
          low: answer.confidence === "low",
          text: keyOf(answer.questionKey)?.type === "text",
        };
      })
      .filter((row) => row.kind !== "answer" || !isFlag(row.questionKey) || says(row.questionKey, row.value) || says(row.questionKey, row.current));
    const contacts = question.contactCategories.map((category): Row => {
      const compared = comparison?.contacts.find((row) => row.category === category);
      return {
        kind: "contacts",
        key: `contacts-${category}`,
        category,
        current: compared?.current ?? [],
        received: answerSet.contacts.filter((contact) => contact.category === category),
        changed: compared?.changed ?? false,
      };
    });
    return [...answers, ...contacts];
  });

  const contactLow = (category: string) => answerSet.contactMeta[category]?.confidence === "low";
  const tickedOf = (row: ContactRowData) => ticks[row.category] ?? receivedIds(row);
  const toggle = (row: ContactRowData, tick: string) =>
    setTicks((current) => {
      const next = new Set(current[row.category] ?? receivedIds(row));
      if (next.has(tick)) next.delete(tick);
      else next.add(tick);
      return { ...current, [row.category]: next };
    });

  // The types whose ticks differ from what was received, with what each would keep.
  const selections = rows.flatMap((row) =>
    row.kind === "contacts" && ticks[row.category] && !sameIds(ticks[row.category], receivedIds(row))
      ? [{ row, contacts: selectedOf(row, ticks[row.category]) }]
      : [],
  );
  const overLimit = selections.filter((item) => item.contacts.length > MAX_CONTACTS);

  const remember = (before: Record<string, Record<string, unknown>>) =>
    setUndo((current) => {
      const next = { ...current };
      for (const [key, body] of Object.entries(before)) next[key] = [...(next[key] ?? []), body];
      return next;
    });

  const saveAnswer = async (questionKey: string, value: AnswerValue, reason: string, lockVersion?: number) => {
    const before = answerSet.answers.find((answer) => answer.questionKey === questionKey)?.value ?? null;
    await patch(answerSet, { answers: [{ questionKey, value }] }, reason, onSaved, lockVersion);
    remember({ [`answer-${questionKey}`]: { answers: [{ questionKey, value: before }] } });
    toast.success("Answer corrected.");
  };
  const saveContacts = async (contacts: Record<string, unknown[]>, reason: string, lockVersion?: number) => {
    const before = Object.fromEntries(
      Object.keys(contacts).map((category) => [
        `contacts-${category}`,
        {
          contacts: {
            [category]: answerSet.contacts.filter((contact) => contact.category === category).map(asSent),
          },
        },
      ]),
    );
    await patch(answerSet, { contacts }, reason, onSaved, lockVersion);
    remember(before);
    toast.success("Contacts corrected.");
    setTicks({});
  };

  /** Saves back what a row held before its last correction on this visit. */
  const undoLast = async (key: string) => {
    const steps = undo[key] ?? [];
    const body = steps[steps.length - 1];
    if (!body) return;
    setUndoing(key);
    try {
      await patch(answerSet, body, "Undo", onSaved);
      setUndo((current) => ({ ...current, [key]: (current[key] ?? []).slice(0, -1) }));
      if (key.startsWith("contacts-")) setTicks({});
      toast.success("Change undone.");
    } catch (err) {
      toast.error(errorBody(err)?.code === "stale" ? STALE.stale : "Could not undo; try again.");
    } finally {
      setUndoing(null);
    }
  };

  const nameOf = (row: Row) =>
    row.kind === "answer" ? answerLabel(meta, row.questionKey) : optionLabel(meta?.contactCategories, row.category);

  /**
   * A side's contacts. On a changed type while correcting, each email and phone has a checkbox (a contact with
   * neither, one for itself); a ticked line reads as kept, an unticked one is greyed, and the organisation with it
   * when nothing of the contact is ticked.
   */
  const contactList = (row: ContactRowData, side: Side, contacts: Contact[], tone: string) => {
    if (!contacts.length) return <None />;
    if (!correcting || !row.changed) {
      return (
        <div className={`space-y-2.5 ${tone}`}>
          {byPerson(contacts).map(({ contact, organization, person }) => (
            <ContactLine key={contact.position} contact={contact} who={whoOf(organization, person)} />
          ))}
        </div>
      );
    }
    const ticked = tickedOf(row);
    return (
      <div className="space-y-2.5">
        {byPerson(contacts).map(({ contact, organization, person }) => {
          const who = whoOf(organization, person);
          const fields = fieldsToTick(contact);
          const anyOn = fields.some((field) => ticked.has(tickOf(side, contact, field)));
          return (
            <div key={contact.position} className="space-y-0.5">
              {who && fields[0] !== "all" && (
                <div className={`font-medium ${anyOn ? "text-slate-800" : "text-slate-400"}`}>{who}</div>
              )}
              {fields.map((field) => {
                const tick = tickOf(side, contact, field);
                const on = ticked.has(tick);
                return (
                  <Checkbox
                    key={field}
                    checked={on}
                    onChange={() => toggle(row, tick)}
                    className={`!flex !items-start ${on ? "!text-slate-800" : "!text-slate-400"} [&_.ant-checkbox]:!top-0 [&_.ant-checkbox]:!mt-[3px] [&_.ant-checkbox]:!self-start`}
                  >
                    {field === "all" ? (
                      <ContactLine contact={contact} who={who} />
                    ) : (
                      <FieldValue field={field} value={contact[field] ?? ""} />
                    )}
                  </Checkbox>
                );
              })}
            </div>
          );
        })}
      </div>
    );
  };

  const currentCell = (row: Row) =>
    row.kind === "answer" ? <span className="text-slate-500">{formatValue(row.current)}</span> : contactList(row, "current", row.current, "text-slate-500");

  const receivedCell = (row: Row) =>
    row.kind === "answer" ? (
      <span className="whitespace-pre-line text-slate-800">{formatValue(row.value)}</span>
    ) : (
      contactList(row, "received", row.received, "text-slate-800")
    );

  const undoButton = (row: Row) =>
    (undo[row.key]?.length ?? 0) > 0 && (
      <Tooltip title="Put back what this row held before your last change">
        <Button
          size="small"
          type="text"
          loading={undoing === row.key}
          icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() => undoLast(row.key)}
        >
          Undo
        </Button>
      </Tooltip>
    );

  const correctCell = (row: Row) =>
    row.kind === "answer" ? (
      <span className="inline-flex flex-wrap gap-1">
        {undoButton(row)}
        {row.changed && row.current !== undefined && (
          <Button size="small" type="text" icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />} onClick={() => setKeepingAnswer(row)}>
            Keep current
          </Button>
        )}
        <Button
          size="small"
          type="text"
          icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() => setEditingAnswer({ row, value: row.value, lockVersion: answerSet.lockVersion })}
        >
          Edit
        </Button>
      </span>
    ) : (
      <span className="inline-flex flex-wrap gap-1">
        {undoButton(row)}
        <Button
          size="small"
          type="text"
          icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() =>
            setEditingContacts({
              category: row.category,
              rows: row.received.length ? row.received.map(toInput) : [toInput({})],
              lockVersion: answerSet.lockVersion,
            })
          }
        >
          Edit
        </Button>
      </span>
    );

  const columns: ColumnsType<Row> = [
    { title: "Question", key: "name", width: 200, render: (_, row) => <span className="text-slate-700">{nameOf(row)}</span> },
    ...(comparison ? [{ title: "Current", key: "current", render: (_: unknown, row: Row) => currentCell(row) }] : []),
    { title: comparison ? "Received" : "Answer", key: "received", render: (_, row) => receivedCell(row) },
    ...(comparison
      ? [
          {
            title: "Compared with current",
            key: "change",
            width: 170,
            render: (_: unknown, row: Row) =>
              row.kind === "answer" ? (
                <ChangeTag changed={row.changed} hadCurrent={row.current !== undefined && row.current !== null && row.current !== ""} hasReceived={row.value !== null && row.value !== ""} />
              ) : (
                <ChangeTag changed={row.changed} hadCurrent={row.current.length > 0} hasReceived={row.received.length > 0} />
              ),
          },
        ]
      : []),
    {
      title: "Captured by",
      key: "source",
      width: 120,
      render: (_, row) =>
        row.kind === "answer" ? (
          <CapturedBy source={row.source} lowConfidence={row.low} />
        ) : (
          <CapturedBy source={answerSet.contactMeta[row.category]?.source} lowConfidence={contactLow(row.category)} />
        ),
    },
    ...(correcting ? [{ title: "Correct", key: "correct", width: 150, render: (_: unknown, row: Row) => correctCell(row) }] : []),
  ];

  const editFields = editingContacts ? fieldsOf(meta, editingContacts.category) : [];
  const setField = (index: number, field: ContactField, value: string) =>
    editingContacts &&
    setEditingContacts({ ...editingContacts, rows: editingContacts.rows.map((row, at) => (at === index ? { ...row, [field]: value } : row)) });
  const currentOf = (category: string) => comparison?.contacts.find((row) => row.category === category)?.current ?? [];
  const gridColumns = { gridTemplateColumns: `repeat(${editFields.length}, minmax(0, 1fr)) 2rem` };

  return (
    <>
      {selections.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800 ring-1 ring-brand-100">
          <span>
            Selection changed: {selections.map((item) => optionLabel(meta?.contactCategories, item.row.category)).join(", ")}
            {overLimit.length > 0 && (
              <span className="ml-2 text-red-700">
                At most {MAX_CONTACTS} contacts each; untick some in{" "}
                {overLimit.map((item) => optionLabel(meta?.contactCategories, item.row.category)).join(", ")}.
              </span>
            )}
          </span>
          <span className="flex gap-2">
            <Button size="small" onClick={() => setTicks({})}>
              Clear
            </Button>
            <Button size="small" type="primary" disabled={overLimit.length > 0} onClick={() => setSavingSelection(true)}>
              Save selection
            </Button>
          </span>
        </div>
      )}
      <Table<Row>
        size="middle"
        rowKey="key"
        pagination={false}
        dataSource={rows}
        columns={columns}
        tableLayout="fixed"
        scroll={{ x: comparison ? 1100 : 720 }}
        rowClassName={(row) => ((row.kind === "answer" ? row.low : contactLow(row.category)) ? LOW_CONFIDENCE_ROW : "")}
        locale={{ emptyText: "Nothing in this section." }}
        className="[&_td]:!align-top"
      />

      {keepingAnswer && (
        <ActionModal
          title={`Keep the current answer: ${answerLabel(meta, keepingAnswer.questionKey)}`}
          okText="Keep current"
          reason="optional"
          errorMessages={STALE}
          onSubmit={(reason) => saveAnswer(keepingAnswer.questionKey, keepingAnswer.current ?? null, reason)}
          onClose={() => setKeepingAnswer(null)}
        >
          <p className="text-sm text-slate-600">
            <span className="text-slate-400">{formatValue(keepingAnswer.value)}</span> becomes{" "}
            <span className="font-medium text-slate-800">{formatValue(keepingAnswer.current)}</span>, as in the confirmed answers.
          </p>
        </ActionModal>
      )}

      {editingAnswer && (
        <ActionModal
          title={`Edit: ${answerLabel(meta, editingAnswer.row.questionKey)}`}
          reason="optional"
          errorMessages={STALE}
          onSubmit={(reason) =>
            saveAnswer(
              editingAnswer.row.questionKey,
              editingAnswer.value === "" ? null : editingAnswer.value,
              reason,
              editingAnswer.lockVersion,
            )
          }
          onClose={() => setEditingAnswer(null)}
        >
          {editingAnswer.row.text ? (
            <Input.TextArea
              autoSize={{ minRows: 3, maxRows: 8 }}
              maxLength={keyOf(editingAnswer.row.questionKey)?.maxLength ?? 500}
              showCount
              value={typeof editingAnswer.value === "string" ? editingAnswer.value : ""}
              onChange={(event) => setEditingAnswer({ ...editingAnswer, value: event.target.value })}
            />
          ) : (
            <Radio.Group
              value={editingAnswer.value === true ? "yes" : editingAnswer.value === false ? "no" : "none"}
              onChange={(event) =>
                setEditingAnswer({
                  ...editingAnswer,
                  value: event.target.value === "yes" ? true : event.target.value === "no" ? false : null,
                })
              }
              options={[
                { value: "yes", label: "Yes" },
                { value: "no", label: "No" },
                { value: "none", label: "Not answered" },
              ]}
            />
          )}
          {comparison && <p className="mt-3 text-xs text-slate-500">Confirmed answer: {formatValue(editingAnswer.row.current)}</p>}
        </ActionModal>
      )}

      {savingSelection && selections.length > 0 && (
        <ActionModal
          title="Save the selected contacts"
          okText="Save selection"
          reason="optional"
          errorMessages={STALE}
          onSubmit={(reason) =>
            saveContacts(Object.fromEntries(selections.map((item) => [item.row.category, item.contacts.map(asSent)])), reason)
          }
          onClose={() => setSavingSelection(false)}
        >
          <div className="space-y-4 text-sm">
            {selections.map((item) => (
              <div key={item.row.category}>
                <div className="mb-1 font-medium text-slate-800">{optionLabel(meta?.contactCategories, item.row.category)}</div>
                {item.contacts.length ? (
                  <ul className="space-y-1 text-slate-700">
                    {item.contacts.map((contact) => (
                      <li key={idOf(contact)}>
                        <ContactLine contact={contact} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Alert type="warning" showIcon message="Nothing ticked: this clears the contact type in these answers." />
                )}
              </div>
            ))}
          </div>
        </ActionModal>
      )}

      {editingContacts && (
        <ActionModal
          title={`Edit: ${optionLabel(meta?.contactCategories, editingContacts.category)}`}
          reason="optional"
          width={editFields.length > 2 ? 900 : 640}
          errorMessages={STALE}
          onSubmit={(reason) =>
            saveContacts(
              { [editingContacts.category]: editingContacts.rows.filter((row) => !isEmpty(row)).map(toBody) },
              reason,
              editingContacts.lockVersion,
            )
          }
          onClose={() => setEditingContacts(null)}
        >
          <div className="space-y-2">
            <div className="grid gap-2 text-xs text-slate-500" style={gridColumns}>
              {editFields.map((field) => (
                <span key={field}>{FIELD_LABELS[field]}</span>
              ))}
            </div>
            {editingContacts.rows.map((row, index) => (
              <div key={index} className="grid items-center gap-2" style={gridColumns}>
                {editFields.map((field) => (
                  <Input
                    key={field}
                    value={row[field]}
                    maxLength={field === "email" ? 254 : field === "phone" ? 20 : 200}
                    placeholder={field === "phone" ? "+91 98765 43210" : field === "email" ? "name@example.com" : undefined}
                    onChange={(event) => setField(index, field, event.target.value)}
                    aria-label={`${FIELD_LABELS[field]} ${index + 1}`}
                  />
                ))}
                <Button
                  type="text"
                  size="small"
                  aria-label={`Remove contact ${index + 1}`}
                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => setEditingContacts({ ...editingContacts, rows: editingContacts.rows.filter((_, at) => at !== index) })}
                />
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                size="small"
                icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                disabled={editingContacts.rows.length >= MAX_CONTACTS}
                onClick={() => setEditingContacts({ ...editingContacts, rows: [...editingContacts.rows, toInput({})] })}
              >
                Add contact
              </Button>
              {currentOf(editingContacts.category).length > 0 && (
                <Button
                  size="small"
                  type="text"
                  icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => setEditingContacts({ ...editingContacts, rows: currentOf(editingContacts.category).map(toInput) })}
                >
                  Start from the current contacts
                </Button>
              )}
            </div>
            {editingContacts.rows.every(isEmpty) && (
              <Alert type="info" showIcon message="Saving with no contacts clears this contact type in these answers." />
            )}
          </div>
        </ActionModal>
      )}
    </>
  );
};
