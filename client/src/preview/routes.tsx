import { Route } from "react-router-dom";

import { AlertsPage } from "./pages/AlertsPage";
import { AttributionSegmentsPage } from "./pages/AttributionSegmentsPage";
import { BlockLevelPage } from "./pages/BlockLevelPage";
import { ChannelDetailPage } from "./pages/ChannelDetailPage";
import { DataImportPage } from "./pages/DataImportPage";
import { GoalSetsPage } from "./pages/GoalSetsPage";
import { PageDetailPage } from "./pages/PageDetailPage";
import { PageLevelPage } from "./pages/PageLevelPage";
import { SeasonalityInputsPage } from "./pages/SeasonalityInputsPage";
import { SeasonalityPage } from "./pages/SeasonalityPage";
import { SegmentComparisonPage } from "./pages/SegmentComparisonPage";
import { TeamPage } from "./pages/TeamPage";
import { TrendsPage } from "./pages/TrendsPage";

/** Routes for the preview screens. Only mounted when PREVIEW_SCREENS is on. */
export const previewRoutes = [
  // Reports
  <Route key="trends" path="/dashboard/trends" element={<TrendsPage />} />,
  <Route key="pages" path="/dashboard/pages" element={<PageLevelPage />} />,
  <Route key="page-detail" path="/dashboard/pages/detail" element={<PageDetailPage />} />,
  <Route key="block-level" path="/dashboard/block-level" element={<BlockLevelPage />} />,
  <Route key="channel" path="/dashboard/channel" element={<ChannelDetailPage />} />,
  <Route key="segment-comparison" path="/dashboard/segment-comparison" element={<SegmentComparisonPage />} />,
  <Route key="attribution-segments" path="/dashboard/attribution-segments" element={<AttributionSegmentsPage />} />,
  <Route key="seasonality" path="/dashboard/seasonality" element={<SeasonalityPage />} />,
  // Data
  <Route key="seasonality-inputs" path="/dashboard/seasonality-inputs" element={<SeasonalityInputsPage />} />,
  <Route key="goal-sets" path="/dashboard/goal-sets" element={<GoalSetsPage />} />,
  <Route key="data-import" path="/dashboard/data-import" element={<DataImportPage />} />,
  // Workspace
  <Route key="alerts" path="/dashboard/alerts" element={<AlertsPage />} />,
  <Route key="team" path="/dashboard/team" element={<TeamPage />} />
];
