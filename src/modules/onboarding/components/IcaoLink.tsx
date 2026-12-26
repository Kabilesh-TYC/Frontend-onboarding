import { Link } from "react-router-dom";
import type { AirportRef } from "../types";

/** An airport's ICAO code as a small chip that opens the airport; inside a clickable table row it opens only that. */
const IcaoLink = ({ airport, className = "" }: { airport: Pick<AirportRef, "id" | "icaoCode"> & { name?: string }; className?: string }) => (
  <Link
    to={`/onboarding/airports/${airport.id}`}
    title={airport.name}
    className={`inline-block rounded-md bg-brand-50 px-1.5 py-0.5 font-mono text-xs font-semibold !text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100 ${className}`}
    onClick={(event) => event.stopPropagation()}
  >
    {airport.icaoCode}
  </Link>
);

export default IcaoLink;
