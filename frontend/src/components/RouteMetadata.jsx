import { useLocation } from 'react-router-dom';
import SEO from './SEO.jsx';

// Remains mounted while lazy routes load or an error boundary is displayed.
export default function RouteMetadata() {
  const { pathname } = useLocation();
  return <SEO key={pathname} fallback />;
}
