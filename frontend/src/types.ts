export type AppView = 'landing' | 'auth' | 'app';
export type WorkspaceTab = 'forecast' | 'compare' | 'watchlist' | 'history' | 'account';
export type AuthMode = 'signin' | 'signup';

export interface TierLimit {
  forecasts_per_day: number;
  max_horizon: number;
}

export interface BootstrapResponse {
  auth: {
    enabled: boolean;
    supabase_url: string;
    supabase_anon_key: string;
  };
  chat: {
    allow_public: boolean;
  };
  oauth?: {
    google?: boolean;
    github?: boolean;
  };
  tier_limits: Record<string, TierLimit>;
}

export interface UserProfile {
  id: string;
  email: string | null;
  email_verified: boolean;
  tier: 'free' | 'pro' | 'admin' | string;
  display_name: string | null;
  forecasts_today: number;
  forecasts_today_reset: string | null;
  limits: TierLimit;
}

export interface QuoteItem {
  symbol: string;
  price: number;
  change: number;
  change_pct: number;
}

export interface PredictionResponse {
  symbol: string;
  data_source: string;
  last_close: number;
  model: string;
  predicted_prices: number[];
  predicted_dates: string[];
  predicted_price_low: number[];
  predicted_price_high: number[];
  predicted_price_low_95: number[];
  predicted_price_high_95: number[];
  expected_move_pct: number[];
  daily_vol_pct: number;
  model_mae: number;
  model_mae_pct: number;
  baseline_mae: number;
  vol_percentile?: number | null;
  vol_regime?: string | null;
}

export interface WatchlistItem {
  id: string;
  symbol: string;
  added_at: string;
}

export interface ForecastHistoryItem {
  id: string;
  symbol: string;
  horizon: number;
  last_close: number | null;
  predicted_prices: number[];
  predicted_dates: string[];
  model_mae: number | null;
  created_at: string;
}

export interface AdminUserItem {
  id: string;
  email: string | null;
  display_name: string | null;
  tier: string;
  forecasts_today: number;
  forecasts_today_reset: string | null;
  created_at: string;
}
