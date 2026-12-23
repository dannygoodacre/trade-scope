import type * as React from 'react';
import { CircleCheckIcon, InfoIcon, OctagonXIcon } from 'lucide-react';
import { Toaster as Sonner } from 'sonner';

// Edited: the theme is fixed, because the app is dark only and next-themes isn't an allowed dependency. The
// page's font, not Sonner's own. Without the icons nothing uses.
function Toaster() {
  return (
    <Sonner
      theme='dark'
      icons={{
        success: <CircleCheckIcon className='size-4' />,
        info: <InfoIcon className='size-4' />,
        error: <OctagonXIcon className='size-4' />,
      }}
      style={
        {
          fontFamily: 'inherit',
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
        } as React.CSSProperties
      }
    />
  );
}

export { Toaster };
