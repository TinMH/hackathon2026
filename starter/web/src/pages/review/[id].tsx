import { useParams } from 'react-router';
import { ReviewView } from '@/features/review/ReviewView';
import { useReviewData } from '@/features/review/data';

export default function ReviewPage() {
  const { id } = useParams();
  const data = useReviewData(id);
  return <ReviewView {...data} />;
}
