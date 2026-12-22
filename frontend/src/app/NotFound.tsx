import { Link } from 'react-router';
import { buttonVariants } from '../components/ui/button.tsx';

export function NotFound() {
  return (
    <>
      <h1 className='mb-4 text-title font-medium'>Page not found</h1>
      <Link to='/trades' className={buttonVariants({ variant: 'outline' })}>
        Go to trades
      </Link>
    </>
  );
}
