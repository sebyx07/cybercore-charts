/**
 * CyberCore Charts - CDN/UMD Entry Point
 * This file is the entry point for the UMD bundle that attaches to window.CyberCharts
 *
 * Usage in browser:
 * <script src="https://unpkg.com/cybercore-charts/dist/cybercore-charts.umd.min.js"></script>
 * <script>
 *   const chart = CyberCharts.createChart('line', '#chart', { data: [...] });
 * </script>
 */

import { BarChart } from './charts/BarChart';
import { CandlestickChart } from './charts/CandlestickChart';
import { DonutChart } from './charts/DonutChart';
import { GaugeChart } from './charts/GaugeChart';
import { HeatmapChart } from './charts/HeatmapChart';
import { LineChart } from './charts/LineChart';
import { RadarChart } from './charts/RadarChart';
import { ScatterChart } from './charts/ScatterChart';
import { Sparkline } from './charts/Sparkline';
import { TimelineChart } from './charts/TimelineChart';
import { SankeyChart } from './charts/SankeyChart';
import { TreemapChart } from './charts/TreemapChart';
import {
  chartColors,
  createGradient,
  cyberColors,
  darken,
  generateSeriesColors,
  getContrastColor,
  getGlowColor,
  getGlowShadow,
  getThemeColor,
  getThemeColorDark,
  getThemeColorLight,
  getThemeColorRGB,
  getThemeGradient,
  hexToRGB,
  hexToRGBA,
  lighten,
  mixColors,
  rgbToHex,
  withOpacity,
} from './utils/colors';
import { downloadChart, toPNG } from './utils/export';
import { formatNumber } from './utils/format';
import { clamp, easings, getEasing, lerp, mean, median, round, scale, sum } from './utils/math';
import { seriesColor, themeColor, uiColors } from './utils/theme';

import { createChart, VERSION } from './index';

/**
 * CyberCharts namespace for UMD builds
 * Attaches to window.CyberCharts in browser environments
 */
const CyberCharts = {
  // Factory function (recommended API)
  createChart,

  // Export to a file
  toPNG,
  downloadChart,

  // Chart classes (for advanced usage)
  LineChart,
  BarChart,
  GaugeChart,
  DonutChart,
  Sparkline,
  TimelineChart,
  SankeyChart,
  HeatmapChart,
  CandlestickChart,
  TreemapChart,
  RadarChart,
  ScatterChart,

  // Color utilities
  colors: {
    ...cyberColors,
    getThemeColor,
    getThemeColorRGB,
    getThemeColorLight,
    getThemeColorDark,
    getGlowColor,
    hexToRGB,
    rgbToHex,
    hexToRGBA,
    lighten,
    darken,
    withOpacity,
    mixColors,
    getContrastColor,
    generateSeriesColors,
    getThemeGradient,
    createGradient,
    getGlowShadow,
    chartColors,
    themeColor,
    seriesColor,
    uiColors,
  },

  // Math utilities
  utils: {
    lerp,
    clamp,
    scale,
    round,
    sum,
    mean,
    median,
    easings,
    getEasing,
    formatNumber,
  },

  // Version
  VERSION,
};

// Export as default for UMD (attaches to window.CyberCharts)
export default CyberCharts;
