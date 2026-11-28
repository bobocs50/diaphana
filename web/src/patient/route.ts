// /patient opens the sample visit; /visit/<id> is the link the doctor sends (docs/CONTRACTS.md, Visits).
export function patientRoute(pathname: string): { visitId: string | null } | null {
  const p = pathname.replace(/\/+$/, "");
  if (p === "/patient") return { visitId: null };
  const m = /^\/visit\/([a-f0-9]{8,64})$/.exec(p);
  return m ? { visitId: m[1] } : null;
}
