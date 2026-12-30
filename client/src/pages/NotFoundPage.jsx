import { Link } from 'react-router-dom';
import { Home, Compass } from 'lucide-react';

const NotFoundPage = () => (
  <div className="min-h-screen flex items-center justify-center p-6 bg-base-200/40">
    <div className="text-center space-y-4 max-w-sm">
      <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
        <Compass className="w-8 h-8" />
      </div>
      <h1 className="text-4xl font-extrabold tracking-tight">404</h1>
      <p className="text-sm text-base-content/65">That page doesn&apos;t exist or may have moved.</p>
      <Link to="/" className="btn btn-primary btn-sm gap-2">
        <Home className="w-4 h-4" /> Back to Hub
      </Link>
    </div>
  </div>
);

export default NotFoundPage;
