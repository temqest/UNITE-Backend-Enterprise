import type { BloodType } from '../inventory/types';

export type AnalyticsDateRange =
  | 'last_30_days'
  | 'this_month'
  | 'last_3_months'
  | 'this_year';

export interface AnalyticsFiltersState {
  date_range: AnalyticsDateRange;
  event_type?: string;
  coverage_area_id?: string;
  staff_id?: string;
  blood_type?: string;
}

export interface AnalyticsFilterOption {
  value: string;
  label: string;
}

export interface AnalyticsFilterOptions {
  coverage_areas: AnalyticsFilterOption[];
  event_types: AnalyticsFilterOption[];
  blood_types: AnalyticsFilterOption[];
  staff: AnalyticsFilterOption[];
}

export interface AnalyticsKeyFinding {
  type: 'positive' | 'warning' | 'info' | 'critical';
  title: string;
  description: string;
}

export interface AnalyticsSummary {
  total_events: number;
  completed_events: number;
  collected_units: number;
  target_units: number;
  goal_achievement_percentage: number;
  low_stock_alerts: number;
  critical_stock_alerts: number;
  active_coverage_areas: number;
  average_coverage_progress: number;
  average_units_per_event: number;
  key_findings: AnalyticsKeyFinding[];
}

export interface AnalyticsEventStatusCount {
  status: string;
  count: number;
  color?: string;
}

export interface AnalyticsEventPerformance {
  event_id: string;
  name: string;
  event_type: string;
  area_name?: string;
  target_units: number;
  collected_units: number;
  achievement_percentage: number;
  donors: number;
  date: string;
}

export interface AnalyticsEventActionItem {
  id: string;
  name: string;
  date: string;
  status: string;
  reason: string;
}

export interface AnalyticsEventCompletionQuality {
  total_completed: number;
  with_post_event_update: number;
  missing_post_event_update: number;
  completion_update_rate: number;
  cancelled_events: number;
}

export interface AnalyticsEventsData {
  total_events: number;
  events_by_status: AnalyticsEventStatusCount[];
  target_vs_actual_by_event: AnalyticsEventPerformance[];
  top_performing_events: AnalyticsEventPerformance[];
  lowest_performing_event: AnalyticsEventPerformance | null;
  events_needing_action: AnalyticsEventActionItem[];
  event_completion_quality: AnalyticsEventCompletionQuality;
}

export interface AnalyticsMonthlyCollection {
  month: string;
  units: number;
  target: number;
  completed_events: number;
}

export interface AnalyticsCollectionData {
  total_collected: number;
  monthly_collections: AnalyticsMonthlyCollection[];
  growth_percentage: number;
  highest_collection_month: {
    month: string;
    units: number;
  };
  average_monthly_units: number;
}

export interface AnalyticsInventoryStockItem {
  blood_type: BloodType | string;
  quantity: number;
  min_threshold: number;
  status: 'critical' | 'low' | 'safe';
}

export interface AnalyticsInventoryMovementPoint {
  month: string;
  added: number;
  used: number;
}

export interface AnalyticsExpiringSoonItem {
  blood_type: string;
  quantity: number;
  expiry_date: string;
  days_until_expiry: number;
  location?: string | null;
}

export interface AnalyticsCodeRedEvent {
  id: string;
  date: string;
  blood_type: string;
  lowest_units: number;
  min_threshold: number;
  resolved: boolean;
}

export interface AnalyticsInventoryData {
  current_stock: AnalyticsInventoryStockItem[];
  low_stock_blood_types: AnalyticsInventoryStockItem[];
  code_red_blood_types: AnalyticsInventoryStockItem[];
  code_red_events: AnalyticsCodeRedEvent[];
  expiring_soon_units: AnalyticsExpiringSoonItem[];
  movement_trend: AnalyticsInventoryMovementPoint[];
  total_bags: number;
}

export interface AnalyticsCoverageRow {
  area_id: string;
  area: string;
  target: number;
  collected: number;
  progress: number;
  completed_events: number;
  upcoming_events: number;
}

export interface AnalyticsCoverageData {
  progress_by_area: AnalyticsCoverageRow[];
  top_performing_areas: AnalyticsCoverageRow[];
  areas_needing_attention: AnalyticsCoverageRow[];
}

export interface AnalyticsStaffRow {
  staff_id: string;
  name: string;
  role: string;
  assigned: number;
  completed: number;
  pending: number;
  units: number;
  completion_rate: number;
}

export interface AnalyticsStaffData {
  staff_activity: AnalyticsStaffRow[];
  top_performing_staff: AnalyticsStaffRow[];
  staff_needing_follow_up: AnalyticsStaffRow[];
}

export type AnalyticsInsightCategory = 'inventory' | 'events' | 'coverage' | 'staff';
export type AnalyticsInsightSeverity = 'critical' | 'warning' | 'positive' | 'info';

export interface AnalyticsInsight {
  id: string;
  severity: AnalyticsInsightSeverity;
  category: AnalyticsInsightCategory;
  title: string;
  description: string;
  action_label: string;
  action_href: string;
}

export interface AnalyticsDashboardData {
  filters: AnalyticsFiltersState;
  filter_options: AnalyticsFilterOptions;
  summary: AnalyticsSummary;
  events: AnalyticsEventsData;
  collection: AnalyticsCollectionData;
  inventory: AnalyticsInventoryData;
  coverage: AnalyticsCoverageData;
  staff: AnalyticsStaffData;
  insights: AnalyticsInsight[];
  generated_at: string;
}

export interface AnalyticsQueryWindow {
  orgId: string;
  dateRange: AnalyticsDateRange;
  fromDate: string;
  toDate: string;
  eventType?: string;
  coverageAreaId?: string;
  staffId?: string;
  bloodType?: string;
}

export interface AnalyticsRawDataset {
  events: Array<{
    id: string;
    title: string;
    type: string;
    status: string;
    event_date: string;
    actual_collected_bags: number | null;
    actual_donors: number | null;
    target_units: number;
    coverage_area_id: string | null;
    area_name: string | null;
  }>;
  monthlyCollections: Array<{
    month_key: string;
    month_label: string;
    units: number;
    target: number;
    completed_events: number;
  }>;
  inventoryStock: Array<{
    blood_type: string;
    quantity: number;
    min_threshold: number;
  }>;
  expiringSoon: Array<{
    blood_type: string;
    quantity: number;
    expiry_date: string;
    days_until_expiry: number;
    location: string | null;
  }>;
  movementTrend: Array<{
    month_key: string;
    month_label: string;
    added: number;
    used: number;
  }>;
  coverageRows: Array<{
    area_id: string;
    area: string;
    target: number;
    collected: number;
    completed_events: number;
    upcoming_events: number;
  }>;
  staffRows: Array<{
    staff_id: string;
    name: string;
    role: string;
    assigned: number;
    completed: number;
    units: number;
  }>;
  filterOptions: {
    coverage_areas: AnalyticsFilterOption[];
    staff: AnalyticsFilterOption[];
  };
}

export interface AnalyticsRepository {
  fetchDashboardDataset(query: AnalyticsQueryWindow): Promise<AnalyticsRawDataset>;
}
