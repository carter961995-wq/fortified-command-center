import Link from "next/link";
import ContractorDocuments from "../../../components/contractor-documents";
import { COMPANY_DOCUMENT_OWNER } from "../../../lib/operations";

export default function CompanyDocumentsPage() {
  return (
    <main className="grid gap-4">
      <Link href="/subcontractors">Subcontractors</Link>
      <h1 className="text-3xl font-bold">Fortified company documents</h1>
      <ContractorDocuments
        owner={COMPANY_DOCUMENT_OWNER}
        name="Fortified Fence & Weld LLC"
      />
    </main>
  );
}
