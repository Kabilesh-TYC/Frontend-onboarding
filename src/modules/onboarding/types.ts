// Response shapes of the PyServices onboarding API (PRD API §4–§7, §9, §11, §12, §14, §15, §16, §17, §18, §19).

export type Id = string;
export type DateTime = string; // ISO 8601 UTC with "Z"

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface UserRef {
  userId: string;
  name: string | null;
}

export interface AirportRef {
  id: Id;
  icaoCode: string;
  name: string;
}

export interface RecipientCounts {
  to: number;
  cc: number;
  bounced: number;
}

export interface Blocker {
  code: string;
  until: DateTime | null;
}

// §6.1
export interface Dashboard {
  generatedAt: DateTime;
  mailing: {
    enabled: boolean;
    today: { date: string; addressesSent: number; dailyLimit: number };
    windowOpen: boolean;
    nextWindowAt: DateTime | null;
    queued: number;
    unknown: number;
    failedLast7Days: number;
    bouncedRecipients: number;
    pausedAirports: number;
  };
  airports: {
    total: number;
    byAnswerStatus: {
      neverAsked: number;
      awaitingAnswer: number;
      inReview: number;
      upToDate: number;
      noResponse: number;
      notContactable: number;
    };
  };
  review: {
    needsReview: number;
    oldestSubmittedAt: DateTime | null;
    bankWarnings: number;
    bankNoticesAwaitingApproval: number;
  };
  replies: { unmatched: number };
  inbox: { lastCheckAt: DateTime | null; lastSuccessAt: DateTime | null; consecutiveFailures: number };
  jobs?: { job: string; lastRunAt: DateTime | null; lastStatus: string | null }[];
  aiSpend?: { month: string; spentUsd: number; spentInr: number; budgetUsd: number };
  bankValidationSpend?: { month: string; spentInr: number; budgetInr: number };
}

// §4.3
export interface AirportListItem {
  id: Id;
  icaoCode: string;
  iataCode: string | null;
  name: string;
  city: string;
  state: string;
  operatorType: string;
  operatorName: string;
  isActive: boolean;
  emailContactable: boolean;
  answerStatus: string;
  lastConfirmedAt: DateTime | null;
  mailing: {
    state: string;
    nextSendDueAt: DateTime | null;
    nextSendKind: "request" | "reminder" | null;
    pausedUntil: DateTime | null;
    pauseCode: string | null;
  };
  recipients: RecipientCounts;
  deletedAt: DateTime | null;
}

export interface AirportMailing {
  autoMailingEnabled: boolean;
  intervalDaysOverride: number | null;
  effectiveIntervalDays: number;
  reminderDaysOverride: number[] | null; // the airport's own reminders (PyServices B116); null = the default
  reminderDaysDefault: number[];
  remindersSentAt: (DateTime | null)[]; // of the request awaiting an answer; null = not sent
  remindersCountFrom: DateTime | null; // what the next reminder's days count from
  pausedUntil: DateTime | null;
  pauseCode: string | null;
  pauseReason: string | null;
  pauseSource: "admin" | "system" | null;
  nextSendDueAt: DateTime | null;
  nextSendKind: string | null;
  nextSendManual: boolean; // the day was picked by a person (PyServices B114)
  sendingDays: string[]; // "mon" … "sun"
  daysOff: string[]; // YYYY-MM-DD
  lastSentAt: DateTime | null;
  state: string;
  blockers: Blocker[];
  lockVersion: number;
}

// §4.4
export interface Cycle {
  id: Id;
  airportId: Id;
  cycleNumber: number;
  purpose: "first_request" | "revalidation";
  status: "awaiting_answer" | "answer_received" | "closed" | "no_response" | "cancelled";
  startedAt: DateTime;
  closedAt: DateTime | null;
  remindersSent: number;
  lastReminderAt: DateTime | null;
  closingAnswerSetId: Id | null;
  cancelReason: string | null;
  emailCount: number;
  lockVersion: number;
}

export interface Airport extends Omit<AirportListItem, "mailing"> {
  notContactableReason: string | null;
  atcSatcoApplicable: boolean;
  source: "excel_import" | "manual";
  sourceImportId: Id | null;
  mailing: AirportMailing;
  currentAnswerSet: { id: Id; versionNumber: number; confirmedAt: DateTime } | null;
  openCycle: Cycle | null;
  createdAt: DateTime;
  createdBy: UserRef | null;
  updatedAt: DateTime;
  updatedBy: UserRef | null;
  deletedBy: UserRef | null;
  lockVersion: number;
}

export interface Recipient {
  id: Id;
  airportId: Id;
  name: string | null;
  designation: "apd" | "terminal_manager" | "other";
  designationOther: string | null;
  email: string;
  phone: string | null;
  mailRole: "to" | "cc" | "none";
  doNotContact: boolean;
  doNotContactReason: string | null;
  bounce: { bouncedAt: DateTime | null; reason: string | null; count: number };
  usable: boolean;
  source: "excel_import" | "manual" | "forwarded";
  /** B66: the forward request that added it. */
  sourceInboundEmailId: Id | null;
  createdAt: DateTime;
  updatedAt: DateTime;
  lockVersion: number;
  deletedAt: DateTime | null;
}

// §8.2: 201 Recipient + warnings (the key only when there is a warning)
export interface RecipientCreated extends Recipient {
  warnings?: { code: "email_used_by_other_airport"; icaoCodes: string[] }[];
}

// §7.4 without `recipients` and `mailing` (B50); `atcSatcoApplicable` left out = the operator type's default.
export interface AirportCreateBody {
  icaoCode: string;
  iataCode?: string;
  name: string;
  operatorName: string;
  operatorType: string;
  state: string;
  city: string;
  atcSatcoApplicable?: boolean;
  emailContactable: boolean;
  notContactableReason?: string; // only when emailContactable is false (then required)
  isActive: boolean;
}

// Request bodies of the airport editing (§7.5, §8.2–§8.7, §9.2); keys left out are not changed.
export interface AirportUpdateBody {
  lockVersion: number;
  iataCode?: string;
  name?: string;
  operatorName?: string;
  operatorType?: string;
  state?: string;
  city?: string;
  atcSatcoApplicable?: boolean;
  emailContactable?: boolean;
  notContactableReason?: string;
  isActive?: boolean;
  reason?: string | null;
}

export interface RecipientCreateBody {
  name: string | null;
  designation: Recipient["designation"];
  designationOther: string | null;
  email: string;
  phone: string | null;
  mailRole?: Recipient["mailRole"]; // only with airport_mailing.edit; left out = to for apd, else cc
}

export interface RecipientUpdateBody {
  lockVersion: number;
  name?: string | null;
  designation?: Recipient["designation"];
  designationOther?: string | null;
  phone?: string | null;
  reason?: string | null;
}

export interface MailRoleChangeBody {
  mailRole: Recipient["mailRole"];
  lockVersion: number;
  reason: string | null;
}

export interface DoNotContactBody {
  doNotContact: boolean;
  reason: string | null; // required when doNotContact is true
  lockVersion: number;
}

// Also §7.6 delete, §7.7 restore and §9.7 cycle cancel.
export interface ReasonAndVersionBody {
  reason: string;
  lockVersion: number;
}

// §9.6: body and 202
export interface CycleStartBody {
  reason: string;
}

export interface CycleStarted {
  cycleId: Id;
  emailId: Id;
}

export interface MailingUpdateBody {
  autoMailingEnabled?: boolean;
  intervalDaysOverride?: number | null; // null = use the setting
  reminderDaysOverride?: number[] | null; // null = use the setting
  nextSendOn?: string | null; // YYYY-MM-DD; null = automatic
  lockVersion: number;
  reason?: string | null;
}

// §4.5
export type AnswerValue = boolean | string | null;

export interface AnswerItem {
  questionKey: string;
  value: AnswerValue;
  source: "form" | "rules" | "ai" | "admin" | "carried" | null;
  confidence: "high" | "low" | null;
}

export interface Contact {
  category: string;
  position: number;
  organizationName: string | null;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
}

/** B107: a third-party vendor SimplyFly uses at the airport (never shared with the airport). */
export type VendorCategory = "gha" | "catering" | "mro";
/** A vendor's bank details (B118), masked except bank and branch. */
export interface VendorBank {
  accountHolder: string;
  bankBranch: string | null;
  accountNumber: string;
  ifsc: string;
}
/** The same in full, to add or replace them. */
export type VendorBankInput = VendorBank;
export interface Vendor {
  id: string;
  airportId: string;
  category: VendorCategory;
  organizationName: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  bank: VendorBank | null;
  createdAt: string;
  updatedAt: string;
  lockVersion: number;
}

export interface AnswerSetFlags {
  bankWarnings: number;
  lowConfidenceFields: number;
  dataChangedSinceArrival: boolean;
  bankValidationPending: number;
  bankNoticeAwaitingApproval: boolean;
  aiSkippedBudget: boolean;
  /** B102: sent from an address that is not one of the airport's contacts (e.g. a mail-app forward). */
  submittedByUnknown: boolean;
}

export interface AnswerSetListItem {
  id: Id;
  airport: AirportRef;
  status: "needs_review" | "confirmed" | "rejected";
  channel: string;
  parseMethod: string;
  versionNumber: number | null;
  submittedAt: DateTime | null;
  submittedByEmail: string | null;
  cycleId: Id | null;
  reviewedAt: DateTime | null;
  reviewedBy: UserRef | null;
  flags: AnswerSetFlags;
  createdAt: DateTime;
}

// §4.7 (values arrive masked)
export interface BankAccountMasked {
  id: Id;
  purpose: string;
  position: number;
  accountHolder: string | null;
  bankBranch: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  billingEmail: string | null;
  feeDescription: string | null;
  validation: {
    status: string;
    method: string | null;
    nameMatchScore: number | null;
    ifscBank: string | null;
    ifscBranch: string | null;
    validatedAt: DateTime | null;
    carriedOver: boolean;
    mismatchAck: { by: UserRef; at: DateTime; reason: string } | null;
  };
  alsoUsedBy: { airportId: Id; icaoCode: string; answerSetId: Id }[];
  meta: { source: string; confidence: "high" | "low" } | null;
}

export interface Attachment {
  id: Id;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  scanStatus: string;
  source: "form_upload" | "email_attachment";
  questionKey: string | null;
  bankPosition?: number | null; // B78: the account of a bank question's attachment
  contentDeleted: boolean;
  createdAt: DateTime;
  kept?: boolean; // set by filesOf (format.ts), not by the API: the file came with an earlier version
}

export interface Comparison {
  against: "current" | "previous" | "answer_set";
  againstAnswerSetId: Id | null;
  answers: { questionKey: string; current: AnswerValue; received: AnswerValue; changed: boolean }[];
  contacts: { category: string; changed: boolean; current: Contact[]; received: Contact[] }[];
  bankAccounts: { purpose: string; position: number; sameAccount: boolean | null; changedFields: string[] }[];
  refreshOnConfirm: string[];
}

export interface AnswerSet extends AnswerSetListItem {
  questionnaireVersion: string;
  emailId: Id | null;
  inboundEmailId: Id | null;
  basedOnAnswerSetId: Id | null;
  answers: AnswerItem[];
  contacts: Contact[];
  contactMeta: Record<string, { source: string; confidence: string }>;
  bankAccounts: BankAccountMasked[];
  extraAnswers: Record<string, AnswerValue>;
  attachments: Attachment[];
  earlierAttachments?: Attachment[]; // B78, B121: cheques of unchanged accounts and the slot format document, kept on the set they came with
  reviewNote: string | null;
  updatedAt: DateTime;
  lockVersion: number;
  comparison?: Comparison | null;
}

// §3.3
export interface ApiErrorBody {
  error: string;
  message?: string;
  code?: string;
  details?: Record<string, unknown>[];
  requestId?: string;
}

// §4.8 (history; sensitive values arrive masked)
export interface ChangeSetItem {
  id: Id;
  occurredAt: DateTime;
  actor: { type: string; userId: string | null; name: string | null; role: string | null };
  source: string;
  reason: string | null;
  timeline: { type: string; id: Id; label: string } | null;
  related: { type: string; id: Id } | null;
  restoreOf: Id | null;
  fieldChangeCount: number;
  summary: string[]; // ≤ 5 lines "<label>: <field> <old> → <new>"
  actionCounts: { added: number; changed: number; removed: number; viewed: number; exported: number }; // B48
}

export interface FieldChange {
  id: Id;
  entityType: string;
  entityId: Id;
  entityLabel: string | null;
  field: string | null;
  action: string;
  oldValue: unknown;
  newValue: unknown;
  isSensitive: boolean;
  restorable: boolean; // not used by the module (no restore, B47)
}

// §15.3
export interface ChangeSetDetail extends ChangeSetItem {
  fieldChanges: FieldChange[];
}

// §15.1a: what the signed-in person did
export interface MyWorkItem {
  id: Id;
  occurredAt: DateTime;
  what: string; // a code, in words by MY_WORK_TEXT
  number: number | null; // the version confirmed, the request started
  reason: string | null;
  airport: AirportRef | null;
  target: { type: string; id: Id } | null;
}

export interface MyWork {
  groups: { key: "review" | "emails" | "replies" | "airports"; total: number; items: MyWorkItem[] }[];
}

// §5.2 (GET /api/v1/me) and §5.3 (GET /onboarding/my-permissions)
export interface Me {
  userId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  role: "admin" | "superadmin"; // "superadmin" only when confirmed
  nodeRole: "admin" | "superadmin";
  superadminConfirmed: boolean;
}

export interface MyPermissions {
  permissions: string[];
  superadminCapabilities: string[];
}

// §16
export interface CatalogItem {
  key: string;
  label: string;
  description: string;
  adminDefault: boolean;
  alwaysOn: boolean;
  group: string;
}

export interface AdminItem {
  userId: string;
  name: string;
  email: string | null;
  nodeRole: string;
  role: "admin" | "superadmin";
  superadminConfirmed: boolean;
  overrideCount: number;
  lastActivityAt: DateTime | null;
}

export interface AdminPermissionItem {
  key: string;
  allowed: boolean;
  source: "superadmin" | "always_on" | "admin" | "default" | "code";
  lockVersion: number | null; // of the override row; null when there is none
}

export interface AdminPermissions {
  userId: string;
  role: "admin" | "superadmin";
  items: AdminPermissionItem[];
}

export interface SuperadminItem {
  userId: string;
  name: string | null;
  active: boolean;
  reason: string;
  nodeRole: string | null; // null when not a live Node admin
  flagged: boolean; // active and nodeRole is not superadmin
  updatedAt: DateTime;
  updatedBy: UserRef | null;
  lockVersion: number;
}

// §5.4 (the option lists the operations pages use)
export interface Option {
  value: string;
  label: string;
}

export interface MetaQuestion {
  section: number;
  number: string; // "1.1"
  key: string;
  label: string;
  shortLabel: string;
  answerTypes: string[];
  answerKeys: string[];
  contactCategories: string[];
  bankPurpose: string | null;
  maxAccounts: number | null;
  attachments: boolean;
}

export interface MetaAnswerKey {
  key: string;
  label: string;
  type: "yes_no" | "text";
  maxLength: number | null;
  question: string; // the MetaQuestion key
}

export interface Meta {
  questionnaireVersion: string;
  sections: { number: number; title: string; intro: string | null }[];
  questions: MetaQuestion[];
  answerKeys: MetaAnswerKey[];
  contactCategories: Option[];
  operatorTypes: Option[];
  designations: Option[];
  mailRoles: Option[];
  bankPurposes: Option[];
  answerStatuses: Option[];
  mailingStates: Option[];
  blockerCodes: Option[];
  cycleStatuses: Option[];
  answerSetStatuses: Option[];
  channels: Option[];
  parseMethods: Option[];
  validationStatuses: Option[];
  matchStatuses: Option[];
  processingStatuses: Option[];
  replyKinds: Option[];
  historySources: Option[];
  emailKinds: Option[];
  emailStatuses: Option[];
  jobs: Option[];
}

// §4.4
export interface EmailListItem {
  id: Id;
  airport: AirportRef;
  cycleId: Id | null;
  answerSetId: Id | null;
  kind: "request" | "reminder" | "bank_validation_notice" | "forward" | "answers_followup";
  sequenceInCycle: number | null;
  status: string;
  subject: string;
  templateKey: string;
  templateVersion: string;
  triggeredBy: { type: "system" | "admin"; user: UserRef | null };
  queuedAt: DateTime | null;
  sentAt: DateTime | null;
  failedAt: DateTime | null;
  attemptCount: number;
  recipients: RecipientCounts;
  createdAt: DateTime;
}

// §11.10-§11.11 (B75): a follow-up on answers
export type FollowupProblem = "not_answered" | "invalid_format" | "unclear" | "file_missing";

export interface FollowupItem extends EmailListItem {
  /** Where a follow-up not sent yet would go now; null once its addresses are written. */
  plannedAddresses: { to: string[]; cc: string[] } | null;
}

// §4.4: the cycle's emails oldest first
export interface CycleDetail extends Cycle {
  emails: EmailListItem[];
}

export interface EmailAddress {
  id: Id;
  role: "to" | "cc";
  emailAddress: string;
  recipientId: Id | null;
  bouncedAt: DateTime | null;
  bounceReason: string | null;
}

/** The EmailDetail fields the pages use (§4.4). */
export interface EmailDetail extends EmailListItem {
  addresses: EmailAddress[];
  approvedBy: UserRef | null;
  approvedAt: DateTime | null;
  discardedBy: UserRef | null;
  discardedAt: DateTime | null;
  discardReason: string | null;
  messageId: string;
  linkExpiresAt: DateTime;
  sendingStartedAt: DateTime | null;
  lastError: string | null;
  htmlSizeBytes: number | null;
  settingsSnapshot: { ignoreWindow?: boolean };
  /** B66: kind forward only. */
  forward: { recipientId: Id; inboundEmailId: Id } | null;
  lockVersion: number;
}

// §12.7
export interface BankNoticeItem extends EmailListItem {
  answerSetId: Id;
  purposes: string[];
}

// §19
export interface Import {
  id: Id;
  status: "uploaded" | "preview_ready" | "applying" | "applied" | "cancelled" | "failed";
  sheetFormatVersion: string;
  file: { id: Id; originalFilename: string; sizeBytes: number };
  uploadedBy: UserRef | null;
  uploadedAt: DateTime;
  appliedBy: UserRef | null;
  appliedAt: DateTime | null;
  cancelledBy: UserRef | null;
  cancelledAt: DateTime | null;
  counts: { total: number; added: number; updated: number; unchanged: number; skipped: number; conflicts: number };
  changesSheetRows: number;
  changesSheetImported: boolean;
  changeSetId: Id | null;
  error: string | null;
  warnings: { code: "same_file_already_imported"; importId: Id; appliedAt: DateTime }[];
  lockVersion: number;
}

export interface ImportDiff {
  field: string;
  excelValue: unknown;
  currentValue: unknown;
  decision: string | null;
}

export interface ImportRow {
  id: Id;
  sheet: "airports" | "changes";
  excelRow: number;
  icaoCode: string | null;
  action: string;
  skipReason: string | null;
  diffs: ImportDiff[];
  airportId: Id | null;
  rawValues: Record<string, unknown>; // keys are the sheet headers, plus "_warnings"
}

// §17
export interface SettingItem {
  key: string;
  value: unknown;
  isDefault: boolean;
  updatedAt: DateTime | null;
  updatedBy: UserRef | null;
  lockVersion: number | null;
}

export interface SettingOption {
  key: string;
  type: string;
  default: unknown;
  min?: number;
  max?: number;
  choices?: string[];
  maxItems?: number; // int_list: most entries
  nullable: boolean;
  group: string;
  description: string;
}

// PyServices B111: the mail provider section of the Settings page (superadmins only). Secrets are never sent back.
export type MailProvider = "gmail" | "microsoft";

export interface MailAccountCheck {
  requestedAt: DateTime | null; // set while the worker has not checked it yet
  at: DateTime | null;
  ok: boolean | null;
  error: string | null;
}

export interface MailAccount {
  provider: MailProvider;
  address: string | null;
  tenantId: string | null;
  clientId: string | null;
  folders: string[];
  secretSet: boolean;
  secretSetAt: DateTime | null;
  secretSetBy: UserRef | null;
  secretReadable: boolean | null; // false: saved with other keys, enter it again
  complete: boolean;
  inUse: boolean;
  check: MailAccountCheck;
  lockVersion: number | null; // null until first saved
  updatedAt: DateTime | null;
  updatedBy: UserRef | null;
}

export interface MailAccounts {
  inUse: MailProvider | "file" | null; // null: mail is not set up
  notSetUpReason: string | null;
  accounts: MailAccount[];
}

// §4.8, §14
/** B88: what the airport answered by: an email, our web form (`id` is its answer set) or Zoho Forms (a delivery). */
export type ReplySource = "email" | "web_form" | "zoho_form";

export interface ReplyListItem {
  id: Id;
  source: ReplySource;
  receivedAt: DateTime;
  kind: string | null;
  fromAddress: string | null;
  fromName: string | null;
  subject: string | null;
  matchStatus: string;
  matchedBy: string | null;
  airport: AirportRef | null;
  matchedEmailId: Id | null;
  processingStatus: string | null;
  answerSetId: Id | null;
  attachmentCount: number;
  contentDeleted: boolean;
  zohoStatus: string | null;
  zohoError: string | null;
  replaced: boolean;
  answerSetStatus: string | null;
  /** While it waits to be matched: airports the sender is a contact of (the first five; the count is all of them). */
  possibleAirports: AirportRef[];
  possibleAirportCount: number;
}

/** PRD API §21b.1 (B89): the single-use link of the hosted form for entering an airport's answers by hand. */
export interface ManualEntryLink {
  url: string;
  expiresAt: DateTime;
}

/** PRD API §21a.2 a Zoho Forms delivery; `error` a code or an error class, never a value. */
export interface ZohoSubmission {
  id: Id;
  receivedAt: DateTime;
  status: string;
  error: string | null;
  matchedBy: string | null;
  matchedByUser: UserRef | null;
  airport: AirportRef | null;
  emailId: Id | null;
  answerSetId: Id | null;
  submittedByEmail: string | null;
  files: { fileId: Id; questionKey: string | null; bankPosition: number | null }[];
  unknownFields: string[];
  warnings: string[];
  payloadDeleted: boolean;
  lockVersion: number;
}

/** An email reply (§14.2): its kind, sender and processing status are always there. */
export interface ReplyDetail extends Omit<ReplyListItem, "kind" | "fromAddress" | "processingStatus"> {
  kind: string;
  fromAddress: string;
  processingStatus: string;
  toAddresses: string[];
  ccAddresses: string[];
  messageId: string;
  inReplyTo: string | null;
  folder: string | null;
  matchedByUser: UserRef | null;
  processingError: string | null;
  parseMethod: string | null;
  rulesFieldsFound: number | null;
  aiCall: {
    provider: string;
    model: string;
    status: string;
    inputTokens: number | null;
    outputTokens: number | null;
    estimatedCostUsd: number | null;
  } | null;
  attachments: Attachment[];
  skippedAttachments: { filename: string; sizeBytes: number; reason: string }[];
  answerSets: { id: Id; status: string; createdAt: DateTime }[];
  /** B66: kind forward_request only. */
  forwardResult: {
    refused: "forwarding_off" | "airport_not_mailable" | "no_open_cycle" | "no_address" | null;
    addresses: { address: string; outcome: string; recipientId: Id | null; emailId: Id | null }[];
  } | null;
  /** B84: while ignored, who ignored it (null: the system), when and why. */
  ignored: { reason: string | null; at: DateTime; by: UserRef | null } | null;
  lockVersion: number;
  warnings?: { code: string; airportId: Id; answerSetId: Id }[]; // §14.5 assign only
}

export interface InboxFolder {
  mailbox: string;
  folder: string;
  lastCheckedAt: DateTime | null;
  lastSuccessAt: DateTime | null;
  consecutiveFailures: number;
  lastError: string | null;
}

// §18 (B52): counts, tokens and costs only — never content
export interface AiUsage {
  month: string; // YYYY-MM
  provider: string;
  model: string;
  calls: number;
  succeeded: number;
  errors: number;
  skippedBudget: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  budgetUsd: number;
  budgetLeftUsd: number;
  byDay: { date: string; calls: number; costUsd: number }[]; // date: YYYY-MM-DD in mailing.timezone
  byModel: { provider: string; model: string; calls: number; costUsd: number }[];
}

export interface AiCallItem {
  id: Id;
  occurredAt: DateTime;
  provider: string;
  model: string;
  status: string; // success, error, skipped_budget
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
  estimatedCostUsd: number | null;
  maskedValuesCount: number | null;
  durationMs: number | null;
  related: { type: string; id: Id } | null;
}
