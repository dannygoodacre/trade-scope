import { Link } from 'react-router';
import { buttonVariants } from '../../components/ui/button.tsx';
import { formatCount } from './format.ts';
import { LIMITS, type Paging, tradesUrl } from './paging.ts';

export function Pager({ page, limit, totalPages }: Paging & { totalPages: number }) {
  const step = (label: string, target: number) => {
    const available = target >= 1 && target <= totalPages;
    return (
      // Still a link at either end, so reaching the last page by keyboard doesn't remove the focused element.
      <Link
        to={tradesUrl({ page: available ? target : page, limit })}
        aria-disabled={!available}
        onClick={(event) => {
          if (!available) event.preventDefault();
        }}
        className={buttonVariants({
          variant: 'outline',
          size: 'sm',
          className: 'aria-disabled:cursor-default aria-disabled:opacity-50',
        })}
      >
        {label}
      </Link>
    );
  };

  return (
    <div className='flex flex-wrap items-center gap-x-6 gap-y-2 text-sm'>
      <nav aria-label='Rows per page' className='flex items-center gap-1'>
        <span className='mr-1 text-muted-foreground'>Rows</span>
        {LIMITS.map((size) => (
          <Link
            key={size}
            // The page that holds the first row now showing, so changing the size keeps the user's place.
            to={tradesUrl({ page: Math.floor(((page - 1) * limit) / size) + 1, limit: size })}
            aria-label={`${size} rows per page`}
            aria-current={size === limit}
            className={buttonVariants({
              variant: 'ghost',
              size: 'sm',
              className:
                'text-muted-foreground tabular-nums aria-[current=true]:bg-muted aria-[current=true]:text-foreground',
            })}
          >
            {size}
          </Link>
        ))}
      </nav>
      <nav aria-label='Pages' className='flex items-center gap-2'>
        {step('Previous', page - 1)}
        <span className='tabular-nums'>
          Page {formatCount(page)} of {formatCount(totalPages)}
        </span>
        {step('Next', page + 1)}
      </nav>
    </div>
  );
}
