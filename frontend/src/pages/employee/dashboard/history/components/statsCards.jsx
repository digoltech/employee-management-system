import { AlertCircle, CheckSquare, Clock, Users } from 'lucide-react';
import React from 'react';

import { StatCard, StatGrid } from '../../../../../components/ui';

const StatsCard = ({ totalDays, averageWorkHours, onTimeCheckins, totalLateCheckins }) => (
  <StatGrid className="mb-6">
    <StatCard label="Total Days" value={totalDays} icon={<Users />} tone="info" />
    <StatCard
      label="Average Hours/Day"
      value={`${averageWorkHours}h`}
      icon={<Clock />}
      tone="success"
    />
    <StatCard
      label="On-Time Check-ins"
      value={onTimeCheckins}
      icon={<CheckSquare />}
      tone="brand"
    />
    <StatCard
      label="Late Check-ins"
      value={totalLateCheckins}
      icon={<AlertCircle />}
      tone="danger"
    />
  </StatGrid>
);

export default StatsCard;
