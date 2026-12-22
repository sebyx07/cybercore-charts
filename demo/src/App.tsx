import { lazy, Suspense } from 'react';

import { Route, Routes } from 'react-router';

import DocsShell from './components/DocsShell';
import Layout from './components/Layout';
import Home from './pages/Home';
import NotFound from './pages/NotFound';

const ChartIndex = lazy(() => import('./pages/ChartIndex'));
const ChartPage = lazy(() => import('./pages/ChartPage'));
const Gallery = lazy(() => import('./pages/Gallery'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const GettingStarted = lazy(() => import('./pages/docs/GettingStarted'));
const Features = lazy(() => import('./pages/docs/Features'));
const Options = lazy(() => import('./pages/docs/Options'));
const Theming = lazy(() => import('./pages/docs/Theming'));
const Accessibility = lazy(() => import('./pages/docs/Accessibility'));
const Performance = lazy(() => import('./pages/docs/Performance'));
const OgCard = lazy(() => import('./pages/OgCard'));

function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="charts" element={<ChartIndex />} />
        <Route path="charts/:slug" element={<ChartPage />} />
        <Route path="gallery" element={<Gallery />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="docs" element={<DocsShell />}>
          <Route index element={<GettingStarted />} />
          <Route path="features" element={<Features />} />
          <Route path="options" element={<Options />} />
          <Route path="theming" element={<Theming />} />
          <Route path="accessibility" element={<Accessibility />} />
          <Route path="performance" element={<Performance />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route
        path="og"
        element={
          <Suspense fallback={null}>
            <OgCard />
          </Suspense>
        }
      />
    </Routes>
  );
}

export default App;
