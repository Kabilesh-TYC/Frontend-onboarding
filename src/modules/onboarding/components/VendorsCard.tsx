import { useState } from "react";
import { Alert, Button, Card, Tag } from "antd";
import type { Contact, Vendor } from "../types";
import { VENDOR_LISTS } from "../vendors";
import { ContactGroups } from "./AirportInfoCard";
import VendorsEditor from "./VendorsEditor";

interface VendorsCardProps {
  airportId: string;
  vendors: Vendor[];
  error: string | null;
  /** `airports.edit` on a live airport: the Edit button. */
  canEdit: boolean;
  /** Loads the vendors again (after a save, or a 409 `stale`). */
  onSaved: () => void;
}

/** A vendor in the shape the airport information's contact lines take (position = its place in its list). */
const asContact = (vendor: Vendor, index: number): Contact => ({
  category: vendor.category,
  position: index + 1,
  organizationName: vendor.organizationName,
  contactPerson: vendor.contactPerson,
  email: vendor.email,
  phone: vendor.phone,
});

/**
 * B107: SimplyFly's own third-party vendors at this airport, laid out like the "Authorized Ground Support Partners"
 * tab of Airport information (a row per list, organisation / email / phone columns). The airport did not approve
 * them and never sees them: they are not part of its answers, forms or emails. Edit turns the card into the form
 * (no pop-up); Cancel or Save turns it back.
 */
const VendorsCard = ({ airportId, vendors, error, canEdit, onSaved }: VendorsCardProps) => {
  const [editing, setEditing] = useState(false);
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          Third-party vendors
          <Tag className="!m-0 !font-normal" bordered={false}>
            SimplyFly only, not shared with the airport
          </Tag>
        </span>
      }
      extra={
        canEdit &&
        !error &&
        !editing && (
          <Button size="small" onClick={() => setEditing(true)}>
            Edit
          </Button>
        )
      }
    >
      {error ? (
        <Alert type="error" showIcon message={error} />
      ) : editing ? (
        <VendorsEditor airportId={airportId} vendors={vendors} onClose={() => setEditing(false)} onSaved={onSaved} />
      ) : (
        <section aria-label="Third-party vendors" className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
          <div
            className="hidden gap-x-6 rounded-t-lg bg-slate-50 px-5 py-2.5 text-xs font-medium uppercase tracking-wide text-slate-500 md:grid md:grid-cols-[13rem_minmax(0,1fr)]"
            aria-hidden="true"
          >
            <span>Vendor</span>
            <div className="grid grid-cols-[minmax(0,14rem)_minmax(0,18rem)_11rem] gap-x-6">
              <span>Organisation</span>
              <span>Email</span>
              <span>Phone</span>
            </div>
          </div>
          {VENDOR_LISTS.map(({ category, title }) => {
            const contacts = vendors.filter((vendor) => vendor.category === category).map(asContact);
            return (
              <div key={category} className="grid grid-cols-1 gap-x-6 gap-y-2.5 px-5 py-4 md:grid-cols-[13rem_minmax(0,1fr)]">
                <h4 className="min-w-0 text-sm font-normal text-slate-500">{title}</h4>
                <div className="min-w-0">
                  {contacts.length ? (
                    <ContactGroups contacts={contacts} />
                  ) : (
                    <span className="text-sm italic text-slate-400">None added</span>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </Card>
  );
};

export default VendorsCard;
