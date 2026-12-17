import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Input, Modal, Spin, Table, Tag, Tooltip } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { errorText, formatDateTime } from "../format";
import type { AdminItem, AdminPermissionItem, AdminPermissions, CatalogItem, SuperadminItem } from "../types";
import ToggleSwitch from "../components/ToggleSwitch";
import AddAdminModal from "../components/AddAdminModal";

type SuperadminStatus = "waiting" | "confirmed" | "flagged" | "revoked";

interface SuperadminRow {
  userId: string;
  name: string;
  email: string | null;
  status: SuperadminStatus;
  row: SuperadminItem | null; // the core_superadmins row, when one exists
}

/** A change waiting for its reason in the modal. */
type Pending =
  | { kind: "confirm"; target: SuperadminRow }
  | { kind: "revoke"; target: SuperadminRow }
  | {
      kind: "permission";
      admin: AdminItem;
      item: CatalogItem;
      allowed: boolean | null;
      lockVersion: number | null;
    };

const STATUS_TAGS: Record<SuperadminStatus, { color: string; label: string }> = {
  waiting: { color: "gold", label: "Waiting for confirmation" },
  confirmed: { color: "green", label: "Confirmed" },
  flagged: { color: "red", label: "No longer a SimplyFly superadmin" },
  revoked: { color: "default", label: "Removed" },
};

/** Permission groups of the catalogue (§16), in the order shown; unknown groups follow. */
const GROUPS: { id: string; title: string }[] = [
  { id: "answers", title: "Answers and replies" },
  { id: "airports", title: "Airports" },
  { id: "mailing", title: "Mailing" },
  { id: "bank", title: "Bank details" },
  { id: "history", title: "History" },
  { id: "settings", title: "Settings" },
  { id: "ai", title: "AI" },
  { id: "data", title: "Data" },
];

/** The access gate's label on this page; the catalogue calls it "View onboarding data". */
const ACCESS_LABEL = "Onboarding access";

const permissionLabel = (item: CatalogItem): string => (item.key === "view" ? ACCESS_LABEL : item.label);

/**
 * Superadmins: Node superadmins rows from GET /admins plus the core_superadmins rows of GET /superadmins — waiting
 * (Node superadmin, not confirmed), confirmed, flagged (confirmed but no longer a Node superadmin), revoked.
 */
const superadminRows = (admins: AdminItem[], superadmins: SuperadminItem[]): SuperadminRow[] => {
  const byId = new Map(superadmins.map((item) => [item.userId, item]));
  const rows: SuperadminRow[] = [];
  for (const admin of admins) {
    if (admin.nodeRole !== "superadmin") continue;
    const row = byId.get(admin.userId) ?? null;
    const status: SuperadminStatus = admin.superadminConfirmed ? (row?.flagged ? "flagged" : "confirmed") : "waiting";
    rows.push({ userId: admin.userId, name: admin.name, email: admin.email, status, row });
    byId.delete(admin.userId);
  }
  for (const row of byId.values()) {
    const status: SuperadminStatus = row.active ? (row.flagged ? "flagged" : "confirmed") : "revoked";
    rows.push({ userId: row.userId, name: row.name ?? row.userId, email: null, status, row });
  }
  return rows;
};

/**
 * PRD API §26 Access page (§16): confirmed superadmins only. Superadmins with Confirm / Remove; each Node admin with
 * the Onboarding access switch (`view`, the gate: without it the other permissions have no effect, B44) and the other
 * permissions by catalogue group. A permission set for the admin shows "Changed" and can go back to the default.
 */
const Access = () => {
  const [admins, setAdmins] = useState<AdminItem[]>([]);
  const [superadmins, setSuperadmins] = useState<SuperadminItem[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [permissions, setPermissions] = useState<Record<string, AdminPermissions>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /** B105: true only with PyServices' own login (AUTH_SOURCE=local); with Node's, admins are created in SimplyFly. */
  const [canCreateAdmins, setCanCreateAdmins] = useState(false);
  const [adding, setAdding] = useState(false);

  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState("");
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [adminsResponse, superadminsResponse, catalogResponse] = await Promise.all([
        pyservices.get<{ items: AdminItem[]; canCreateAdmins?: boolean }>("/onboarding/admins"),
        pyservices.get<{ items: SuperadminItem[] }>("/onboarding/superadmins"),
        pyservices.get<{ items: CatalogItem[] }>("/onboarding/permissions/catalog"),
      ]);
      const nodeAdmins = adminsResponse.data.items.filter((admin) => admin.nodeRole === "admin");
      const permissionResponses = await Promise.all(
        nodeAdmins.map((admin) =>
          pyservices.get<AdminPermissions>(`/onboarding/admins/${encodeURIComponent(admin.userId)}/permissions`)
        )
      );
      setAdmins(adminsResponse.data.items);
      setCanCreateAdmins(adminsResponse.data.canCreateAdmins === true);
      setSuperadmins(superadminsResponse.data.items);
      setCatalog(catalogResponse.data.items);
      setPermissions(Object.fromEntries(permissionResponses.map((response) => [response.data.userId, response.data])));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const open = (next: Pending) => {
    setPending(next);
    setReason("");
    setPendingError(null);
  };

  const save = async () => {
    if (!pending) return;
    const text = reason.trim();
    setSaving(true);
    setPendingError(null);
    try {
      if (pending.kind === "confirm") {
        await pyservices.post(`/onboarding/superadmins/${encodeURIComponent(pending.target.userId)}/confirm`, {
          reason: text,
          ...(pending.target.row ? { lockVersion: pending.target.row.lockVersion } : {}),
        });
        toast.success("Superadmin confirmed.");
      } else if (pending.kind === "revoke") {
        await pyservices.post(`/onboarding/superadmins/${encodeURIComponent(pending.target.userId)}/revoke`, {
          reason: text,
          lockVersion: pending.target.row?.lockVersion,
        });
        toast.success("Superadmin rights removed.");
      } else {
        await pyservices.patch(`/onboarding/admins/${encodeURIComponent(pending.admin.userId)}/permissions`, {
          changes: [{ key: pending.item.key, allowed: pending.allowed, lockVersion: pending.lockVersion }],
          reason: text,
        });
        toast.success("Permission changed.");
      }
      setPending(null);
      await load();
    } catch (err) {
      setPendingError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const rows = superadminRows(admins, superadmins);
  const nodeAdmins = admins.filter((admin) => admin.nodeRole === "admin");
  const viewItem = catalog.find((item) => item.key === "view");
  const groups = [
    ...GROUPS,
    ...[...new Set(catalog.map((item) => item.group))]
      .filter((id) => id !== "general" && !GROUPS.some((group) => group.id === id))
      .map((id) => ({ id, title: "Other" })),
  ]
    .map((group) => ({ ...group, items: catalog.filter((item) => item.key !== "view" && item.group === group.id) }))
    .filter((group) => group.items.length > 0);

  const current = (admin: AdminItem, item: CatalogItem): AdminPermissionItem | undefined =>
    permissions[admin.userId]?.items.find((row) => row.key === item.key);

  /** Switch plus what decides the value: nothing for a default, "Changed" (with Back to default) for an admin's own. */
  const permissionControl = (admin: AdminItem, item: CatalogItem, size: "small" | "default" = "small") => {
    const value = current(admin, item);
    if (!value) return <span className="text-slate-400">—</span>;
    const fixed = value.source === "always_on" || value.source === "superadmin";
    return (
      <span className="inline-flex shrink-0 items-center gap-2">
        {value.source === "admin" && (
          <Tooltip title={`The default is ${item.adminDefault ? "on" : "off"}.`}>
            <Button
              size="small"
              type="link"
              className="!px-0"
              onClick={() =>
                open({ kind: "permission", admin, item, allowed: null, lockVersion: value.lockVersion })
              }
            >
              Back to default
            </Button>
          </Tooltip>
        )}
        {value.source === "admin" && (
          <Tag color="blue" className="!m-0">
            Changed
          </Tag>
        )}
        {value.source === "always_on" && <Tag className="!m-0">Always on</Tag>}
        <ToggleSwitch
          size={size}
          checked={value.allowed}
          disabled={fixed}
          onChange={(checked) =>
            open({ kind: "permission", admin, item, allowed: checked, lockVersion: value.lockVersion })
          }
        />
      </span>
    );
  };

  const pendingTitle = (() => {
    if (!pending) return "";
    if (pending.kind === "confirm") return `Confirm ${pending.target.name} as superadmin`;
    if (pending.kind === "revoke") return `Remove superadmin rights from ${pending.target.name}`;
    const label = permissionLabel(pending.item);
    if (pending.allowed === null) return `${label} back to the default for ${pending.admin.name}`;
    return `${pending.allowed ? "Allow" : "Take away"} ${label.charAt(0).toLowerCase()}${label.slice(1)} for ${pending.admin.name}`;
  })();

  const pendingText = (() => {
    if (!pending) return null;
    if (pending.kind === "confirm") return "They get every onboarding permission, including bank details and this page.";
    if (pending.kind === "revoke") return "They lose their superadmin rights in onboarding. Their SimplyFly account is not changed.";
    if (pending.allowed === null) return `The default is ${pending.item.adminDefault ? "on" : "off"}.`;
    if (pending.item.key === "view")
      return pending.allowed
        ? "They can open onboarding and use the permissions that are on below."
        : "They can no longer open onboarding. Their other permissions are kept for when access is given back.";
    return null;
  })();

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-slate-800">Access</h1>
      </div>
      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}
      <Spin spinning={loading}>
        <div className="grid gap-4">
          <Card title="Superadmins" size="small" className="shadow-sm">
            <p className="mb-3 text-sm text-slate-500">
              Superadmins can do everything in onboarding. A new SimplyFly superadmin gets in only after one of you confirms
              them here.
            </p>
            <Table<SuperadminRow>
              size="small"
              rowKey="userId"
              pagination={false}
              dataSource={rows}
              scroll={{ x: true }}
              locale={{ emptyText: "No superadmins." }}
              columns={[
                {
                  title: "Name",
                  key: "name",
                  render: (_, row) => (
                    <>
                      <div className="font-medium">{row.name}</div>
                      {row.email && row.email !== row.name && <div className="text-xs text-slate-500">{row.email}</div>}
                    </>
                  ),
                },
                {
                  title: "Status",
                  dataIndex: "status",
                  render: (value: SuperadminStatus) => (
                    <Tag color={STATUS_TAGS[value].color} className="!m-0">
                      {STATUS_TAGS[value].label}
                    </Tag>
                  ),
                },
                { title: "Reason", key: "reason", render: (_, row) => row.row?.reason ?? "—" },
                {
                  title: "Last changed",
                  key: "changed",
                  className: "whitespace-nowrap",
                  render: (_, row) =>
                    row.row ? (
                      <>
                        <div>{formatDateTime(row.row.updatedAt)}</div>
                        {row.row.updatedBy?.name && <div className="text-xs text-slate-500">by {row.row.updatedBy.name}</div>}
                      </>
                    ) : (
                      "—"
                    ),
                },
                {
                  title: "",
                  key: "actions",
                  align: "right",
                  render: (_, row) =>
                    row.status === "waiting" ? (
                      <Button size="small" type="primary" onClick={() => open({ kind: "confirm", target: row })}>
                        Confirm
                      </Button>
                    ) : row.status === "confirmed" || row.status === "flagged" ? (
                      <Button size="small" danger onClick={() => open({ kind: "revoke", target: row })}>
                        Remove
                      </Button>
                    ) : null,
                },
              ]}
            />
          </Card>

          <Card
            title="Admins"
            size="small"
            className="shadow-sm"
            extra={
              canCreateAdmins && (
                <Button size="small" type="primary" onClick={() => setAdding(true)}>
                  Add admin
                </Button>
              )
            }
          >
            <p className="mb-3 text-sm text-slate-500">
              What each SimplyFly admin may do in onboarding. Switches without a tag follow the default.
            </p>
            {nodeAdmins.length === 0 && !loading && <p className="text-sm text-slate-500">No admins yet.</p>}
            <div className="grid gap-4">
              {nodeAdmins.map((admin) => {
                const hasAccess = viewItem ? current(admin, viewItem)?.allowed === true : true;
                return (
                  <div key={admin.userId} className="rounded-lg border border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800">{admin.name}</div>
                        <div className="text-xs text-slate-500">
                          {admin.email && admin.email !== admin.name ? `${admin.email} · ` : ""}
                          {admin.lastActivityAt ? `Last active ${formatDateTime(admin.lastActivityAt)}` : "Not active yet"}
                          {admin.overrideCount > 0
                            ? ` · ${admin.overrideCount} permission${admin.overrideCount === 1 ? "" : "s"} changed from the default`
                            : ""}
                        </div>
                      </div>
                      {viewItem && (
                        <div className="flex items-center gap-3">
                          <span className="text-right">
                            <span className="block text-sm font-medium text-slate-800">{ACCESS_LABEL}</span>
                            <span className={`block text-xs ${hasAccess ? "text-green-700" : "text-slate-500"}`}>
                              {hasAccess ? "Can open onboarding" : "Cannot open onboarding"}
                            </span>
                          </span>
                          {permissionControl(admin, viewItem, "default")}
                        </div>
                      )}
                    </div>

                    {!hasAccess && (
                      <div className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
                        These permissions apply once onboarding access is turned on.
                      </div>
                    )}
                    <div className={`grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-4 ${hasAccess ? "" : "opacity-60"}`}>
                      {groups.map((group) => (
                        <div key={group.id} className="min-w-0">
                          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{group.title}</div>
                          <div className="divide-y divide-slate-100">
                            {group.items.map((item) => (
                              <div key={item.key} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                                <span className="min-w-0 text-slate-700">{item.label}</span>
                                {permissionControl(admin, item)}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </Spin>

      <Modal
        open={pending !== null}
        title={pendingTitle}
        okText={pending?.kind === "confirm" ? "Confirm" : pending?.kind === "revoke" ? "Remove" : "Save"}
        okButtonProps={{ disabled: !reason.trim(), danger: pending?.kind === "revoke" }}
        confirmLoading={saving}
        onOk={save}
        onCancel={() => setPending(null)}
        destroyOnHidden
      >
        {pendingText && <p className="mb-3 text-sm text-slate-600">{pendingText}</p>}
        <label className="block text-sm">
          Reason
          <Input.TextArea
            rows={3}
            maxLength={pending?.kind === "permission" ? 2000 : 500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {pendingError && <Alert className="!mt-2" type="error" showIcon message={pendingError} />}
      </Modal>
      <AddAdminModal open={adding} onClose={() => setAdding(false)} onCreated={load} />
    </div>
  );
};

export default Access;
