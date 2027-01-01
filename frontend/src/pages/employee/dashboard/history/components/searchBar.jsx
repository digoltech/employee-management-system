import { Search } from 'lucide-react';
import React from 'react';

import { Button, Card, Field, Input, Select } from '../../../../../components/ui';

const SearchBar = ({
  month,
  year,
  onMonthChange,
  onYearChange,
  onSearchChange,
  searchDate,
  onFetch,
  loading,
}) => (
  <Card>
    <Card.Header title="Select period" />
    <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
      <Field label="Month" htmlFor="history-month" className="sm:w-48">
        <Select id="history-month" value={month} onChange={onMonthChange}>
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {new Date(0, i).toLocaleString('default', { month: 'long' })}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Year" htmlFor="history-year" className="sm:w-32">
        <Input
          id="history-year"
          type="number"
          value={year}
          onChange={onYearChange}
          min="2000"
          max={new Date().getFullYear()}
        />
      </Field>
      <Button
        variant="primary"
        onClick={onFetch}
        loading={loading}
        icon={<Search className="h-4 w-4" />}
      >
        {loading ? 'Loading…' : 'Show Records'}
      </Button>
      <Field
        label="Search by date (DD/MM/YYYY)"
        htmlFor="history-search"
        className="sm:min-w-[240px] sm:flex-1"
      >
        <Input
          id="history-search"
          type="text"
          placeholder="Search by date (DD/MM/YYYY)"
          value={searchDate}
          onChange={onSearchChange}
        />
      </Field>
    </div>
  </Card>
);

export default SearchBar;
