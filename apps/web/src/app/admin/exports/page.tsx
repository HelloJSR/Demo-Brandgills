import "../../export-center.css";
import { ExportCenter } from "@/components/admin/ExportCenter";

// Admin → Data Export: pick a list, narrow it with filters, then download it as CSV or PDF.
export default function AdminExportsPage() {
  return <ExportCenter />;
}
