import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Card } from "antd";
import toast from "react-hot-toast";
import { Copy, Mail, Phone, type LucideIcon } from "lucide-react";
import { filesOf } from "../format";
import { optionLabel } from "../meta";
import type { Tone } from "../tones";
import type { AnswerSet, AnswerValue, Attachment, BankAccountMasked, Contact, Meta, MetaQuestion } from "../types";
import { AttachmentList } from "./AnswerSections";
import BankCarousel from "./BankCarousel";
import { FileTile } from "./FilePreview";
import QuestionTitle from "./QuestionTitle";

interface AirportInfoCardProps {
  /** The current answers the information comes from, or null while there are none (or they load). */
  answerSet: AnswerSet | null;
  meta: Meta | null;
  error: string | null;
  /** Shown when there are no answers to take the information from. */
  emptyText: string;
  /** `bank.reveal`: each masked bank field can be shown in full. */
  canReveal: boolean;
}

const copy = async (value: string) => {
  try {
    await navigator.clipboard.writeText(value);
    toast.success("Copied.");
  } catch {
    toast.error("Couldn't copy. Select the text instead.");
  }
};

/**
 * An email or phone line: the icon, the value as a mailto/tel link, and a copy button right after it that shows only
 * while the pointer is on the line (or the button has focus), and always on touch screens.
 */
const ContactLine = ({ icon: Icon, value, href }: { icon: LucideIcon; value: string; href: string }) => (
  <div className="group/line flex h-5 items-center gap-1">
    <a href={href} className="flex min-w-0 items-center gap-2 text-sm !text-brand-700 hover:underline">
      <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
      <span className="truncate">{value}</span>
    </a>
    <button
      type="button"
      onClick={() => copy(value)}
      aria-label={`Copy ${value}`}
      title="Copy"
      className="shrink-0 rounded p-1 text-slate-400 transition-opacity focus-visible:!opacity-100 group-hover/line:!opacity-100 [@media(hover:hover)]:opacity-0 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
    >
      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  </div>
);

const EmailLine = ({ email }: { email: string }) => <ContactLine icon={Mail} value={email} href={`mailto:${email}`} />;
const PhoneLine = ({ phone }: { phone: string }) => <ContactLine icon={Phone} value={phone} href={`tel:${phone.replace(/[^\d+]/g, "")}`} />;

const whoOf = (contact: Contact) => [contact.organizationName, contact.contactPerson].filter(Boolean).join(" · ");

/**
 * The email column (a long one is cut with "…") and the phone column (wide enough for "+91 98745 63210"): the phones
 * sit just after the emails and line up across the rows.
 */
const ROW = "grid grid-cols-[minmax(0,18rem)_11rem] items-center gap-x-6";

/**
 * One contact on one line: its email on the left, its phone in the fixed column (an empty cell when one is missing).
 * `split` false (the type has only emails, or only phones): the one value alone, from the left.
 */
const ContactRow = ({ contact, split }: { contact: Contact; split: boolean }) => {
  const email = contact.email && <EmailLine email={contact.email} />;
  const phone = contact.phone && <PhoneLine phone={contact.phone} />;
  if (!split) return <div className="min-w-0">{email || phone}</div>;
  return (
    <div className={ROW}>
      <div className="min-w-0">{email}</div>
      <div className="min-w-0">{phone}</div>
    </div>
  );
};

/**
 * A contact type's contacts, one line each: the unnamed ones first, then each named one (an organisation) as its
 * name, then its email and phone, the three in lined-up columns (the contact person under the name). Unnamed contacts that each hold only an email or only a phone (a reply read from an email stores them
 * apart) show as two columns, the emails and the phones each from the top, not as a staircase of half-empty lines.
 */
export const ContactGroups = ({ contacts }: { contacts: Contact[] }) => {
  const unnamed = contacts.filter((contact) => !whoOf(contact));
  const named = contacts.filter((contact) => whoOf(contact));
  const split = contacts.some((contact) => contact.email) && contacts.some((contact) => contact.phone);
  const apart = split && !unnamed.some((contact) => contact.email && contact.phone);
  return (
    <div className="space-y-3">
      {unnamed.length > 0 &&
        (apart ? (
          <div className="grid grid-cols-[minmax(0,18rem)_11rem] items-start gap-x-6">
            <div className="min-w-0 space-y-2">
              {unnamed.map((contact) => contact.email && <EmailLine key={contact.position} email={contact.email} />)}
            </div>
            <div className="min-w-0 space-y-2">
              {unnamed.map((contact) => contact.phone && <PhoneLine key={contact.position} phone={contact.phone} />)}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {unnamed.map((contact) => (
              <ContactRow key={contact.position} contact={contact} split={split} />
            ))}
          </div>
        ))}
      {named.length > 0 && (
        <div className="grid grid-cols-[minmax(0,14rem)_minmax(0,18rem)_11rem] items-start gap-x-6 gap-y-3">
          {named.map((contact) => (
            <Fragment key={contact.position}>
              <div className="min-w-0">
                <div className="truncate text-sm text-slate-800" title={contact.organizationName ?? undefined}>
                  {contact.organizationName ?? contact.contactPerson}
                </div>
                {contact.organizationName && contact.contactPerson && (
                  <div className="truncate text-xs text-slate-500">{contact.contactPerson}</div>
                )}
              </div>
              <div className="min-w-0">{contact.email && <EmailLine email={contact.email} />}</div>
              <div className="min-w-0">{contact.phone && <PhoneLine phone={contact.phone} />}</div>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
};

type Status = { text: string; tone: Tone };

/** The "none" flags (PyServices `QUESTION_STORAGE`): ticked, they stand for the question's contacts. */
const FLAG_LABELS: Record<string, string> = {
  atc_satco_not_applicable: "Not applicable",
  gha_none_available: "None available",
  catering_none_available: "None available",
  mro_none_available: "None available",
};

/** A yes/no answer as text: "Yes" / "No" (the question is beside it), a "none" flag as its text, only when ticked. */
const statusOf = (key: string, value: AnswerValue | undefined): Status | null => {
  if (typeof value !== "boolean") return null;
  if (FLAG_LABELS[key]) return value ? { text: FLAG_LABELS[key], tone: "slate" } : null;
  return value ? { text: "Yes", tone: "blue" } : { text: "No", tone: "slate" };
};

/** A question of the current answers: its yes/no chips, text answers, contacts by type, bank accounts and files. */
type QuestionInfo = {
  question: MetaQuestion;
  statuses: Status[];
  texts: string[];
  groups: TypeGroup[];
  accounts: BankAccountMasked[];
  files: Attachment[];
  /** A "none" flag is ticked: the contacts are not expected. */
  none: boolean;
  answered: boolean;
};

/** A contact type with its contacts (possibly none). */
type TypeGroup = { category: string; contacts: Contact[] };

interface PartProps {
  title: string;
  labelFor: (category: string) => string;
}

const NotAnswered = () => <span className="text-sm italic text-slate-400">Not answered</span>;


/**
 * A section's questions as the email asks them, one row each: the question (its short name, the full wording on hover) on
 * the left, the answer on the right — the yes/no, the text, the contacts and the files; a question
 * with nothing in the answers says "Not answered". On narrow screens the answer goes under the question.
 */
const QuestionRows = ({
  title,
  infos,
  labelFor,
}: PartProps & { infos: QuestionInfo[] }) => {
  const orgSection = infos.every(({ question }) => question.answerTypes.length === 1 && question.answerTypes[0] === "org_contact_list");
  // A question with several contact types (ATC and SATCO) is a row per type, named after it; its yes/no ("Not
  // applicable") goes on each, its text and files on the first. A type with no contacts is "Not answered" unless the
  // "none" flag is ticked.
  const rows = infos.flatMap((info): (QuestionInfo & { key: string; rowTitle?: string })[] =>
    info.groups.length > 1
      ? info.groups.map((group, index) => ({
          ...info,
          key: `${info.question.key}-${group.category}`,
          rowTitle: labelFor(group.category),
          groups: [group],
          texts: index === 0 ? info.texts : [],
          files: index === 0 ? info.files : [],
          answered: group.contacts.length > 0 || info.none,
        }))
      : [{ ...info, key: info.question.key }],
  );
  return (
  <section aria-label={title} className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
    {/* A section of organisation lists only (the ground support partners): column headings over the rows. */}
    {orgSection && (
      <div
        className="hidden gap-x-10 rounded-t-lg bg-slate-50 px-5 py-2.5 text-xs font-medium uppercase tracking-wide text-slate-500 md:grid md:grid-cols-[18rem_minmax(0,1fr)]"
        aria-hidden="true"
      >
        <span>Partner</span>
        <div className="grid grid-cols-[minmax(0,14rem)_minmax(0,18rem)_11rem] gap-x-6">
          <span>Organisation</span>
          <span>Email</span>
          <span>Phone</span>
        </div>
      </div>
    )}
    {rows.map(({ key, rowTitle, question, statuses, texts, groups, files, none, answered }) => {
      const contactGroups = none ? [] : groups;
      // With entries (contacts, a file) a "Yes" goes without saying and is left out; any other answer (a "No" from an
      // emailed reply that still lists entries) shows small under the question's name. Alone, the yes/no is the answer.
      const entries = contactGroups.some((group) => group.contacts.length > 0) || files.length > 0;
      const statusText = (status: Status) => (
        <span key={status.text} className={status.tone === "blue" ? "font-medium text-slate-800" : "font-normal text-slate-500"}>
          {status.text}
        </span>
      );
      return (
        <div key={key} className="grid grid-cols-1 gap-x-10 gap-y-2.5 px-5 py-4 md:grid-cols-[18rem_minmax(0,1fr)]">
          <h4 className="min-w-0 text-sm font-normal text-slate-500">
            <QuestionTitle question={question} title={rowTitle} />
            {entries &&
              statuses
                .filter((status) => status.tone !== "blue")
                .map((status) => (
                  <div key={status.text} className="mt-0.5 text-xs text-slate-400">
                    {status.text}
                  </div>
                ))}
          </h4>
          <div className="flex min-w-0 items-start gap-8">
            {!entries && statuses.length > 0 && (
              <div className="flex min-w-[2.5rem] shrink-0 flex-wrap items-center gap-1.5 text-sm">
                {statuses.map((status) => statusText(status))}
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-3 empty:hidden">
              {!answered && <NotAnswered />}
              {texts.map((text) => (
                <p key={text} className="whitespace-pre-line text-sm text-slate-700">
                  {text}
                </p>
              ))}
              {answered &&
                contactGroups.map(({ category, contacts }) =>
                  contacts.length ? (
                    <ContactGroups key={category} contacts={contacts} />
                  ) : (
                    <div key={category} className="text-sm text-slate-400">
                      No contacts listed
                    </div>
                  ),
                )}
              {files.length > 0 && (
                <div>
                  {files.map((file) => (
                    <FileTile key={file.id} file={file} allowed />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    })}
  </section>
  );
};

/** The tab of the files that belong to no question (those of an email reply). */
const FILES_TAB = "files";

const hasValue = (value: AnswerValue | undefined) => value !== null && value !== undefined && value !== "";

/**
 * The airport's information from its current answers, one tab per section of the email (B80, amends B68): each
 * question with its answer — yes/no, text, contacts (an organisation one line each), files — or "Not answered"; the bank
 * accounts as cards, masked. Files of an email reply, which belong to no question, have a tab of their own. The version they come from, and how it came in, is on the Airport details card.
 */
const AirportInfoCard = ({ answerSet, meta, error, emptyText, canReveal }: AirportInfoCardProps) => {
  const [tab, setTab] = useState("1");
  // The contacts arrive ordered by category (§4.6 order), then position.
  const contactsOf = new Map<string, Contact[]>();
  for (const contact of answerSet?.contacts ?? []) {
    contactsOf.set(contact.category, [...(contactsOf.get(contact.category) ?? []), contact]);
  }
  const labelFor = (category: string) => optionLabel(meta?.contactCategories, category);
  const answerOf = (key: string) => answerSet?.answers.find((answer) => answer.questionKey === key)?.value;

  const infoOf = (question: MetaQuestion): QuestionInfo => {
    const keys = question.answerKeys.map((key) => meta?.answerKeys.find((item) => item.key === key)).filter((item) => item !== undefined);
    const statuses = keys
      .filter((item) => item.type === "yes_no")
      .map((item) => statusOf(item.key, answerOf(item.key)))
      .filter((status) => status !== null);
    const texts = keys
      .filter((item) => item.type === "text")
      .map((item) => answerOf(item.key))
      .filter((value): value is string => typeof value === "string" && value !== "");
    const groups = question.contactCategories.map((category) => ({ category, contacts: contactsOf.get(category) ?? [] }));
    const accounts = answerSet?.bankAccounts.filter((account) => question.bankPurpose && account.purpose === question.bankPurpose) ?? [];
    const files = answerSet ? filesOf(answerSet).filter((file) => file.questionKey === question.key) : [];
    return {
      question,
      statuses,
      texts,
      groups,
      accounts,
      files,
      none: keys.some((item) => FLAG_LABELS[item.key] && answerOf(item.key) === true),
      answered:
        keys.some((item) => hasValue(answerOf(item.key))) ||
        groups.some((group) => group.contacts.length > 0) ||
        accounts.length > 0 ||
        files.length > 0,
    };
  };

  const sections = (meta?.sections ?? []).map((section) => {
    const questions = meta?.questions.filter((question) => question.section === section.number) ?? [];
    return {
      ...section,
      key: String(section.number),
      bank: questions.every((question) => question.bankPurpose),
      infos: questions.map(infoOf),
    };
  });
  const looseFiles = (answerSet?.attachments ?? []).filter((file) => !meta?.questions.some((question) => question.key === file.questionKey));
  const filesOpen = tab === FILES_TAB && looseFiles.length > 0;
  const current = sections.find((section) => section.key === tab) ?? sections[0];
  const ready = !error && answerSet && meta && current;

  return (
    <Card
      title="Current answers"
      extra={
        answerSet && (
          <Link to={`/onboarding/answer-sets/${answerSet.id}`}>
            {answerSet.versionNumber !== null ? `Open version ${answerSet.versionNumber}` : "Open"}
          </Link>
        )
      }
      // The email's sections as tabs in the card's header (only once there are answers to show).
      tabList={
        ready
          ? [...sections, ...(looseFiles.length > 0 ? [{ key: FILES_TAB, title: "Attachments" }] : [])].map((item) => ({
              key: item.key,
              label: <span className="font-medium">{item.title}</span>,
            }))
          : undefined
      }
      activeTabKey={filesOpen ? FILES_TAB : current?.key}
      onTabChange={setTab}
      tabProps={{ size: "small" }}
    >
      {error && <Alert type="error" showIcon message={error} />}
      {!error && (!answerSet || !meta) && <div className="text-sm text-slate-500">{answerSet ? "Loading…" : emptyText}</div>}
      {ready && (
        <div className="space-y-3">
          {filesOpen ? (
            <AttachmentList attachments={looseFiles} meta={meta} canReveal={canReveal} />
          ) : current.bank ? (
            <BankCarousel title={current.title} groups={current.infos} canReveal={canReveal} />
          ) : (
            <QuestionRows title={current.title} infos={current.infos} labelFor={labelFor} />
          )}
        </div>
      )}
    </Card>
  );
};

export default AirportInfoCard;
