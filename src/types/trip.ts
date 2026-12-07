export type GenderOption = 'female' | 'male' | 'non-binary' | 'prefer-not-to-say';

export type MemberRole = 'admin' | 'member';

export type LuxuryTier = 'budget' | 'standard' | 'luxury';

export type FoodPreference = 'veg' | 'non-veg' | 'vegan' | 'jain';

export type TravelMode = 'car' | 'cab' | 'bus' | 'train' | 'flight' | 'bike' | 'walking';

export type StopType =
  | 'origin'
  | 'destination'
  | 'hotel'
  | 'sightseeing'
  | 'washroom'
  | 'restaurant'
  | 'custom';

export type ExpenseCategory =
  | 'stay'
  | 'food'
  | 'transport'
  | 'activities'
  | 'shopping'
  | 'other';

export type SplitType = 'equal' | 'exact' | 'percentage';

export interface SplitEntry {
  memberId: string;
  amount: number;
  percentage: number;
}

export interface Trip {
  id: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: string;
  status: 'active' | 'closed';
  joinCode: string;
  ownerId: string;
  memberUids: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface TripMember {
  id: string;
  tripId: string;
  name: string;
  role: MemberRole;
  gender: GenderOption;
  joinedAt: string;
  leftAt: string; // empty string if still active in trip
  isActive: boolean;
  linkedUid: string;
  luxuryTier: LuxuryTier;
  foodPreference: FoodPreference;
  extraCost: number;
}

export interface TripStop {
  id: string;
  tripId: string;
  order: number;
  name: string;
  location: string;
  stopType: StopType;
  travelMode: TravelMode; // mode used to travel to this stop (or from previous stop)
  arrivalTime: string;
  departureTime: string;
  stayDurationMinutes: number;
  notes: string;
}

export interface TripExpense {
  id: string;
  tripId: string;
  title: string;
  amount: number;
  currency: string;
  amountInBase: number;
  category: ExpenseCategory;
  date: string;
  paidByMemberId: string;
  splitType: SplitType;
  isUpfront: boolean;
  includedMemberIds: string[];
  splits: SplitEntry[];
  notes: string;
  createdByUid: string;
}

export interface MemberBalance {
  memberId: string;
  memberName: string;
  gender: GenderOption;
  role: MemberRole;
  isActive: boolean;
  paid: number;
  consumed: number;
  netBalance: number; // positive = owed money, negative = owes money
}

export interface SettlementTransaction {
  id: string;
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  amount: number;
  currency: string;
}

export interface CategorySpend {
  category: ExpenseCategory;
  label: string;
  amount: number;
  percentage: number;
}

export interface DaySpend {
  date: string;
  label: string;
  amount: number;
}

export interface RouteLegSummary {
  fromStopId: string;
  fromName: string;
  toStopId: string;
  toName: string;
  travelMode: TravelMode;
  departureTime: string;
  arrivalTime: string;
  travelMinutes: number;
  isValid: boolean;
}

export interface TimelineIssue {
  stopId: string;
  stopName: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface TimelineValidationResult {
  valid: boolean;
  errors: TimelineIssue[];
  warnings: TimelineIssue[];
  legs: RouteLegSummary[];
  totalTravelMinutes: number;
  totalStayMinutes: number;
}

export interface UpfrontBenchmarkProfile {
  regionLabel: string;
  pathSummary: string;
  modeLabel: string;
  stayMultiplier: number;
  foodMultiplier: number;
  stayRatesPerNightBase: Record<LuxuryTier, number>;
  foodRatesPerDayBase: Record<FoodPreference, number>;
}

export interface EstimatedMemberBill {
  memberId: string;
  memberName: string;
  luxuryTier: LuxuryTier;
  foodPreference: FoodPreference;
  nights: number;
  days: number;
  stayRatePerNight: number;
  foodRatePerDay: number;
  stayCost: number;
  foodCost: number;
  extraCost: number;
  totalEstimated: number;
}

export interface TripBundle {
  trip: Trip;
  members: TripMember[];
  stops: TripStop[];
  expenses: TripExpense[];
}
