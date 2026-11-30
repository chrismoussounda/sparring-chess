import { Link } from '@tanstack/react-router';

export function PageHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center justify-between">
      <Link to="/" className="text-lg font-bold">
        Sparring
      </Link>
      <span className="text-sm text-stone-500">{title}</span>
    </div>
  );
}
