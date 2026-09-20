import { Icon } from "@/components/icons/Icon";

/** A submitted deliverable's URL, shown as a short button instead of the
    raw link text — a creator's pasted URL can run to 100+ characters and
    has no natural break points, so printing it inline overflows the row. */
export function SubmissionLinkButton({ url, className }: { url: string; className?: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className={`btn btn-secondary btn-sm${className ? ` ${className}` : ""}`}>
      <Icon name="external" size={12} /> View Submission
    </a>
  );
}
