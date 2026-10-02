import Image from "next/image";
import { Icon } from "@/components/icons/Icon";
import { fmtDate } from "@/lib/format";

export function BrandReviewCard({
  reviewerName,
  reviewerAvatarUrl,
  rating,
  comment,
  createdAt,
}: {
  reviewerName: string;
  reviewerAvatarUrl?: string | null;
  rating: number;
  comment: string | null;
  createdAt: string;
}) {
  return (
    <div className="card brand-review-card">
      <div className="brand-review-top">
        <div className="brand-review-who">
          <span className="brand-review-badge">
            {reviewerAvatarUrl ? <Image src={reviewerAvatarUrl} alt={reviewerName} fill sizes="32px" /> : <Icon name="creators" size={14} />}
          </span>
          <div>
            <b>{reviewerName}</b>
            <span className="text-xs text-muted">{fmtDate(createdAt)}</span>
          </div>
        </div>
        <span className="badge badge-gold">{rating} ★</span>
      </div>
      {comment && <p>&ldquo;{comment}&rdquo;</p>}
    </div>
  );
}
