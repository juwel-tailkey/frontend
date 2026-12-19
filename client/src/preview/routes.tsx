import { Route } from "react-router-dom";

import { BlockLevelPage } from "./pages/BlockLevelPage";
import { ChannelDetailPage } from "./pages/ChannelDetailPage";
import { PageDetailPage } from "./pages/PageDetailPage";
import { PageLevelPage } from "./pages/PageLevelPage";
import { SegmentComparisonPage } from "./pages/SegmentComparisonPage";

/** Routes for the preview screens. Only mounted when PREVIEW_SCREENS is on. */
export const previewRoutes = [
  <Route key="pages" path="/dashboard/pages" element={<PageLevelPage />} />,
  <Route key="page-detail" path="/dashboard/pages/detail" element={<PageDetailPage />} />,
  <Route key="block-level" path="/dashboard/block-level" element={<BlockLevelPage />} />,
  <Route key="channel" path="/dashboard/channel" element={<ChannelDetailPage />} />,
  <Route key="segment-comparison" path="/dashboard/segment-comparison" element={<SegmentComparisonPage />} />
];

/** Menu items for the preview screens, shown after the existing report links. */
export const previewNavigation = [
  { label: "Page level attribution", to: "/dashboard/pages", icon: "bars", badge: "Preview" },
  { label: "Block level attribution", to: "/dashboard/block-level", icon: "bars", badge: "Preview" },
  { label: "Channel detail", to: "/dashboard/channel", icon: "bars", badge: "Preview" },
  { label: "Segment comparison", to: "/dashboard/segment-comparison", icon: "bars", badge: "Preview" }
];
