import React from 'react';

export default function DateDay({ value }) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return <span>—</span>;
  return (
    <div className="whitespace-nowrap">
      <div>
        {new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
          .formatToParts(date)
          .filter(part => part.type !== 'literal')
          .map(part => part.value)
          .join('-')}
      </div>
      <div className="text-xs text-light-text/60 dark:text-dark-text/60">
        {date.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long' })}
      </div>
    </div>
  );
}
